import { type Command, apply, purgeExpired, removeItems } from "./apply";
import type { Ctx, Data, ISODate } from "./types";

const UNDO_LIMIT = 50;

export type UndoHistory = {
  readonly data: Data;
  readonly past: readonly Data[];
  readonly future: readonly Data[];
};

export const startHistory = (data: Data): UndoHistory => ({ data, past: [], future: [] });

export function record(history: UndoHistory, command: Command, ctx: Ctx): UndoHistory {
  const data = apply(history.data, command, ctx);
  if (sameContent(data, history.data)) return history;
  return { data, past: [...history.past, history.data].slice(-UNDO_LIMIT), future: [] };
}

export function undo(history: UndoHistory): UndoHistory {
  const previous = history.past.at(-1);
  if (!previous) return history;
  return { data: previous, past: history.past.slice(0, -1), future: [...history.future, history.data] };
}

export function redo(history: UndoHistory): UndoHistory {
  const next = history.future.at(-1);
  if (!next) return history;
  return { data: next, past: [...history.past, history.data], future: history.future.slice(0, -1) };
}

export function purgeExpiredTrash(history: UndoHistory, today: ISODate): UndoHistory {
  const data = purgeExpired(history.data, today);
  const goneIds = (items: { id: string }[], kept: { id: string }[]) => {
    const keptIds = new Set(kept.map((x) => x.id));
    return new Set(items.filter((x) => !keptIds.has(x.id)).map((x) => x.id));
  };
  const gone = {
    areas: goneIds(history.data.areas, data.areas),
    projects: goneIds(history.data.projects, data.projects),
    tasks: goneIds(history.data.tasks, data.tasks),
  };
  const purge = (d: Data) => removeItems(purgeExpired(d, today), gone);
  const past = history.past.map(purge);
  const future = history.future.map(purge);
  const unchanged = (before: readonly Data[], after: Data[]) => after.every((d, i) => d === before[i]);
  if (data === history.data && unchanged(history.past, past) && unchanged(history.future, future)) return history;
  return { data, past: withoutRepeats(past, data), future: withoutRepeats(future, data) };
}

function withoutRepeats(steps: Data[], data: Data): Data[] {
  const kept: Data[] = [];
  for (const step of steps) if (kept.length === 0 || !sameContent(kept.at(-1), step)) kept.push(step);
  if (kept.length > 0 && sameContent(kept.at(-1), data)) kept.pop();
  return kept;
}

function sameContent(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) return false;
  return keys.every((k) => sameContent(Reflect.get(a, k), Reflect.get(b, k)));
}
