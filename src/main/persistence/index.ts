import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { format } from 'date-fns'
import { type Data, emptyData } from '../../shared/domain'

export type Persistence = { load(): Data; save(data: Data): void }

const KEEP_BACKUPS = 7
const BACKUP_NAME = /^data-\d{4}-\d{2}-\d{2}\.json$/

/** 값이 v1 Data 모양인지 본다. 읽을 때와 쓸 때 같은 검사를 쓴다. */
export function isData(value: unknown): value is Data {
  const v = value as Partial<Data> | null
  return v?.version === 1 && Array.isArray(v.areas) && Array.isArray(v.projects) && Array.isArray(v.tasks)
}

function parseData(text: string): Data | null {
  try {
    const value: unknown = JSON.parse(text)
    return isData(value) ? value : null
  } catch {
    return null
  }
}

/**
 * 앱 데이터를 JSON 파일 하나로 읽고 쓴다.
 * - 저장은 임시 파일에 쓴 뒤 이름을 바꾼다(원자적 쓰기).
 * - 그날 처음 덮어쓸 때 직전 파일을 backups/data-YYYY-MM-DD.json으로 복사하고, 최근 7일치만 남긴다.
 * - 파일이 깨졌으면 data.corrupt-<시각>.json으로 치워 두고 가장 최근의 온전한 백업을 읽는다.
 */
export function createPersistence({ dir, now }: { dir: string; now: () => Date }): Persistence {
  const file = join(dir, 'data.json')
  const backups = join(dir, 'backups')

  function backupBeforeOverwrite(): void {
    if (!existsSync(file)) return
    const target = join(backups, `data-${format(now(), 'yyyy-MM-dd')}.json`)
    if (existsSync(target)) return
    mkdirSync(backups, { recursive: true })
    copyFileSync(file, target)
    const old = readdirSync(backups)
      .filter((f) => BACKUP_NAME.test(f))
      .sort()
      .slice(0, -KEEP_BACKUPS)
    for (const f of old) rmSync(join(backups, f))
  }

  function latestBackup(): Data | null {
    if (!existsSync(backups)) return null
    const names = readdirSync(backups)
      .filter((f) => BACKUP_NAME.test(f))
      .sort()
      .reverse()
    for (const name of names) {
      const data = parseData(readFileSync(join(backups, name), 'utf8'))
      if (data) return data
    }
    return null
  }

  return {
    load() {
      if (!existsSync(file)) return emptyData()
      const data = parseData(readFileSync(file, 'utf8'))
      if (data) return data
      renameSync(file, join(dir, `data.corrupt-${format(now(), 'yyyyMMdd-HHmmss')}.json`))
      return latestBackup() ?? emptyData()
    },
    save(data) {
      // 형식이 틀린 데이터를 쓰면 다음 실행 때 깨진 파일로 처리되어 작업이 백업 시점으로 돌아간다
      if (!isData(data)) throw new Error('저장할 데이터의 형식이 올바르지 않습니다')
      mkdirSync(dir, { recursive: true })
      backupBeforeOverwrite()
      const tmp = `${file}.tmp`
      writeFileSync(tmp, JSON.stringify(data, null, 2))
      renameSync(tmp, file)
    },
  }
}
