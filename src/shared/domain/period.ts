import { addISODays, daysBetween, isISODate } from "./dates";
import type { ISODate, Period } from "./types";

export const NO_PERIOD: Period = { start: null, due: null };
export const oneDay = (date: ISODate): Period => ({ start: date, due: date });

export const isOneDay = ({ start, due }: Period) => start !== null && start === due;
export const firstDay = ({ start, due }: Period) => start ?? due;
export const lastDay = ({ start, due }: Period) => due ?? start;

export function periodProblem({ start, due }: Period): "invalid-date" | "start-after-due" | null {
  if ((start !== null && !isISODate(start)) || (due !== null && !isISODate(due))) return "invalid-date";
  return start !== null && due !== null && start > due ? "start-after-due" : null;
}

export const movedPeriod = ({ start, due }: Period, days: number): Period => ({
  start: start === null ? null : addISODays(start, days),
  due: due === null ? null : addISODays(due, days),
});

export function periodFrom(period: Period, first: ISODate): Period {
  const from = firstDay(period);
  return from === null ? oneDay(first) : movedPeriod(period, daysBetween(from, first));
}

export type Outside = { before: number; after: number };
const INSIDE: Outside = { before: 0, after: 0 };

export function outsideOf(period: Period, parent: Period | undefined): Outside {
  const first = firstDay(period);
  const last = lastDay(period);
  if (!parent || first === null || last === null) return INSIDE;
  return {
    before: parent.start !== null ? Math.max(0, daysBetween(first, parent.start)) : 0,
    after: parent.due !== null ? Math.max(0, daysBetween(parent.due, last)) : 0,
  };
}

export function coveredBy(periods: Period[]): Period {
  const dates = periods.flatMap((p) => [p.start, p.due].filter((d) => d !== null)).sort();
  return { start: dates.at(0) ?? null, due: dates.at(-1) ?? null };
}
