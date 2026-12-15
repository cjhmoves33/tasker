import { addDays, addMonths, differenceInCalendarDays, format, getISODay, isValid, parseISO } from "date-fns";
import type { ISODate, LocalDateTime } from "./types";

export const toISODate = (date: Date): ISODate => format(date, "yyyy-MM-dd");

export const toLocalDateTime = (date: Date): LocalDateTime => format(date, "yyyy-MM-dd'T'HH:mm:ss");

export const toCompactLocalDateTime = (date: Date): string => format(date, "yyyyMMdd-HHmmss");

export const toTime = (date: Date): string => format(date, "HH:mm");

export const addISODays = (iso: ISODate, n: number): ISODate => toISODate(addDays(parseISO(iso), n));

export const addISOMonths = (iso: ISODate, n: number): ISODate => toISODate(addMonths(parseISO(iso), n));

export const daysBetween = (from: ISODate, to: ISODate): number =>
  differenceInCalendarDays(parseISO(to), parseISO(from));

export const weekdayOf = (iso: ISODate): number => getISODay(parseISO(iso));

export const dateOf = (at: LocalDateTime): ISODate => at.slice(0, 10);

export const yearOf = (iso: ISODate): number => Number(iso.slice(0, 4));

export const dateParts = (iso: ISODate) => ({
  year: yearOf(iso),
  month: Number(iso.slice(5, 7)),
  day: Number(iso.slice(8, 10)),
});

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function isISODate(v: unknown): v is ISODate {
  if (typeof v !== "string" || !ISO_DATE.test(v)) return false;
  const date = parseISO(v);
  return isValid(date) && toISODate(date) === v;
}

export const isTime = (v: unknown): v is string => typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
