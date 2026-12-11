import { describe, expect, it } from 'vitest'
import { externalUrl, isAppUrl, loginItemStatusFrom, menuBarViewFrom, openAtLoginFrom } from './security'

const packaged = { indexFile: '/Applications/Tasker.app/Contents/Resources/app.asar/out/renderer/index.html' }
const dev = { indexFile: '/repo/out/renderer/index.html', devUrl: 'http://localhost:5173' }

describe('앱 주소 판정', () => {
  it('패키지 앱에서는 번들의 index.html만 앱 주소로 본다(쿼리·해시는 무시)', () => {
    expect(isAppUrl('file:///Applications/Tasker.app/Contents/Resources/app.asar/out/renderer/index.html?state=%7B%7D', packaged)).toBe(true)
    expect(isAppUrl('file:///Applications/Tasker.app/Contents/Resources/app.asar/out/renderer/index.html#x', packaged)).toBe(true)
    expect(isAppUrl('file:///etc/passwd', packaged)).toBe(false)
    expect(isAppUrl('https://evil.example/', packaged)).toBe(false)
    expect(isAppUrl('HTTPS://evil.example/', packaged)).toBe(false)
  })

  it('개발 중에는 개발 서버와 같은 출처만 앱 주소로 본다', () => {
    expect(isAppUrl('http://localhost:5173/?state=1', dev)).toBe(true)
    expect(isAppUrl('http://localhost:5174/', dev)).toBe(false)
    expect(isAppUrl('http://evil.example/', dev)).toBe(false)
  })

  it('URL이 아닌 값은 앱 주소가 아니다', () => {
    expect(isAppUrl('', packaged)).toBe(false)
    expect(isAppUrl('not a url', packaged)).toBe(false)
  })
})

describe('외부 브라우저로 열 주소', () => {
  it('http·https만 대소문자 상관없이 정규화해서 돌려준다', () => {
    expect(externalUrl('https://example.com/a')).toBe('https://example.com/a')
    expect(externalUrl('HTTPS://Example.com/a')).toBe('https://example.com/a')
    expect(externalUrl('http://example.com')).toBe('http://example.com/')
  })

  it('그 밖의 스킴은 열지 않는다', () => {
    for (const url of ['file:///etc/passwd', 'javascript:alert(1)', 'mailto:a@b.c', 'smb://host/share', 'not a url']) {
      expect(externalUrl(url)).toBeNull()
    }
  })
})

describe('화면이 보낸 메뉴 막대 내용', () => {
  const view = {
    groups: [
      { kind: 'slipped', tasks: [{ id: 't1', title: '스키마 확인', time: null }] },
      { kind: 'scheduled', tasks: [{ id: 't2', title: '스탠드업', time: '09:30' }] },
    ],
    more: 0,
    total: 2,
  }

  it('형식이 맞으면 같은 내용을 돌려준다. 할 일이 없는 메뉴도 맞다', () => {
    expect(menuBarViewFrom(view)).toEqual(view)
    expect(menuBarViewFrom({ groups: [], more: 0, total: 0 })).toEqual({ groups: [], more: 0, total: 0 })
  })

  it('모르는 칸은 버린다', () => {
    const extra = { ...view, groups: [{ ...view.groups[0], tasks: [{ ...view.groups[0].tasks[0], memo: '비밀' }] }], total: 1, x: 1 }
    expect(menuBarViewFrom(extra)).toEqual({ groups: [{ kind: 'slipped', tasks: [{ id: 't1', title: '스키마 확인', time: null }] }], more: 0, total: 1 })
  })

  // 할 일 하나짜리 맞는 메뉴에서 한 칸만 바꾼다
  const task = (patch: object) => ({ groups: [{ kind: 'scheduled', tasks: [{ id: 't2', title: '스탠드업', time: '09:30', ...patch }] }], more: 0, total: 1 })

  it('할 일의 시각이 HH:MM이 아니면 메뉴 전체를 버리지 않고 그 시각만 비워 받는다', () => {
    for (const time of ['9:30', '09:30:00', undefined, 930, '']) {
      expect(menuBarViewFrom(task({ time })), String(time)).toEqual({
        groups: [{ kind: 'scheduled', tasks: [{ id: 't2', title: '스탠드업', time: null }] }],
        more: 0,
        total: 1,
      })
    }
  })

  it('형식이 틀리면 null이다', () => {
    expect(menuBarViewFrom(task({}))).not.toBeNull()
    for (const bad of [
      null,
      'menu',
      [],
      { groups: [], more: 0 },
      { ...view, groups: 'x' },
      { groups: [{ kind: 'done', tasks: [{ id: 't1', title: 'a', time: null }] }], more: 0, total: 1 },
      { groups: [{ kind: 'slipped', tasks: 'x' }], more: 0, total: 0 },
      task({ id: '' }),
      task({ id: 3 }),
      task({ title: null }),
      { groups: [], more: -1, total: -1 },
      { groups: [], more: 0, total: 0.5 },
      { ...view, total: '2' },
    ]) {
      expect(menuBarViewFrom(bad), JSON.stringify(bad)).toBeNull()
    }
  })

  it('묶음 순서(밀린 할 일 → 오늘)나 개수가 질의 결과와 맞지 않으면 null이다', () => {
    const tasks = (n: number, from = 0) => Array.from({ length: n }, (_, i) => ({ id: `t${from + i}`, title: `할 일 ${from + i}`, time: null }))
    // 묶음 순서가 바뀜, 같은 묶음이 두 번, 빈 묶음
    expect(menuBarViewFrom({ groups: [...view.groups].reverse(), more: 0, total: 2 })).toBeNull()
    expect(menuBarViewFrom({ groups: [view.groups[0], view.groups[0]], more: 0, total: 2 })).toBeNull()
    expect(menuBarViewFrom({ groups: [{ kind: 'slipped', tasks: [] }], more: 0, total: 0 })).toBeNull()
    // 보이는 할 일 + 남은 수 = 전체 수
    expect(menuBarViewFrom({ ...view, total: 3 })).toBeNull()
    // 10개까지만 보이고, 10개가 안 되면 남은 수가 없다
    expect(menuBarViewFrom({ groups: [{ kind: 'slipped', tasks: tasks(10) }], more: 2, total: 12 })).not.toBeNull()
    expect(menuBarViewFrom({ groups: [{ kind: 'slipped', tasks: tasks(11) }], more: 1, total: 12 })).toBeNull()
    expect(menuBarViewFrom({ groups: [{ kind: 'slipped', tasks: tasks(9) }], more: 1, total: 10 })).toBeNull()
  })
})

describe('맥 켤 때 자동 실행', () => {
  it('화면이 보낸 켜기·끄기는 참·거짓만 받는다', () => {
    expect(openAtLoginFrom(true)).toBe(true)
    expect(openAtLoginFrom(false)).toBe(false)
    for (const v of [undefined, null, 1, 'true', {}, []]) expect(openAtLoginFrom(v)).toBeNull()
  })

  it('로그인 항목 상태는 OS가 주는 네 가지만 읽는다', () => {
    for (const v of ['enabled', 'not-registered', 'requires-approval', 'not-found']) expect(loginItemStatusFrom(v)).toBe(v)
    for (const v of [undefined, '', 'Enabled', 'on', true]) expect(loginItemStatusFrom(v)).toBeNull()
  })
})
