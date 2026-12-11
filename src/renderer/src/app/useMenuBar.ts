import { useEffect, useEffectEvent, useRef } from 'react'
import { type Data, type ISODate, type MenuBarView, menuBar } from '../../../shared/domain'
import type { MenuBarOpenTarget } from '../../../shared/ipc'
import { KOREAN_HOLIDAYS } from './holidays'

type Handlers = {
  /** 메뉴에서 체크한 할 일. 메뉴에 보였던 할 일일 때만 부른다 */
  onCheck(taskId: string): void
  /** "n개 더 보기"·"빠른 추가…": main이 창을 이미 보였다 */
  onOpen(target: MenuBarOpenTarget): void
}

/**
 * 메뉴 막대 아이콘과 화면을 잇는다(spec-v3 "메뉴 막대 아이콘", ADR 0006).
 * - 데이터나 오늘이 바뀔 때마다 도메인 menuBar 질의 결과를 main에 보낸다. 창이 숨은 동안에도 1분마다 오늘을 다시 계산하므로
 *   자정이 지나면 메뉴와 숫자가 바뀐다. 보낸 것과 내용이 같으면 다시 보내지 않는다.
 * - 메뉴에서 체크한 할 일은 마지막으로 보낸 메뉴에 있던 할 일일 때만 넘긴다. 체크 명령은 켜고 끄는 것이라,
 *   그사이 창에서 이미 끝낸 할 일이면 다시 열린 할 일로 되돌리게 되기 때문이다.
 */
export function useMenuBar(data: Data | null, today: ISODate, handlers: Handlers): void {
  const sent = useRef<{ view: MenuBarView; json: string } | null>(null)

  useEffect(() => {
    if (!data) return
    const view = menuBar(data, today, KOREAN_HOLIDAYS)
    const json = JSON.stringify(view)
    if (json === sent.current?.json) return
    sent.current = { view, json }
    window.tasker.sendMenuBar(view)
  }, [data, today])

  const check = useEffectEvent((taskId: string) => {
    if (sent.current?.view.groups.some((g) => g.tasks.some((t) => t.id === taskId))) handlers.onCheck(taskId)
  })
  const open = useEffectEvent((target: MenuBarOpenTarget) => handlers.onOpen(target))
  useEffect(() => window.tasker.onMenuBarCheck((taskId) => check(taskId)), [])
  useEffect(() => window.tasker.onMenuBarOpen((target) => open(target)), [])
}
