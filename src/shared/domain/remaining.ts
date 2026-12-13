import { addDays, differenceInBusinessDays, differenceInCalendarDays, parseISO } from "date-fns";
import { yearOf } from "./dates";
import type { DaysOffIndex } from "./daysOff";
import type { ISODate, Remaining } from "./types";

/** 이 날 수 안으로 마감이 다가오면 임박으로 본다 */
export const SOON_DAYS = 3;

/** 남은 기간(D-n)과 남은 영업일. 영업일은 오늘 다음 날부터 마감까지의 날 중 주말과 쉬는 날을 뺀 수다. */
export function remaining(due: ISODate, today: ISODate, off: DaysOffIndex): Remaining {
  const dueDate = parseISO(due);
  const todayDate = parseISO(today);
  const days = differenceInCalendarDays(dueDate, todayDate);
  // (오늘, 마감] 구간의 평일 수 = [내일, 마감+1) 구간의 평일 수
  const weekdays = Math.max(0, differenceInBusinessDays(addDays(dueDate, 1), addDays(todayDate, 1)));
  // (오늘, 마감] 구간에 걸린 평일 쉬는 날. 날짜 순으로 정렬돼 있으니 경계 두 곳만 찾는다
  const weekdaysOff = Math.max(0, countUpTo(off.weekdaysOff, due) - countUpTo(off.weekdaysOff, today));
  return {
    days,
    label: days > 0 ? `D-${days}` : days === 0 ? "D-Day" : `D+${-days}`,
    businessDays: weekdays - weekdaysOff,
    state: days < 0 ? "overdue" : days <= SOON_DAYS ? "soon" : "normal",
    noHolidayInfo: days > 0 && !off.covers(yearOf(due)),
  };
}

/** 날짜 순으로 정렬된 목록에서 date 이하인 날의 수(이분 탐색) */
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
