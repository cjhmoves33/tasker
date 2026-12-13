import { addDays, differenceInCalendarDays, getDaysInMonth, getISODay, parseISO, startOfISOWeek } from "date-fns";
import { isRecord } from "../isRecord";
import { addISODays, dateParts, isISODate, toISODate } from "./dates";
import { type ISODate, RECURRENCE_KINDS, type Recurrence, type RecurrenceInput } from "./types";

/** 반복 간격의 최댓값. 999년마다처럼 큰 값도 날짜 계산이 달력 범위를 벗어나지 않는다 */
export const MAX_INTERVAL = 999;

const isIntIn = (v: unknown, min: number, max: number): v is number =>
  Number.isInteger(v) && (v as number) >= min && (v as number) <= max;
/** 간격: 1~MAX_INTERVAL 정수 */
const isInterval = (v: unknown) => isIntIn(v, 1, MAX_INTERVAL);
/** 매주의 요일: 1(월)~7(일) 정수가 하나 이상 */
const isWeekdays = (v: unknown): v is number[] => Array.isArray(v) && v.length > 0 && v.every((d) => isIntIn(d, 1, 7));
/** 매월·매년의 날짜: 1~31 정수 */
const isMonthDay = (v: unknown) => isIntIn(v, 1, 31);

/**
 * 반복 규칙을 정한다. 기준 날짜(매월의 날짜, 매년의 월·일)는 지금 예정일(scheduled)에서 정한다.
 * 이미 같은 종류의 규칙이 있으면(current) 간격·요일·끝나는 날만 고친 것으로 보고 기준 날짜를 그대로 둔다.
 * 그래서 1/31에 시작한 매월 반복은 2/28 할 일에서 고쳐도 31일을 기억한다.
 * 매월의 날짜를 넣었으면(input.monthDay) 그 날짜가 기준이다(빠른 추가 문장의 "매월 D일").
 * 값이 규칙에 맞지 않으면 null을 돌려준다.
 */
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

/**
 * 저장된 반복 규칙의 모양인지(types.ts Recurrence). makeRecurrence가 만드는 값의 규칙과 같다:
 * 간격은 1~MAX_INTERVAL 정수, 끝나는 날은 달력에 있는 날짜나 null, 매주의 요일은 1~7, 매월·매년의 날짜는 1~31, 매년의 월은 1~12.
 * 가져올 데이터의 확인(dataProblem)이 쓴다
 */
export function isRecurrence(v: unknown): v is Recurrence {
  if (!isRecord(v) || !isInterval(v.interval) || !("until" in v) || !(v.until === null || isISODate(v.until)))
    return false;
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
 * n일·n주·n개월·n년마다는 base(지금 예정일)가 든 날·주·달·해부터 n개씩 묶은 구간으로 센다.
 * 반복 날짜는 각 구간의 첫 날·주·달·해에만 있다.
 */
export function nextOccurrence(rule: Recurrence, base: ISODate, after: ISODate): ISODate | null {
  const next = firstAfter(rule, base, after);
  return rule.until !== null && next > rule.until ? null : next;
}

/**
 * 반복 할 일을 오늘 완료했을 때 생길 다음 예정일: "지금 예정일과 오늘 중 늦은 날" 다음의 첫 반복 날짜다.
 * 완료(task.toggle)와 캘린더의 앞으로의 반복 일정이 함께 써서, 미리 보인 날짜와 실제로 생기는 날짜가 같다.
 */
export function nextScheduled(rule: Recurrence, scheduled: ISODate, today: ISODate): ISODate | null {
  return nextOccurrence(rule, scheduled, scheduled > today ? scheduled : today);
}

function firstAfter(rule: Recurrence, base: ISODate, after: ISODate): ISODate {
  const n = rule.interval;
  /** after가 든 구간(k)과 그다음 구간 안에 답이 늘 있다. datesIn은 구간 하나의 반복 날짜를 이른 순으로 준다 */
  const search = (k: number, datesIn: (k: number) => ISODate[]) =>
    [...datesIn(k), ...datesIn(k + 1)].find((d) => d > after)!;
  switch (rule.kind) {
    case "daily": {
      const k = Math.floor(differenceInCalendarDays(parseISO(after), parseISO(base)) / n);
      return search(k, (k) => [addISODays(base, k * n)]);
    }
    case "weekly": {
      // 주는 월요일부터
      const week0 = startOfISOWeek(parseISO(base));
      const k = Math.floor(differenceInCalendarDays(startOfISOWeek(parseISO(after)), week0) / 7 / n);
      return search(k, (k) => rule.weekdays.map((weekday) => toISODate(addDays(week0, k * n * 7 + weekday - 1))));
    }
    case "monthly": {
      // 달은 0년 1월부터 센 번호로 다룬다
      const month0 = monthNumber(base);
      const k = Math.floor((monthNumber(after) - month0) / n);
      return search(k, (k) => {
        const month = month0 + k * n;
        return [dayOrLast(Math.floor(month / 12), (month % 12) + 1, rule.monthDay)];
      });
    }
    case "yearly": {
      // 2/29에 시작하면 평년에는 2/28이다(RFC 7529 SKIP=BACKWARD와 같다)
      const year0 = dateParts(base).year;
      const k = Math.floor((dateParts(after).year - year0) / n);
      return search(k, (k) => [dayOrLast(year0 + k * n, rule.month, rule.monthDay)]);
    }
  }
}

const monthNumber = (iso: ISODate) => dateParts(iso).year * 12 + dateParts(iso).month - 1;

/** year년 month월(1~12)의 day일. 그달에 그 날짜가 없으면 말일이다 */
function dayOrLast(year: number, month: number, day: number): ISODate {
  const last = getDaysInMonth(new Date(year, month - 1, 1));
  return toISODate(new Date(year, month - 1, Math.min(day, last)));
}
