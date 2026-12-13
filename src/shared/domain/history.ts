import { type Command, apply, purgeExpired, removeItems } from "./apply";
import type { Ctx, Data, ISODate } from "./types";

/** 실행 취소할 수 있는 최근 단계 수 */
const UNDO_LIMIT = 50;

/**
 * 지금 데이터와 실행 취소 이력. 화면 상태가 앱을 켜 둔 동안만 들고 있고, 저장하지 않는다.
 * 단계마다 그때의 데이터를 통째로 기억한다. apply는 늘 새 Data를 만들되 바뀌지 않은 항목은 그대로 함께 쓰므로 가볍다.
 */
export type UndoHistory = {
  readonly data: Data;
  /** 실행 취소하면 돌아갈 데이터. 끝이 가장 최근이다 */
  readonly past: readonly Data[];
  /** 다시 실행하면 돌아올 데이터. 끝이 가장 최근에 실행 취소한 것이다 */
  readonly future: readonly Data[];
};

/** 실행 취소할 것이 없는 이력으로 시작한다. 앱을 켜서 불러온 데이터가 여기서 시작한다. */
export const startHistory = (data: Data): UndoHistory => ({ data, past: [], future: [] });

/**
 * 사람이 한 명령을 적용하고 이력에 남긴다. 다시 실행할 것은 비운다.
 * 내용이 바뀌지 않으면 단계로 남기지 않고 이력을 그대로 돌려준다. 규칙에 어긋나면 DomainError를 던진다.
 */
export function record(history: UndoHistory, command: Command, ctx: Ctx): UndoHistory {
  const data = apply(history.data, command, ctx);
  if (sameContent(data, history.data)) return history;
  return { data, past: [...history.past, history.data].slice(-UNDO_LIMIT), future: [] };
}

/** 방금 한 변경을 거꾸로 돌린다. 돌릴 것이 없으면 이력을 그대로 돌려준다. */
export function undo(history: UndoHistory): UndoHistory {
  const previous = history.past.at(-1);
  if (!previous) return history;
  return { data: previous, past: history.past.slice(0, -1), future: [...history.future, history.data] };
}

/** 실행 취소한 변경을 다시 적용한다. 다시 실행할 것이 없으면 이력을 그대로 돌려준다. */
export function redo(history: UndoHistory): UndoHistory {
  const next = history.future.at(-1);
  if (!next) return history;
  return { data: next, past: [...history.past, history.data], future: history.future.slice(0, -1) };
}

/**
 * 휴지통에 들어간 지 30일 지난 항목을 영구 삭제한다. 앱을 켤 때와 날짜가 바뀔 때 부른다.
 * 사람의 조작이 아니므로 단계로 남기지 않고, 이력의 모든 사본에도 적용한다. 사본마다 30일 지난 휴지통 항목을 없애고,
 * 지금 데이터에서 정리한 항목은 사본에서 휴지통 밖에 있어도 없앤다. 그래서 실행 취소·다시 실행해도 정리한 항목이 되살아나지 않는다.
 * 정리로 내용이 같아진 단계는 뺀다. 정리할 것이 없으면 이력을 그대로 돌려준다.
 */
export function purgeExpiredTrash(history: UndoHistory, today: ISODate): UndoHistory {
  const data = purgeExpired(history.data, today);
  const goneIds = (items: { id: string }[], kept: { id: string }[]) => {
    const keptIds = new Set(kept.map((x) => x.id));
    return new Set(items.filter((x) => !keptIds.has(x.id)).map((x) => x.id));
  };
  const goneProjects = goneIds(history.data.projects, data.projects);
  const goneTasks = goneIds(history.data.tasks, data.tasks);
  const purge = (d: Data) => removeItems(purgeExpired(d, today), goneProjects, goneTasks);
  const past = history.past.map(purge);
  const future = history.future.map(purge);
  const unchanged = (before: readonly Data[], after: Data[]) => after.every((d, i) => d === before[i]);
  if (data === history.data && unchanged(history.past, past) && unchanged(history.future, future)) return history;
  return { data, past: withoutRepeats(past, data), future: withoutRepeats(future, data) };
}

/** 이웃한 단계끼리, 그리고 지금 데이터와 내용이 같은 단계를 뺀다. steps의 끝이 지금 데이터 쪽이다 */
function withoutRepeats(steps: Data[], data: Data): Data[] {
  const kept: Data[] = [];
  for (const step of steps) if (kept.length === 0 || !sameContent(kept.at(-1), step)) kept.push(step);
  if (kept.length > 0 && sameContent(kept.at(-1), data)) kept.pop();
  return kept;
}

/** 내용이 같은지 본다. apply는 바뀌지 않은 항목을 그대로 함께 쓰므로 대부분 참조 비교에서 끝난다. */
function sameContent(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) return false;
  return keys.every((k) => sameContent((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
}
