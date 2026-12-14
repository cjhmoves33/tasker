import { addDays, differenceInCalendarDays, getDaysInMonth, getISODay, parseISO, startOfISOWeek } from "date-fns";
import { isRecord } from "../isRecord";
import { addISODays, dateParts, isISODate, toISODate } from "./dates";
import { type ISODate, RECURRENCE_KINDS, type Recurrence, type RecurrenceInput } from "./types";

/** 반복 간격의 최댓값. 999년마다처럼 큰 값도 날짜 계산이 달력 범위를 벗어나지 않는다 */
export const MAX_INTERVAL = 999;

const isIntIn = (v: unknown, min: number, max: number): v is number =>
  typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;
const isInterval = (v: unknown) => isIntIn(v, 1, MAX_INTERVAL);
const isWeekdays = (v: unknown): v is number[] => Array.isArray(v) && v.length > 0 && v.every((d) => isIntIn(d, 1, 7));
const isMonthDay = (v: unknown) => isIntIn(v, 1, 31);

/** 값이 규칙에 맞지 않으면 null을 돌려준다. */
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
    const weekdays = input.weekdays ?? [getISODay(parseISO(scheduled))];
    if (!isWeekdays(weekdays)) return null;
    return { kind: "weekly", interval, until, weekdays: [...new Set(weekdays)].sort((a, b) => a - b) };
  }
  const { month, day } = dateParts(scheduled);
  if (input.kind === "monthly") {
    if (input.monthDay !== undefined && !isMonthDay(input.monthDay)) return null;
    const monthDay = input.monthDay ?? (current?.kind === "monthly" ? current.monthDay : day);
    return { kind: "monthly", interval, until, monthDay };
  }
  const anchor = current?.kind === "yearly" ? current : { month, monthDay: day };
  return { kind: "yearly", interval, until, month: anchor.month, monthDay: anchor.monthDay };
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
      return isIntIn(v.month, 1, 12) && isMonthDay(v.monthDay);
    default:
      return false;
  }
}

/**
 * 반복 날짜 중 after 다음에 오는 첫 날짜. 끝나는 날보다 늦으면 null이다.
 * 손으로 고친 파일에서 온 형식이 맞지 않는 규칙(요일 0 등)이라 다음 날짜가 없어도 null이다.
 */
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
      const k = Math.floor(differenceInCalendarDays(parseISO(after), parseISO(base)) / n);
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
