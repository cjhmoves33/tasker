import { addDays, differenceInCalendarDays, format, getISODay, isValid, parseISO } from "date-fns";
import type { ISODate, LocalDateTime } from "./types";

/** Date → 'yyyy-MM-dd' (로컬 날짜) */
export const toISODate = (date: Date): ISODate => format(date, "yyyy-MM-dd");

/** Date → 'yyyy-MM-ddTHH:mm:ss' (로컬 시각) */
export const toLocalDateTime = (date: Date): LocalDateTime => format(date, "yyyy-MM-dd'T'HH:mm:ss");

/** Date → 'yyyyMMdd-HHmmss' (로컬 시각, 파일 이름에 붙이는 꼴) */
export const toCompactLocalDateTime = (date: Date): string => format(date, "yyyyMMdd-HHmmss");

/** Date → 'HH:mm' (로컬 시각) */
export const toTime = (date: Date): string => format(date, "HH:mm");

export const addISODays = (iso: ISODate, n: number): ISODate => toISODate(addDays(parseISO(iso), n));

/** from에서 to까지 며칠인지. to가 from보다 앞이면 음수다 */
export const daysBetween = (from: ISODate, to: ISODate): number =>
  differenceInCalendarDays(parseISO(to), parseISO(from));

/** 요일 번호: 1=월 … 7=일. 이름은 WEEKDAY_NAMES[n - 1]이고, 매주 반복의 요일도 이 번호다 */
export const weekdayOf = (iso: ISODate): number => getISODay(parseISO(iso));

export const dateOf = (at: LocalDateTime): ISODate => at.slice(0, 10);

export const yearOf = (iso: ISODate): number => Number(iso.slice(0, 4));

/** 'yyyy-MM-dd'의 연·월(1~12)·일 */
export const dateParts = (iso: ISODate) => ({
  year: yearOf(iso),
  month: Number(iso.slice(5, 7)),
  day: Number(iso.slice(8, 10)),
});

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** 달력에 있는 'yyyy-MM-dd'인지. 2026-02-30은 아니다. */
export function isISODate(v: unknown): v is ISODate {
  if (typeof v !== "string" || !ISO_DATE.test(v)) return false;
  const date = parseISO(v);
  return isValid(date) && toISODate(date) === v;
}

/** 'HH:mm'(00:00~23:59) 시각인지 */
export const isTime = (v: unknown): v is string => typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
