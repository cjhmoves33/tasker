import { format } from 'date-fns'
import { useCallback, useEffect, useRef, useState } from 'react'
import { type Command, type Ctx, type Data, DomainError, type DomainErrorCode, type ISODate, apply, toISODate } from '../../../shared/domain'

const SAVE_DELAY_MS = 300

export const todayISO = (): ISODate => toISODate(new Date())

function makeCtx(): Ctx {
  return {
    today: todayISO(),
    now: format(new Date(), "yyyy-MM-dd'T'HH:mm:ss"),
    newId: () => crypto.randomUUID(),
  }
}

export type Dispatch = (command: Command) => DomainErrorCode | null

/** 불러오기·저장 실패. 화면에 알려서 사용자가 모르는 사이에 작업이 사라지지 않게 한다. */
export type Problem = { kind: 'load' | 'save'; message: string }

/** IPC 오류 앞에 붙는 "Error invoking remote method '…': Error: "를 떼고 원인만 남긴다 */
const messageOf = (e: unknown) =>
  (e instanceof Error ? e.message : String(e)).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')

/**
 * 앱 데이터 하나와 dispatch.
 * dispatch는 도메인 apply로 새 데이터를 만들고, 저장은 300ms 단위로 묶어 보낸다.
 * 규칙에 어긋난 명령은 데이터를 바꾸지 않고 오류 코드를 돌려준다.
 */
export function useTasker() {
  const [data, setData] = useState<Data | null>(null)
  const [today, setToday] = useState(todayISO)
  const [problem, setProblem] = useState<Problem | null>(null)
  const dataRef = useRef<Data | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    window.tasker
      .load()
      .then((loaded) => {
        dataRef.current = loaded
        setData(loaded)
      })
      .catch((e) => setProblem({ kind: 'load', message: messageOf(e) }))
  }, [])

  /** 지금 데이터를 저장한다. 실패하면 알림을 띄우고, 다음 저장이 성공하면 알림을 내린다. */
  const saveNow = useCallback(() => {
    if (!dataRef.current) return
    window.tasker
      .save(dataRef.current)
      .then(() => setProblem((p) => (p?.kind === 'save' ? null : p)))
      .catch((e) => setProblem({ kind: 'save', message: messageOf(e) }))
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
        if (!window.tasker.saveSync(dataRef.current)) console.error('[tasker] 창을 닫기 전 저장에 실패했습니다')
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
      saveNow()
    }, SAVE_DELAY_MS)
    return null
  }, [saveNow])

  return { data, today, dispatch, problem, retrySave: saveNow }
}
