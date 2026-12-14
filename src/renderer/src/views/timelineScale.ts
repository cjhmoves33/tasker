import {
  type CalendarRange,
  type ISODate,
  type Period,
  addISODays,
  daysBetween,
  shiftedPeriod,
} from "../../../shared/domain";

export type TimelineScale = {
  dayCount: number;
  indexOf: (date: ISODate) => number;
  dateAt: (index: number) => ISODate;
};

export function timelineScale(range: CalendarRange): TimelineScale {
  const indexOf = (date: ISODate) => daysBetween(range.first, date);
  return { dayCount: indexOf(range.last) + 1, indexOf, dateAt: (index) => addISODays(range.first, index) };
}

export function barCells(scale: TimelineScale, start: ISODate | null, due: ISODate): { index: number; span: number } {
  const a = scale.indexOf(start ?? due);
  const b = scale.indexOf(due);
  return { index: Math.min(a, b), span: Math.abs(b - a) + 1 };
}

export const cells = (n: number) => `calc(var(--tk-tl-day) * ${n})`;

export type DragEdge = "move" | "start" | "end";

export const daysMoved = (dx: number, dayWidth: number) => (dayWidth > 0 ? Math.round(dx / dayWidth) : 0);

export function draggedPeriod(scale: TimelineScale, period: Period, edge: DragEdge, days: number): Period {
  const last = scale.dayCount - 1;
  const clamp = (index: number) => Math.min(Math.max(index, 0), last);
  const due = scale.indexOf(period.due);
  if (edge === "end") return { start: period.start, due: scale.dateAt(clamp(due + days)) };
  if (edge === "start" && period.start !== null)
    return { start: scale.dateAt(clamp(scale.indexOf(period.start) + days)), due: period.due };
  const first = period.start === null ? due : scale.indexOf(period.start);
  const shift = Math.min(Math.max(days, -first), last - due);
  return shiftedPeriod(period, scale.dateAt(due + shift));
}
