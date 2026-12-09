import { format } from 'date-fns'
import { useCallback, useEffect, useRef, useState } from 'react'
import { type Command, type Ctx, type Data, DomainError, type DomainErrorCode, type ISODate, apply } from '../../../shared/domain'

const SAVE_DELAY_MS = 300

export const todayISO = (): ISODate => format(new Date(), 'yyyy-MM-dd')

function makeCtx(): Ctx {
  return {
    today: todayISO(),
    now: format(new Date(), "yyyy-MM-dd'T'HH:mm:ss"),
    newId: () => crypto.randomUUID(),
  }
}

export type Dispatch = (command: Command) => DomainErrorCode | null

/**
 * 앱 데이터 하나와 dispatch.
 * dispatch는 도메인 apply로 새 데이터를 만들고, 저장은 300ms 단위로 묶어 보낸다.
 * 규칙에 어긋난 명령은 데이터를 바꾸지 않고 오류 코드를 돌려준다.
 */
export function useTasker() {
  const [data, setData] = useState<Data | null>(null)
  const [today, setToday] = useState(todayISO)
  const dataRef = useRef<Data | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    void window.tasker.load().then((loaded) => {
      dataRef.current = loaded
      setData(loaded)
    })
  }, [])

  // 날짜가 바뀌면 오늘을 다시 계산한다: 창에 다시 들어올 때, 그리고 1분마다.
  useEffect(() => {
    const tick = () => setToday(todayISO())
    window.addEventListener('focus', tick)
    const id = setInterval(tick, 60_000)
    return () => {
      window.removeEventListener('focus', tick)
      clearInterval(id)
    }
  }, [])

  // 창이 닫힐 때 미뤄 둔 저장을 바로 끝낸다.
  useEffect(() => {
    const flush = () => {
      if (timer.current && dataRef.current) {
        clearTimeout(timer.current)
        timer.current = null
        window.tasker.saveSync(dataRef.current)
      }
    }
    window.addEventListener('beforeunload', flush)
    return () => window.removeEventListener('beforeunload', flush)
  }, [])

  const dispatch: Dispatch = useCallback((command) => {
    if (!dataRef.current) return null
    let next: Data
    try {
      next = apply(dataRef.current, command, makeCtx())
    } catch (e) {
      if (e instanceof DomainError) return e.code
      throw e
    }
    dataRef.current = next
    setData(next)
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => {
      timer.current = null
      void window.tasker.save(next)
    }, SAVE_DELAY_MS)
    return null
  }, [])

  return { data, today, dispatch }
}
