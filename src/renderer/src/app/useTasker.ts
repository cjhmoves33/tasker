import { useCallback, useEffect, useRef, useState } from 'react'
import {
  type Command,
  type Ctx,
  type Data,
  DomainError,
  apply,
  toISODate,
  toLocalDateTime,
} from '../../../shared/domain'
import { errorMessage } from './format'

const SAVE_DELAY_MS = 300

const todayISO = () => toISODate(new Date())

function makeCtx(): Ctx {
  const now = new Date()
  return { today: toISODate(now), now: toLocalDateTime(now), newId: () => crypto.randomUUID() }
}

/** 명령을 적용한다. 규칙에 어긋나면 데이터를 바꾸지 않고, 화면에 보여 줄 문구를 돌려준다. */
export type Dispatch = (command: Command) => string | null

/** 불러오기·저장 실패. 화면에 알려서 사용자가 모르는 사이에 작업이 사라지지 않게 한다. */
type Problem = { kind: 'load' | 'save'; message: string }

/**
 * 앱 데이터 하나와 dispatch.
 * dispatch는 도메인 apply로 새 데이터를 만들고, 저장은 300ms 단위로 묶어 보낸다.
 * 규칙에 어긋난 명령은 데이터를 바꾸지 않고 오류 문구를 돌려준다.
 */
export function useTasker() {
  const [data, setData] = useState<Data | null>(null)
  const [today, setToday] = useState(todayISO)
  const [problem, setProblem] = useState<Problem | null>(null)
  const dataRef = useRef<Data | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    void window.tasker.load().then((result) => {
      if (!result.ok) return setProblem({ kind: 'load', message: result.reason })
      dataRef.current = result.value
      setData(result.value)
    })
  }, [])

  /** 지금 데이터를 저장한다. 실패하면 알림을 띄우고, 다음 저장이 성공하면 알림을 내린다. */
  const saveNow = useCallback(() => {
    if (!dataRef.current) return
    void window.tasker.save(dataRef.current).then((result) => {
      if (result.ok) setProblem((p) => (p?.kind === 'save' ? null : p))
      else setProblem({ kind: 'save', message: result.reason })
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
        const result = window.tasker.saveSync(dataRef.current)
        if (!result.ok) console.error('[tasker] 창을 닫기 전 저장에 실패했습니다:', result.reason)
      }
    }
    window.addEventListener('beforeunload', flush)
    return () => window.removeEventListener('beforeunload', flush)
  }, [])

  const dispatch: Dispatch = useCallback(
    (command) => {
      if (!dataRef.current) return null
      let next: Data
      try {
        next = apply(dataRef.current, command, makeCtx())
      } catch (e) {
        if (e instanceof DomainError) return errorMessage(e.code)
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
    },
    [saveNow],
  )

  return { data, today, dispatch, problem, retrySave: saveNow }
}
