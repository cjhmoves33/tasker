import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { format } from 'date-fns'
import { type Data, type ISODate, type LocalDateTime, emptyData, toISODate } from '../../shared/domain'

export type Persistence = { load(): Data; save(data: Data): void }

const KEEP_BACKUPS = 7
const BACKUP_NAME = /^data-\d{4}-\d{2}-\d{2}\.json$/
/** 버전 1 파일을 처음 옮길 때 남기는 사본 */
const V1_COPY = 'data.v1.json'

/** 값이 v2 Data 모양인지 본다. 읽을 때와 쓸 때 같은 검사를 쓴다. */
function isData(value: unknown): value is Data {
  const v = value as Partial<Data> | null
  return (
    v?.version === 2 &&
    Array.isArray(v.areas) &&
    Array.isArray(v.projects) &&
    Array.isArray(v.tasks) &&
    Array.isArray(v.tags) &&
    Array.isArray(v.daysOff?.added) &&
    Array.isArray(v.daysOff?.removed)
  )
}

/**
 * v1 앱이 쓰던 형식. 굳은 형식이라 지금의 타입에서 끌어오지 않고 그대로 적어 둔다.
 * 그래야 할 일·업무에 필드가 늘었을 때 fromV1이 기본값을 빠뜨리면 타입 검사가 잡는다.
 */
type V1Data = {
  version: 1
  areas: { id: string; name: string; createdAt: LocalDateTime }[]
  projects: {
    id: string
    name: string
    areaId: string | null
    start: ISODate | null
    due: ISODate
    memo: string
    completedAt: LocalDateTime | null
    createdAt: LocalDateTime
  }[]
  tasks: {
    id: string
    title: string
    projectId: string | null
    scheduled: ISODate | null
    time: string | null
    memo: string
    completedAt: LocalDateTime | null
    createdAt: LocalDateTime
  }[]
}

function isV1Data(value: unknown): value is V1Data {
  const v = value as Partial<V1Data> | null
  return v?.version === 1 && Array.isArray(v.areas) && Array.isArray(v.projects) && Array.isArray(v.tasks)
}

/** v1 데이터를 v2로 옮긴다. 원래 값은 그대로 두고 v2에서 더한 자리를 기본값으로 채운다 */
function fromV1(v1: V1Data): Data {
  return {
    version: 2,
    areas: v1.areas,
    projects: v1.projects.map((p) => ({ ...p, deletedAt: null })),
    tasks: v1.tasks.map((t) => ({
      ...t,
      priority: 'none',
      tagIds: [],
      recurrence: null,
      deletedAt: null,
      deletedWithProject: false,
    })),
    tags: [],
    daysOff: { added: [], removed: [] },
  }
}

function parseJSON(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

/**
 * 앱 데이터를 JSON 파일 하나로 읽고 쓴다.
 * - 저장은 임시 파일에 쓴 뒤 이름을 바꾼다(원자적 쓰기).
 * - 그날 처음 덮어쓸 때 직전 파일을 backups/data-YYYY-MM-DD.json으로 복사하고, 최근 7일치만 남긴다.
 * - 파일이 깨졌으면 data.corrupt-<시각>.json으로 치워 두고 가장 최근의 온전한 백업을 읽는다.
 *   읽은 백업은 바로 data.json으로 써 둔다. 저장 없이 꺼도 다음에 같은 데이터로 연다.
 * - 버전 1 파일(백업 포함)은 버전 2로 옮겨 돌려준다. 옮기기 전 파일은 data.v1.json으로 복사해 둔다.
 *   사본이 이미 있으면 처음 사본을 그대로 둔다. 온전한 버전 1 data.json은 다음 저장 때 버전 2로 바뀐다.
 */
export function createPersistence({ dir, now }: { dir: string; now: () => Date }): Persistence {
  const file = join(dir, 'data.json')
  const tmp = `${file}.tmp`
  const backups = join(dir, 'backups')

  /** 파일을 읽어 v2 Data로 돌려준다. 버전 1이면 data.v1.json 사본을 남기고 옮긴다. 형식이 틀렸으면 null */
  function readAndMigrate(path: string): Data | null {
    const value = parseJSON(readFileSync(path, 'utf8'))
    if (isData(value)) return value
    if (!isV1Data(value)) return null
    // 사본을 못 남기면 여기서 예외로 멈춘다. 안전망 없이 옮기지 않는다
    const copy = join(dir, V1_COPY)
    if (!existsSync(copy)) copyFileSync(path, copy)
    return fromV1(value)
  }

  /** 백업 파일 이름, 오래된 것부터 */
  const backupNames = (): string[] =>
    existsSync(backups) ? readdirSync(backups).filter((f) => BACKUP_NAME.test(f)).sort() : []

  function backupBeforeOverwrite(): void {
    if (!existsSync(file)) return
    const target = join(backups, `data-${toISODate(now())}.json`)
    if (existsSync(target)) return
    mkdirSync(backups, { recursive: true })
    copyFileSync(file, target)
    for (const f of backupNames().slice(0, -KEEP_BACKUPS)) rmSync(join(backups, f))
  }

  /** 임시 파일에 쓴 뒤 이름을 바꿔 data.json을 한 번에 갈아 끼운다. data.json이 비는 순간이 없다 */
  function writeAtomically(data: Data): void {
    writeFileSync(tmp, JSON.stringify(data, null, 2))
    renameSync(tmp, file)
  }

  function latestBackup(): Data | null {
    for (const name of backupNames().reverse()) {
      const data = readAndMigrate(join(backups, name))
      if (data) return data
    }
    return null
  }

  return {
    load() {
      if (!existsSync(file)) return emptyData()
      const data = readAndMigrate(file)
      if (data) return data
      // 백업을 먼저 읽는다. 읽다 실패하면 깨진 파일이 제자리에 남아 다시 열어도 같은 실패가 난다
      const recovered = latestBackup()
      const corrupt = join(dir, `data.corrupt-${format(now(), 'yyyyMMdd-HHmmss')}.json`)
      if (!recovered) {
        renameSync(file, corrupt)
        return emptyData()
      }
      // 깨진 파일은 복사해 두고 그 자리를 백업으로 갈아 끼운다. 도중에 멈춰도 data.json이 없는 순간이 없어서,
      // 저장 없이 꺼도 다음에 빈 화면으로 넘어가지 않는다
      copyFileSync(file, corrupt)
      writeAtomically(recovered)
      return recovered
    },
    save(data) {
      // 형식이 틀린 데이터를 쓰면 다음 실행 때 깨진 파일로 처리되어 작업이 백업 시점으로 돌아간다
      if (!isData(data)) throw new Error('저장할 데이터의 형식이 올바르지 않습니다')
      mkdirSync(dir, { recursive: true })
      backupBeforeOverwrite()
      writeAtomically(data)
    },
  }
}
