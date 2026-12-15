import { addDays, differenceInCalendarDays, getDaysInMonth, parseISO, startOfISOWeek } from "date-fns";
import { isRecord } from "../isRecord";
import { addISODays, dateParts, daysBetween, isISODate, toISODate, weekdayOf } from "./dates";
import { type ISODate, RECURRENCE_KINDS, type Recurrence, type RecurrenceInput } from "./types";

export const MAX_INTERVAL = 999;

const isIntIn = (v: unknown, min: number, max: number): v is number =>
  typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;
const isInterval = (v: unknown) => isIntIn(v, 1, MAX_INTERVAL);
const isWeekdays = (v: unknown): v is number[] => Array.isArray(v) && v.length > 0 && v.every((d) => isIntIn(d, 1, 7));
const isMonthDay = (v: unknown) => isIntIn(v, 1, 31);
const isMonth = (v: unknown) => isIntIn(v, 1, 12);

export function makeRecurrence(
  input: RecurrenceInput,
  scheduled: ISODate,
  current: Recurrence | null,
): Recurrence | null {
  const { interval, until } = input;
  if (!RECURRENCE_KINDS.includes(input.kind)) return null;
  if (!isInterval(interval)) return null;
  if (input.kind === "daily") return { kind: "daily", interval, until };
  if (input.kind === "weekly") {
    const weekdays = input.weekdays ?? [weekdayOf(scheduled)];
    if (!isWeekdays(weekdays)) return null;
    return { kind: "weekly", interval, until, weekdays: [...new Set(weekdays)].sort((a, b) => a - b) };
  }
  const { month, day } = dateParts(scheduled);
  if (input.kind === "monthly") {
    if (input.monthDay !== undefined && !isMonthDay(input.monthDay)) return null;
    const monthDay = input.monthDay ?? (current?.kind === "monthly" ? current.monthDay : day);
    return { kind: "monthly", interval, until, monthDay };
  }
  const kept = current?.kind === "yearly" ? current : { month, monthDay: day };
  const anchor = { month: input.month ?? kept.month, monthDay: input.monthDay ?? kept.monthDay };
  if (!isMonth(anchor.month) || !isMonthDay(anchor.monthDay)) return null;
  return { kind: "yearly", interval, until, ...anchor };
}

export function isRecurrence(v: unknown): v is Recurrence {
  if (!isRecord(v) || !isInterval(v.interval) || !(v.until === null || isISODate(v.until))) return false;
  switch (v.kind) {
    case "daily":
      return true;
    case "weekly":
      return isWeekdays(v.weekdays);
    case "monthly":
      return isMonthDay(v.monthDay);
    case "yearly":
      return isMonth(v.month) && isMonthDay(v.monthDay);
    default:
      return false;
  }
}

export function nextOccurrence(rule: Recurrence, base: ISODate, after: ISODate): ISODate | null {
  const next = firstAfter(rule, base, after);
  if (next === null) return null;
  return rule.until !== null && next > rule.until ? null : next;
}

export function nextScheduled(rule: Recurrence, scheduled: ISODate, today: ISODate): ISODate | null {
  return nextOccurrence(rule, scheduled, scheduled > today ? scheduled : today);
}

function firstAfter(rule: Recurrence, base: ISODate, after: ISODate): ISODate | null {
  const n = rule.interval;
  const search = (k: number, datesIn: (k: number) => ISODate[]) =>
    datesIn(k).find((d) => d > after) ?? datesIn(k + 1).find((d) => d > after) ?? null;
  switch (rule.kind) {
    case "daily": {
      const k = Math.floor(daysBetween(base, after) / n);
      return search(k, (k) => [addISODays(base, k * n)]);
    }
    case "weekly": {
      const week0 = startOfISOWeek(parseISO(base));
      const k = Math.floor(differenceInCalendarDays(startOfISOWeek(parseISO(after)), week0) / 7 / n);
      return search(k, (k) => rule.weekdays.map((weekday) => toISODate(addDays(week0, k * n * 7 + weekday - 1))));
    }
    case "monthly": {
      const month0 = monthNumber(base);
      const k = Math.floor((monthNumber(after) - month0) / n);
      return search(k, (k) => {
        const month = month0 + k * n;
        return [dayOrLast(Math.floor(month / 12), (month % 12) + 1, rule.monthDay)];
      });
    }
    case "yearly": {
      const year0 = dateParts(base).year;
      const k = Math.floor((dateParts(after).year - year0) / n);
      return search(k, (k) => [dayOrLast(year0 + k * n, rule.month, rule.monthDay)]);
    }
  }
}

const monthNumber = (iso: ISODate) => {
  const { year, month } = dateParts(iso);
  return year * 12 + month - 1;
};

function dayOrLast(year: number, month: number, day: number): ISODate {
  const last = getDaysInMonth(new Date(year, month - 1, 1));
  return toISODate(new Date(year, month - 1, Math.min(day, last)));
}
