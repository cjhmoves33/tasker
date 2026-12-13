import { addDays, format, isValid, parseISO } from "date-fns";
import type { ISODate, LocalDateTime } from "./types";

/** Date → 'yyyy-MM-dd' (로컬 날짜) */
export const toISODate = (date: Date): ISODate => format(date, "yyyy-MM-dd");

/** Date → 'yyyy-MM-ddTHH:mm:ss' (로컬 시각) */
export const toLocalDateTime = (date: Date): LocalDateTime => format(date, "yyyy-MM-dd'T'HH:mm:ss");

/** 'yyyy-MM-dd'에 n일을 더한 'yyyy-MM-dd' */
export const addISODays = (iso: ISODate, n: number): ISODate => toISODate(addDays(parseISO(iso), n));

/** 'yyyy-MM-ddTHH:mm:ss' 시각의 날짜 부분 */
export const dateOf = (at: LocalDateTime): ISODate => at.slice(0, 10);

/** 'yyyy-MM-dd'의 연도 */
export const yearOf = (iso: ISODate): number => Number(iso.slice(0, 4));

/** 'yyyy-MM-dd'의 연·월(1~12)·일 */
export const dateParts = (iso: ISODate) => ({
  year: yearOf(iso),
  month: Number(iso.slice(5, 7)),
  day: Number(iso.slice(8, 10)),
});

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * 달력에 있는 'yyyy-MM-dd'인지. 2026-02-30은 아니다.
 * 명령의 날짜 검사(apply), 빠른 추가 문장의 M월 D일, 가져올 데이터의 확인(dataProblem)이 같은 규칙을 쓴다
 */
export function isISODate(v: unknown): v is ISODate {
  if (typeof v !== "string" || !ISO_DATE.test(v)) return false;
  const date = parseISO(v);
  return isValid(date) && toISODate(date) === v;
}

/** 'HH:mm'(00:00~23:59) 시각인지 */
export const isTime = (v: unknown): v is string => typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
