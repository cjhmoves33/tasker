import {
  type CalendarRange,
  type ISODate,
  type Period,
  addISODays,
  daysBetween,
  movedPeriod,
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

type BarShape = "bar" | "mark" | "open";
export type Bar = { shape: BarShape; index: number; span: number };

export const OPEN_SPAN = 5;

export function barOf(scale: TimelineScale, { start, due }: Period): Bar | null {
  if (start === null && due === null) return null;
  if (due === null) return { shape: "open", index: scale.indexOf(start ?? ""), span: OPEN_SPAN };
  if (start === null) return { shape: "mark", index: scale.indexOf(due), span: 1 };
  const [a, b] = [scale.indexOf(start), scale.indexOf(due)];
  return { shape: "bar", index: Math.min(a, b), span: Math.abs(b - a) + 1 };
}

export const cells = (n: number) => `calc(var(--tk-tl-day) * ${n})`;

export type DragEdge = "move" | "start" | "end" | "create";

export const daysMoved = (dx: number, dayWidth: number) => (dayWidth > 0 ? Math.round(dx / dayWidth) : 0);

export function draggedPeriod(scale: TimelineScale, period: Period, edge: DragEdge, days: number, pressed = 0): Period {
  const last = scale.dayCount - 1;
  const dateAt = (index: number) => scale.dateAt(Math.min(Math.max(index, 0), last));
  const bar = barOf(scale, period);
  if (edge === "create" || bar === null) {
    const to = pressed + days;
    return { start: dateAt(Math.min(pressed, to)), due: dateAt(Math.max(pressed, to)) };
  }
  const end = bar.index + bar.span - 1;
  if (edge === "end") return { start: period.start, due: dateAt(end + days) };
  if (edge === "start") return { start: dateAt(bar.index + days), due: period.due };
  return movedPeriod(period, Math.min(Math.max(days, -bar.index), last - end));
}

export type VisibleCells = { first: number; last: number };

export function offscreenSide({ index, span }: Bar, visible: VisibleCells): "before" | "after" | null {
  if (index + span - 1 < visible.first) return "before";
  return index > visible.last ? "after" : null;
}
