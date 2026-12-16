import { addDays, differenceInBusinessDays, parseISO } from "date-fns";
import { daysBetween, yearOf } from "./dates";
import type { DaysOffIndex } from "./daysOff";
import type { ISODate, Remaining } from "./types";

export const SOON_DAYS = 3;

const weekdaysAfterThrough = (start: ISODate, end: ISODate): number =>
  Math.max(0, differenceInBusinessDays(addDays(parseISO(end), 1), addDays(parseISO(start), 1)));

function remaining(due: ISODate, today: ISODate, off: DaysOffIndex): Remaining {
  const days = daysBetween(today, due);
  const weekdays = weekdaysAfterThrough(today, due);
  const weekdaysOff = Math.max(0, countUpTo(off.weekdaysOff, due) - countUpTo(off.weekdaysOff, today));
  return {
    days,
    label: days > 0 ? `D-${days}` : days === 0 ? "D-Day" : `D+${-days}`,
    businessDays: weekdays - weekdaysOff,
    state: days < 0 ? "overdue" : days <= SOON_DAYS ? "soon" : "normal",
    noHolidayInfo: days > 0 && !off.covers(yearOf(due)),
  };
}

export const remainingOf = (due: ISODate | null, today: ISODate, off: DaysOffIndex): Remaining | null =>
  due === null ? null : remaining(due, today, off);

function countUpTo(sorted: ISODate[], date: ISODate): number {
  let lo = 0;
  let hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (sorted[mid] <= date) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
