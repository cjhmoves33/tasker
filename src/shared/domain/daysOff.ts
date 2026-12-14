import { weekdayOf, yearOf } from "./dates";
import type { Data, DaysOff, HolidayList, ISODate } from "./types";

export type CalendarDay = {
  date: ISODate;
  dayOff: boolean;
  holiday: string | null;
};

export type DaysOffIndex = {
  covers: (year: number) => boolean;
  weekdaysOff: ISODate[];
  days: CalendarDay[];
  added: ReadonlySet<ISODate>;
  removed: ReadonlySet<ISODate>;
};

export const isWeekend = (date: ISODate) => weekdayOf(date) >= 6;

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
  const years = new Set(holidays.coveredYears);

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

export type DayOffEntry = CalendarDay & {
  mark: "added" | "removed" | null;
};

type DaysOffYear = {
  noHolidayInfo: boolean;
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
