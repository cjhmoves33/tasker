import { chmodSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { type Data, emptyData } from '../../shared/domain'
import { createPersistence } from './index'

let dir: string
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'tasker-persistence-'))
})
afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
})

const at = (iso: string) => () => new Date(iso)
const sample = (name: string): Data => ({
  ...emptyData(),
  areas: [{ id: 'a1', name, createdAt: '2026-12-09T10:00:00' }],
})

describe('저장', () => {
  it('처음 열면 빈 데이터를 읽는다', () => {
    expect(createPersistence({ dir, now: at('2026-12-09T10:00:00') }).load()).toEqual(emptyData())
  })

  it('저장한 데이터를 다시 읽을 수 있고, 임시 파일을 남기지 않는다', () => {
    const store = createPersistence({ dir, now: at('2026-12-09T10:00:00') })
    store.save(sample('샵바이'))

    expect(createPersistence({ dir, now: at('2026-12-09T11:00:00') }).load()).toEqual(sample('샵바이'))
    expect(readdirSync(dir).sort()).toEqual(['data.json'])
  })
  it('그날 처음 덮어쓸 때 덮어쓰기 직전 파일을 그날 날짜로 백업한다', () => {
    createPersistence({ dir, now: at('2026-12-09T09:00:00') }).save(sample('A'))
    createPersistence({ dir, now: at('2026-12-09T10:00:00') }).save(sample('B'))
    createPersistence({ dir, now: at('2026-12-09T18:00:00') }).save(sample('B2'))
    createPersistence({ dir, now: at('2026-12-10T09:00:00') }).save(sample('C'))

    const backups = join(dir, 'backups')
    expect(readdirSync(backups).sort()).toEqual(['data-2026-12-09.json', 'data-2026-12-10.json'])
    expect(JSON.parse(readFileSync(join(backups, 'data-2026-12-09.json'), 'utf8'))).toEqual(sample('A'))
    expect(JSON.parse(readFileSync(join(backups, 'data-2026-12-10.json'), 'utf8'))).toEqual(sample('B2'))
  })

  it('백업은 최근 7일치만 남긴다', () => {
    for (let day = 1; day <= 10; day++) {
      const d = String(day).padStart(2, '0')
      createPersistence({ dir, now: at(`2026-12-${d}T09:00:00`) }).save(sample(`day${d}`))
    }
    expect(readdirSync(join(dir, 'backups')).sort()).toEqual([
      'data-2026-12-04.json',
      'data-2026-12-05.json',
      'data-2026-12-06.json',
      'data-2026-12-07.json',
      'data-2026-12-08.json',
      'data-2026-12-09.json',
      'data-2026-12-10.json',
    ])
  })
})

describe('깨진 파일 복구', () => {
  it('파일이 깨졌으면 옆으로 치워 두고 가장 최근 백업을 읽는다', () => {
    createPersistence({ dir, now: at('2026-12-08T09:00:00') }).save(sample('A'))
    createPersistence({ dir, now: at('2026-12-08T10:00:00') }).save(sample('B'))
    createPersistence({ dir, now: at('2026-12-09T09:00:00') }).save(sample('C'))
    writeFileSync(join(dir, 'data.json'), '{"version":1,"areas":[')

    const loaded = createPersistence({ dir, now: at('2026-12-09T12:34:56') }).load()

    expect(loaded).toEqual(sample('B'))
    expect(readdirSync(dir).sort()).toEqual(['backups', 'data.corrupt-20261209-123456.json', 'data.json'])
  })

  it('읽어 온 백업은 바로 data.json으로 써 둔다. 저장 없이 꺼도 다음에 같은 데이터로 연다', () => {
    mkdirSync(join(dir, 'backups'))
    writeFileSync(join(dir, 'backups', 'data-2026-12-08.json'), JSON.stringify(sample('B')))
    writeFileSync(join(dir, 'data.json'), 'not json')

    createPersistence({ dir, now: at('2026-12-09T12:00:00') }).load()

    expect(createPersistence({ dir, now: at('2026-12-09T13:00:00') }).load()).toEqual(sample('B'))
  })

  it('백업을 data.json으로 쓰다 실패해도 data.json이 제자리에 남아, 다음에 열 때 다시 백업을 읽는다', () => {
    mkdirSync(join(dir, 'backups'))
    writeFileSync(join(dir, 'backups', 'data-2026-12-08.json'), JSON.stringify(sample('B')))
    writeFileSync(join(dir, 'data.json'), 'not json')
    mkdirSync(join(dir, 'data.json.tmp')) // 임시 파일 자리를 폴더로 막아 쓰기를 실패시킨다

    expect(() => createPersistence({ dir, now: at('2026-12-09T12:00:00') }).load()).toThrow()
    expect(readFileSync(join(dir, 'data.json'), 'utf8')).toBe('not json')

    rmSync(join(dir, 'data.json.tmp'), { recursive: true })
    expect(createPersistence({ dir, now: at('2026-12-09T13:00:00') }).load()).toEqual(sample('B'))
  })

  it('백업도 없으면 빈 데이터로 시작하고 깨진 파일은 남겨 둔다', () => {
    writeFileSync(join(dir, 'data.json'), 'not json')

    expect(createPersistence({ dir, now: at('2026-12-09T12:00:00') }).load()).toEqual(emptyData())
    expect(readdirSync(dir)).toEqual(['data.corrupt-20261209-120000.json'])
  })

  it('백업을 읽다 실패하면 깨진 파일을 치우지 않는다. 다시 열어도 같은 실패가 나고 빈 화면으로 넘어가지 않는다', () => {
    mkdirSync(join(dir, 'backups'))
    const backup = join(dir, 'backups', 'data-2026-12-08.json')
    writeFileSync(backup, JSON.stringify(sample('B')))
    writeFileSync(join(dir, 'data.json'), 'not json')
    chmodSync(backup, 0o000)
    try {
      expect(() => createPersistence({ dir, now: at('2026-12-09T12:00:00') }).load()).toThrow()
      expect(readdirSync(dir).sort()).toEqual(['backups', 'data.json'])
    } finally {
      chmodSync(backup, 0o644)
    }
  })

  it('JSON이어도 형식이 다르면 깨진 파일로 본다', () => {
    writeFileSync(join(dir, 'data.json'), JSON.stringify({ hello: 'world' }))

    expect(createPersistence({ dir, now: at('2026-12-09T12:00:00') }).load()).toEqual(emptyData())
  })
})

// v1 앱이 쓰던 그대로의 파일 내용
const V1 = {
  version: 1,
  areas: [{ id: 'a1', name: '샵바이', createdAt: '2026-12-01T09:00:00' }],
  projects: [
    {
      id: 'p1',
      name: '결제 페이지 리뉴얼',
      areaId: 'a1',
      start: '2026-12-01',
      due: '2026-12-18',
      memo: '## 배경',
      completedAt: null,
      createdAt: '2026-12-01T09:00:00',
    },
  ],
  tasks: [
    {
      id: 't1',
      title: '시안 검토',
      projectId: 'p1',
      scheduled: '2026-12-09',
      time: '14:00',
      memo: '',
      completedAt: null,
      createdAt: '2026-12-01T09:00:00',
    },
    {
      id: 't2',
      title: '주간 보고',
      projectId: null,
      scheduled: null,
      time: null,
      memo: '',
      completedAt: '2026-12-08T18:00:00',
      createdAt: '2026-12-02T09:00:00',
    },
  ],
}

// V1을 옮긴 결과: 원래 값은 그대로이고 v2의 자리는 기본값이다
const V1_AS_V2: Data = {
  version: 2,
  areas: [{ id: 'a1', name: '샵바이', createdAt: '2026-12-01T09:00:00' }],
  projects: [
    {
      id: 'p1',
      name: '결제 페이지 리뉴얼',
      areaId: 'a1',
      start: '2026-12-01',
      due: '2026-12-18',
      memo: '## 배경',
      completedAt: null,
      createdAt: '2026-12-01T09:00:00',
      deletedAt: null,
    },
  ],
  tasks: [
    {
      id: 't1',
      title: '시안 검토',
      projectId: 'p1',
      scheduled: '2026-12-09',
      time: '14:00',
      memo: '',
      completedAt: null,
      createdAt: '2026-12-01T09:00:00',
      priority: 'none',
      tagIds: [],
      recurrence: null,
      deletedAt: null,
      deletedWithProject: false,
    },
    {
      id: 't2',
      title: '주간 보고',
      projectId: null,
      scheduled: null,
      time: null,
      memo: '',
      completedAt: '2026-12-08T18:00:00',
      createdAt: '2026-12-02T09:00:00',
      priority: 'none',
      tagIds: [],
      recurrence: null,
      deletedAt: null,
      deletedWithProject: false,
    },
  ],
  tags: [],
  daysOff: { added: [], removed: [] },
}

describe('v1 데이터 옮기기', () => {
  it('버전 1 파일을 읽으면 버전 2로 옮겨 돌려주고, 옮기기 전 파일을 data.v1.json으로 남긴다', () => {
    const v1Text = JSON.stringify(V1, null, 2)
    writeFileSync(join(dir, 'data.json'), v1Text)

    const loaded = createPersistence({ dir, now: at('2026-12-09T10:00:00') }).load()

    expect(loaded).toEqual(V1_AS_V2)
    expect(readdirSync(dir).sort()).toEqual(['data.json', 'data.v1.json'])
    expect(readFileSync(join(dir, 'data.v1.json'), 'utf8')).toBe(v1Text)
    // 켜기만 해서는 원래 파일을 고쳐 쓰지 않는다. 첫 저장 때 버전 2로 바뀐다
    expect(readFileSync(join(dir, 'data.json'), 'utf8')).toBe(v1Text)
  })

  it('버전 2 파일은 그대로 읽고 사본을 만들지 않는다', () => {
    const v2: Data = {
      ...V1_AS_V2,
      tasks: [
        {
          ...V1_AS_V2.tasks[0],
          priority: 'high',
          tagIds: ['g1'],
          recurrence: { kind: 'weekly', interval: 2, weekdays: [1, 3], until: '2027-03-31' },
        },
        { ...V1_AS_V2.tasks[1], deletedAt: '2026-12-08T19:00:00', deletedWithProject: false },
      ],
      tags: [{ id: 'g1', name: '회의' }],
      daysOff: { added: ['2026-12-24'], removed: ['2026-12-25'] },
    }
    writeFileSync(join(dir, 'data.json'), JSON.stringify(v2))

    expect(createPersistence({ dir, now: at('2026-12-09T10:00:00') }).load()).toEqual(v2)
    expect(readdirSync(dir)).toEqual(['data.json'])
  })

  it('파일이 깨졌고 가장 최근 백업이 버전 1이면, 그 백업을 옮겨 읽고 사본을 남긴다', () => {
    mkdirSync(join(dir, 'backups'))
    const v1Text = JSON.stringify(V1)
    writeFileSync(join(dir, 'backups', 'data-2026-12-07.json'), JSON.stringify({ ...V1, areas: [] }))
    writeFileSync(join(dir, 'backups', 'data-2026-12-08.json'), v1Text)
    writeFileSync(join(dir, 'data.json'), '{"version":2,"areas":[')

    const loaded = createPersistence({ dir, now: at('2026-12-09T12:34:56') }).load()

    expect(loaded).toEqual(V1_AS_V2)
    expect(readdirSync(dir).sort()).toEqual(['backups', 'data.corrupt-20261209-123456.json', 'data.json', 'data.v1.json'])
    expect(readFileSync(join(dir, 'data.v1.json'), 'utf8')).toBe(v1Text)
    // 옮긴 데이터가 버전 2 data.json으로 써져 있어, 다시 켜도 그대로 읽는다
    expect(createPersistence({ dir, now: at('2026-12-09T13:00:00') }).load()).toEqual(V1_AS_V2)
  })

  it('사본을 못 남기면 옮기지 않고 불러오기를 실패로 돌린다. 원래 파일은 그대로 둔다', () => {
    const v1Text = JSON.stringify(V1)
    writeFileSync(join(dir, 'data.json'), v1Text)
    chmodSync(dir, 0o555)
    try {
      expect(() => createPersistence({ dir, now: at('2026-12-09T10:00:00') }).load()).toThrow()
      expect(readdirSync(dir)).toEqual(['data.json'])
      expect(readFileSync(join(dir, 'data.json'), 'utf8')).toBe(v1Text)
    } finally {
      chmodSync(dir, 0o755)
    }
  })

  it('사본이 이미 있으면 처음 사본을 덮어쓰지 않는다', () => {
    writeFileSync(join(dir, 'data.v1.json'), '처음 사본')
    writeFileSync(join(dir, 'data.json'), JSON.stringify(V1))

    expect(createPersistence({ dir, now: at('2026-12-09T10:00:00') }).load()).toEqual(V1_AS_V2)
    expect(readFileSync(join(dir, 'data.v1.json'), 'utf8')).toBe('처음 사본')
  })

  it('옮긴 데이터를 저장하면 버전 2 파일이 되고, 다음에는 옮기지 않고 그대로 읽는다', () => {
    writeFileSync(join(dir, 'data.json'), JSON.stringify(V1))
    const store = createPersistence({ dir, now: at('2026-12-09T10:00:00') })
    store.save(store.load())
    rmSync(join(dir, 'data.v1.json'))

    expect(createPersistence({ dir, now: at('2026-12-09T11:00:00') }).load()).toEqual(V1_AS_V2)
    expect(readdirSync(dir).sort()).toEqual(['backups', 'data.json'])
  })
})

describe('내보내기와 가져오기', () => {
  // 데이터 폴더(dir)와 다른 곳: 맥 저장·열기 창에서 고른 폴더
  let picked: string
  beforeEach(() => {
    picked = mkdtempSync(join(tmpdir(), 'tasker-picked-'))
  })
  afterEach(() => {
    rmSync(picked, { recursive: true, force: true })
  })

  it('내보낸 파일을 다시 가져오면 같은 데이터다. 고른 폴더에 임시 파일을 남기지 않는다', () => {
    const store = createPersistence({ dir, now: at('2026-12-11T10:00:00') })
    const file = join(picked, 'Tasker 백업 2026-12-11.json')

    store.exportTo(file, sample('샵바이'))

    expect(store.readImport(file)).toEqual(sample('샵바이'))
    expect(readdirSync(picked)).toEqual(['Tasker 백업 2026-12-11.json'])
  })

  it('버전 1 백업을 가져오면 버전 2로 옮겨 읽는다. 고른 파일은 그대로고 데이터 폴더에 사본(data.v1.json)도 만들지 않는다', () => {
    const v1Text = JSON.stringify(V1, null, 2)
    const file = join(picked, 'v1 백업.json')
    writeFileSync(file, v1Text)

    expect(createPersistence({ dir, now: at('2026-12-11T10:00:00') }).readImport(file)).toEqual(V1_AS_V2)
    expect(readFileSync(file, 'utf8')).toBe(v1Text)
    expect(readdirSync(picked)).toEqual(['v1 백업.json'])
    expect(readdirSync(dir)).toEqual([])
  })

  it('망가졌거나 형식이 다르거나 읽을 수 없는 파일은 이유를 담아 거부한다. 데이터 파일과 고른 파일은 그대로고, 이유에 경로가 없다', () => {
    const store = createPersistence({ dir, now: at('2026-12-11T10:00:00') })
    store.save(sample('지금 데이터'))
    const before = readFileSync(join(dir, 'data.json'), 'utf8')
    const broken = join(picked, '깨진 파일.json')
    const other = join(picked, '다른 앱.json')
    const locked = join(picked, '읽기 금지.json')
    writeFileSync(broken, '{"version":2,"areas":[')
    writeFileSync(other, JSON.stringify({ version: 2, items: [] }))
    writeFileSync(locked, JSON.stringify(sample('잠긴 백업')))
    chmodSync(locked, 0o000)

    const reasonOf = (file: string): string => {
      try {
        store.readImport(file)
      } catch (e) {
        return (e as Error).message
      }
      throw new Error('거부하지 않았다')
    }
    try {
      expect(reasonOf(broken)).toContain('깨졌')
      expect(reasonOf(other)).toContain('Tasker 백업 파일이 아닙니다')
      expect(reasonOf(locked)).toContain('읽지 못했습니다')
      expect(reasonOf(join(picked, '없는 파일.json'))).toContain('읽지 못했습니다')
      for (const file of [broken, other, locked]) expect(reasonOf(file)).not.toContain(picked)
    } finally {
      chmodSync(locked, 0o644)
    }

    expect(readFileSync(broken, 'utf8')).toBe('{"version":2,"areas":[')
    expect(JSON.parse(readFileSync(other, 'utf8'))).toEqual({ version: 2, items: [] })
    expect(readdirSync(picked).sort()).toEqual(['깨진 파일.json', '다른 앱.json', '읽기 금지.json'])
    expect(readdirSync(dir)).toEqual(['data.json'])
    expect(readFileSync(join(dir, 'data.json'), 'utf8')).toBe(before)
  })

  it('가져오면 지금 데이터를 데이터 폴더에 날짜·시각을 붙인 사본으로 남기고, 가져온 데이터로 바꿔 저장한다. 그 사본을 다시 가져오면 되돌아간다', () => {
    createPersistence({ dir, now: at('2026-12-11T09:00:00') }).save(sample('저장된 데이터'))
    const store = createPersistence({ dir, now: at('2026-12-11T14:30:05') })

    // 지금 데이터는 화면의 것이다(저장을 기다리던 변경까지)
    store.importData(sample('화면의 데이터'), sample('가져온 데이터'))

    expect(createPersistence({ dir, now: at('2026-12-11T15:00:00') }).load()).toEqual(sample('가져온 데이터'))
    const copy = join(dir, 'data.before-import-20261211-143005.json')
    expect(readdirSync(dir).sort()).toEqual(['backups', 'data.before-import-20261211-143005.json', 'data.json'])
    expect(store.readImport(copy)).toEqual(sample('화면의 데이터'))

    // 되돌리기: 사본을 다시 가져온다
    const later = createPersistence({ dir, now: at('2026-12-11T16:00:00') })
    later.importData(later.load(), later.readImport(copy))
    expect(createPersistence({ dir, now: at('2026-12-11T16:01:00') }).load()).toEqual(sample('화면의 데이터'))
  })

  it('가져오기 전 사본은 백업 7일치 정리에 지워지지 않는다', () => {
    createPersistence({ dir, now: at('2026-12-01T09:00:00') }).importData(sample('A'), sample('B'))
    for (let day = 2; day <= 10; day++) {
      const d = String(day).padStart(2, '0')
      createPersistence({ dir, now: at(`2026-12-${d}T09:00:00`) }).save(sample(`day${d}`))
    }

    expect(readdirSync(dir)).toContain('data.before-import-20261201-090000.json')
    expect(readdirSync(join(dir, 'backups'))).toHaveLength(7)
  })

  it('사본을 못 만들면 가져오지 않는다. 데이터 파일은 그대로고, 이유에 경로가 없다', () => {
    createPersistence({ dir, now: at('2026-12-11T09:00:00') }).save(sample('저장된 데이터'))
    const before = readFileSync(join(dir, 'data.json'), 'utf8')
    // 사본 자리를 폴더로 막는다. 데이터 폴더는 쓸 수 있어서, 사본 없이 저장하면 이 테스트가 잡는다
    mkdirSync(join(dir, 'data.before-import-20261211-143005.json'))

    let reason = ''
    try {
      createPersistence({ dir, now: at('2026-12-11T14:30:05') }).importData(sample('화면의 데이터'), sample('가져온 데이터'))
    } catch (e) {
      reason = (e as Error).message
    }

    expect(reason).toBe('지금 데이터의 사본을 만들지 못했습니다(EEXIST)')
    expect(reason).not.toContain(dir)
    expect(readFileSync(join(dir, 'data.json'), 'utf8')).toBe(before)
    expect(readdirSync(dir).sort()).toEqual(['data.before-import-20261211-143005.json', 'data.json'])
  })

  it('형식이 틀린 데이터는 내보내지도 가져오지도 않는다. 지금 데이터가 틀렸으면 쓸모없는 사본으로 가져오지 않는다', () => {
    const store = createPersistence({ dir, now: at('2026-12-11T14:30:05') })
    store.save(sample('저장된 데이터'))
    const before = readFileSync(join(dir, 'data.json'), 'utf8')
    const broken = { version: 2, areas: [] } as unknown as Data

    expect(() => store.exportTo(join(picked, '백업.json'), broken)).toThrow()
    expect(() => store.importData(broken, sample('가져온 데이터'))).toThrow()
    expect(() => store.importData(sample('화면의 데이터'), broken)).toThrow()

    expect(readdirSync(picked)).toEqual([])
    expect(readdirSync(dir)).toEqual(['data.json'])
    expect(readFileSync(join(dir, 'data.json'), 'utf8')).toBe(before)
  })

  it('내보낼 곳에 쓰지 못하면 이유에 경로가 없다', () => {
    chmodSync(picked, 0o555)
    try {
      expect(() => createPersistence({ dir, now: at('2026-12-11T10:00:00') }).exportTo(join(picked, '백업.json'), sample('A'))).toThrow(
        /^파일을 쓰지 못했습니다\(EACCES\)$/,
      )
    } finally {
      chmodSync(picked, 0o755)
    }
  })
})

describe('리뷰 반영: 잘못된 데이터 저장 거부', () => {
  it('형식이 맞지 않는 데이터는 저장하지 않고 기존 파일을 그대로 둔다', () => {
    const store = createPersistence({ dir, now: at('2026-12-09T10:00:00') })
    store.save(sample('원래 데이터'))

    expect(() => store.save({} as Data)).toThrow()
    // 저장은 버전 2만 받는다. 버전 1 모양이나 v2의 자리가 빠진 데이터는 거부한다
    expect(() => store.save(V1 as unknown as Data)).toThrow()
    expect(() => store.save({ version: 2, areas: [], projects: [], tasks: [] } as unknown as Data)).toThrow()
    expect(createPersistence({ dir, now: at('2026-12-09T11:00:00') }).load()).toEqual(sample('원래 데이터'))
  })
})
