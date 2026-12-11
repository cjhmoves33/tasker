import { describe, expect, it } from 'vitest'
import { loginItemView } from './loginItem'

describe('맥 켤 때 자동 실행 구역에 보일 것', () => {
  it('설정 화면을 열 때는 OS가 돌려준 상태 그대로 보이고, 켜진 것은 enabled뿐이다', () => {
    expect(loginItemView('enabled', null)).toEqual({ hasSwitch: true, isOn: true, guide: null })
    expect(loginItemView('not-registered', null)).toEqual({ hasSwitch: true, isOn: false, guide: null })
    expect(loginItemView('not-found', null)).toEqual({ hasSwitch: true, isOn: false, guide: null })
  })

  it('켜서 enabled가 돌아오면 켠 채로 두고 안내가 없다', () => {
    expect(loginItemView('enabled', 'on')).toEqual({ hasSwitch: true, isOn: true, guide: null })
  })

  it('켰는데 켜진 상태로 돌아오지 않으면 칸을 끄고 직접 추가하는 안내를 띄운다', () => {
    expect(loginItemView('not-registered', 'on')).toEqual({ hasSwitch: true, isOn: false, guide: 'failedOn' })
    expect(loginItemView('not-found', 'on')).toEqual({ hasSwitch: true, isOn: false, guide: 'failedOn' })
  })

  it('승인 대기면 칸을 끄고 허용하라는 안내를 띄운다. 열 때 읽은 상태여도 같다', () => {
    expect(loginItemView('requires-approval', 'on')).toEqual({ hasSwitch: true, isOn: false, guide: 'approve' })
    expect(loginItemView('requires-approval', null)).toEqual({ hasSwitch: true, isOn: false, guide: 'approve' })
  })

  it('끄고 not-registered가 돌아오면 안내가 없고, 여전히 켜져 있으면 켠 채로 두고 직접 빼는 안내를 띄운다', () => {
    expect(loginItemView('not-registered', 'off')).toEqual({ hasSwitch: true, isOn: false, guide: null })
    expect(loginItemView('enabled', 'off')).toEqual({ hasSwitch: true, isOn: true, guide: 'failedOff' })
  })

  it('상태를 읽지 못하면 칸을 끄고 시스템 설정에서 확인하라는 안내를 띄운다', () => {
    expect(loginItemView('unreadable', null)).toEqual({ hasSwitch: true, isOn: false, guide: 'unreadable' })
    expect(loginItemView('unreadable', 'on')).toEqual({ hasSwitch: true, isOn: false, guide: 'unreadable' })
  })

  it('앱이 등록할 수 없는 환경이면 켜기 칸 없이 직접 추가하는 안내만 둔다(승인 대기면 허용 안내)', () => {
    expect(loginItemView('not-registered', null, false)).toEqual({ hasSwitch: false, isOn: false, guide: 'manual' })
    expect(loginItemView('unreadable', null, false)).toEqual({ hasSwitch: false, isOn: false, guide: 'manual' })
    expect(loginItemView('requires-approval', null, false)).toEqual({ hasSwitch: false, isOn: false, guide: 'approve' })
  })
})
