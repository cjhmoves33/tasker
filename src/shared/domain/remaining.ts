import { addDays, differenceInBusinessDays, differenceInCalendarDays, parseISO } from "date-fns";
import { yearOf } from "./dates";
import type { DaysOffIndex } from "./daysOff";
import type { ISODate, Remaining } from "./types";

export const SOON_DAYS = 3;

export function remaining(due: ISODate, today: ISODate, off: DaysOffIndex): Remaining {
  const dueDate = parseISO(due);
  const todayDate = parseISO(today);
  const days = differenceInCalendarDays(dueDate, todayDate);
  // (오늘, 마감] 구간의 평일 수 = [내일, 마감+1) 구간의 평일 수
  const weekdays = Math.max(0, differenceInBusinessDays(addDays(dueDate, 1), addDays(todayDate, 1)));
  const weekdaysOff = Math.max(0, countUpTo(off.weekdaysOff, due) - countUpTo(off.weekdaysOff, today));
  return {
    days,
    label: days > 0 ? `D-${days}` : days === 0 ? "D-Day" : `D+${-days}`,
    businessDays: weekdays - weekdaysOff,
    state: days < 0 ? "overdue" : days <= SOON_DAYS ? "soon" : "normal",
    noHolidayInfo: days > 0 && !off.covers(yearOf(due)),
  };
}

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
