import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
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
    expect(readdirSync(dir).sort()).toEqual(['backups', 'data.corrupt-20261209-123456.json'])
  })

  it('백업도 없으면 빈 데이터로 시작하고 깨진 파일은 남겨 둔다', () => {
    writeFileSync(join(dir, 'data.json'), 'not json')

    expect(createPersistence({ dir, now: at('2026-12-09T12:00:00') }).load()).toEqual(emptyData())
    expect(readdirSync(dir)).toEqual(['data.corrupt-20261209-120000.json'])
  })

  it('JSON이어도 형식이 다르면 깨진 파일로 본다', () => {
    writeFileSync(join(dir, 'data.json'), JSON.stringify({ hello: 'world' }))

    expect(createPersistence({ dir, now: at('2026-12-09T12:00:00') }).load()).toEqual(emptyData())
  })
})

describe('리뷰 반영: 잘못된 데이터 저장 거부', () => {
  it('형식이 맞지 않는 데이터는 저장하지 않고 기존 파일을 그대로 둔다', () => {
    const store = createPersistence({ dir, now: at('2026-12-09T10:00:00') })
    store.save(sample('원래 데이터'))

    expect(() => store.save({} as Data)).toThrow()
    expect(() => store.save({ version: 2, areas: [], projects: [], tasks: [] } as unknown as Data)).toThrow()
    expect(createPersistence({ dir, now: at('2026-12-09T11:00:00') }).load()).toEqual(sample('원래 데이터'))
  })
})
