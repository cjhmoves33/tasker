import { getDay, parseISO } from "date-fns";
import { yearOf } from "./dates";
import type { Data, DaysOff, HolidayList, ISODate } from "./types";

/** 캘린더에 표시할 날. 공휴일이거나 쉬는 날이다 */
export type CalendarDay = {
  date: ISODate;
  /** 쉬는 날이다(날짜 숫자를 빨갛게). 직접 뺀 공휴일은 false */
  dayOff: boolean;
  /** 공휴일 이름. 같은 날 공휴일이 겹치면 함께 적는다. 직접 더한 날은 null */
  holiday: string | null;
};

export type DaysOffIndex = {
  /** 공휴일 목록이 있는 해 */
  covers: (year: number) => boolean;
  /** 쉬는 날 가운데 평일인 것, 날짜 순 */
  weekdaysOff: ISODate[];
  /** 공휴일이거나 쉬는 날인 날, 날짜 순 */
  days: CalendarDay[];
  /** 데이터에서 직접 더한 날과 뺀 날 */
  added: ReadonlySet<ISODate>;
  removed: ReadonlySet<ISODate>;
};

export const isWeekend = (date: ISODate) => {
  const dow = getDay(parseISO(date));
  return dow === 0 || dow === 6;
};

const indexes = new WeakMap<HolidayList, WeakMap<DaysOff, DaysOffIndex>>();

export function daysOffOf(data: Data, holidays: HolidayList): DaysOffIndex {
  let byDaysOff = indexes.get(holidays);
  if (!byDaysOff) indexes.set(holidays, (byDaysOff = new WeakMap()));
  const cached = byDaysOff.get(data.daysOff);
  if (cached) return cached;

  const names = new Map<ISODate, string>();
  for (const h of holidays.holidays) names.set(h.date, names.has(h.date) ? `${names.get(h.date)}, ${h.name}` : h.name);
  const added = new Set(data.daysOff.added);
  const removed = new Set(data.daysOff.removed);
  const isDayOff = (date: ISODate) => (names.has(date) || added.has(date)) && !removed.has(date);
  const marked = [...new Set([...names.keys(), ...added])].filter((d) => names.has(d) || isDayOff(d)).sort();
  const years = new Set(holidays.years);

  const index: DaysOffIndex = {
    covers: (year) => years.has(year),
    weekdaysOff: marked.filter((d) => isDayOff(d) && !isWeekend(d)),
    days: marked.map((date) => ({ date, dayOff: isDayOff(date), holiday: names.get(date) ?? null })),
    added,
    removed,
  };
  byDaysOff.set(data.daysOff, index);
  return index;
}

/** 설정 화면 "쉬는 날"의 한 줄: 공휴일이거나 직접 더하거나 뺀 날. 직접 뺀 날은 공휴일이 아니면 쉬는 날도 공휴일도 아니다 */
export type DayOffEntry = CalendarDay & {
  /**
   * 직접 입력: 'added'는 직접 더한 날(공휴일이 아닌 날), 'removed'는 쉬는 날에서 직접 뺀 날, null은 공휴일 목록 그대로.
   * 공휴일을 더한 것은 쉬는 날을 바꾸지 않으므로 null로 본다. 그 날도 쉬는 날에서 빼면 된다(dayOff.remove가 더한 표시도 지운다)
   */
  mark: "added" | "removed" | null;
};

/** 설정 화면 "쉬는 날"에서 고른 해 */
export type DaysOffYear = {
  /** 이 해의 공휴일 목록이 없다 */
  noHolidayInfo: boolean;
  /** 그 해의 공휴일과 직접 더하거나 뺀 날, 날짜 순 */
  days: DayOffEntry[];
};

export function daysOffYear(data: Data, year: number, holidays: HolidayList): DaysOffYear {
  const off = daysOffOf(data, holidays);
  const { added, removed } = off;
  const inYear = (date: ISODate) => yearOf(date) === year;
  const byDate = new Map(off.days.filter((d) => inYear(d.date)).map((d) => [d.date, d]));
  const dates = [...new Set([...byDate.keys(), ...[...added].filter(inYear), ...[...removed].filter(inYear)])].sort();
  return {
    noHolidayInfo: !off.covers(year),
    days: dates.map((date) => {
      const day = byDate.get(date) ?? { date, dayOff: false, holiday: null };
      const mark = removed.has(date) ? "removed" : added.has(date) && !day.holiday ? "added" : null;
      return { ...day, mark };
    }),
  };
}
