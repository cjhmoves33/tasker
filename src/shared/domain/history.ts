import { type Command, apply } from './apply'
import type { Ctx, Data } from './types'

/** 실행 취소할 수 있는 최근 단계 수 */
const UNDO_LIMIT = 50

/**
 * 지금 데이터와 실행 취소 이력. 화면 상태가 앱을 켜 둔 동안만 들고 있고, 저장하지 않는다.
 * 단계마다 그때의 데이터를 통째로 기억한다. apply는 늘 새 Data를 만들되 바뀌지 않은 항목은 그대로 함께 쓰므로 가볍다.
 */
export type UndoHistory = {
  readonly data: Data
  /** 실행 취소하면 돌아갈 데이터. 끝이 가장 최근이다 */
  readonly past: readonly Data[]
  /** 다시 실행하면 돌아올 데이터. 끝이 가장 최근에 실행 취소한 것이다 */
  readonly future: readonly Data[]
}

/** 실행 취소할 것이 없는 이력으로 시작한다. 앱을 켜서 불러온 데이터가 여기서 시작한다. */
export const startHistory = (data: Data): UndoHistory => ({ data, past: [], future: [] })

/**
 * 사람이 한 명령을 적용하고 이력에 남긴다. 다시 실행할 것은 비운다.
 * 내용이 바뀌지 않으면 단계로 남기지 않고 이력을 그대로 돌려준다. 규칙에 어긋나면 DomainError를 던진다.
 */
export function record(history: UndoHistory, command: Command, ctx: Ctx): UndoHistory {
  const data = apply(history.data, command, ctx)
  if (sameContent(data, history.data)) return history
  return { data, past: [...history.past, history.data].slice(-UNDO_LIMIT), future: [] }
}

/** 방금 한 변경을 거꾸로 돌린다. 돌릴 것이 없으면 이력을 그대로 돌려준다. */
export function undo(history: UndoHistory): UndoHistory {
  const previous = history.past.at(-1)
  if (!previous) return history
  return { data: previous, past: history.past.slice(0, -1), future: [...history.future, history.data] }
}

/** 실행 취소한 변경을 다시 적용한다. 다시 실행할 것이 없으면 이력을 그대로 돌려준다. */
export function redo(history: UndoHistory): UndoHistory {
  const next = history.future.at(-1)
  if (!next) return history
  return { data: next, past: [...history.past, history.data], future: history.future.slice(0, -1) }
}

/** 내용이 같은지 본다. apply는 바뀌지 않은 항목을 그대로 함께 쓰므로 대부분 참조 비교에서 끝난다. */
function sameContent(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false
  if (Array.isArray(a) !== Array.isArray(b)) return false
  const keys = Object.keys(a)
  if (keys.length !== Object.keys(b).length) return false
  return keys.every((k) => sameContent((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]))
}
