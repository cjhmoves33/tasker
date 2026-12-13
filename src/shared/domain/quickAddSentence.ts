import { addDays, getISODay, parseISO, startOfISOWeek } from "date-fns";
import { addISODays, isISODate, toISODate, yearOf } from "./dates";
import { nextOccurrence } from "./recurrence";
import { type Scope, quickAddSpec } from "./scopes";
import type { ISODate, RecurrenceInput } from "./types";

/** 문장 속 위치. end는 그 글자를 포함하지 않는다 */
export type TextSpan = { start: number; end: number };

/**
 * 문장에서 읽은 반복 규칙. 반복 규칙을 정할 때 넣는 값(RecurrenceInput)이라 빠른 추가 명령에 그대로 넘긴다.
 * 매월은 문장에 쓴 날짜(monthDay)를 늘 준다. 첫 예정일이 그 날짜가 아닐 수 있어서다(그 날짜가 없는 달의 말일, 함께 쓴 날짜 말).
 * 반복 규칙은 예정일 대신 이 날짜를 기준 날짜로 삼는다(makeRecurrence).
 */
export type QuickAddRecurrence =
  | Extract<RecurrenceInput, { kind: "daily" }>
  | (Extract<RecurrenceInput, { kind: "weekly" }> & { weekdays: number[] })
  | (Extract<RecurrenceInput, { kind: "monthly" }> & { monthDay: number });

/**
 * 빠른 추가 문장을 해석한 결과(docs/spec-v3.md "도메인: 빠른 추가 문장 해석"). 범위가 무엇을 만드는지(creates)에 따라 모양이 다르다.
 * matched는 알아들은 말(붙은 조사 포함)의 위치이고, 문장 순서다. title은 문장에서 이 부분과 바로 뒤에 붙은 구두점을 빼고 공백을 정리한 것이다.
 */
export type ParsedQuickAdd =
  | {
      creates: "task";
      title: string;
      scheduled: ISODate | null;
      time: string | null;
      recurrence: QuickAddRecurrence | null;
      matched: TextSpan[];
    }
  | { creates: "project"; title: string; due: ISODate | null; matched: TextSpan[] };

/** 말이 끝나는 자리: 문장 끝, 공백, 구두점. 붙은 조사는 말에 넣는다 */
const END = "(?:에는|에|까지는|까지|부터|은|는|엔)?(?=$|\\s|[,.!?])";
/** 요일 글자. 1=월 … 7=일(types.ts의 반복 요일 번호와 같다) */
const WEEKDAY = "[월화수목금토일]";
const weekdayNumber = (char: string) => "월화수목금토일".indexOf(char) + 1;

type Reading =
  | { kind: "date"; date: ISODate }
  | { kind: "time"; time: string }
  | { kind: "recurrence"; recurrence: QuickAddRecurrence; first: ISODate };
type Rule = { re: RegExp; read: (m: RegExpExecArray, today: ISODate) => Reading | null };

const rule = (source: string, read: Rule["read"]): Rule => ({ re: new RegExp(source + END, "y"), read });
const pad = (n: number) => String(n).padStart(2, "0");

/** 오늘을 포함해 처음 오는 그 요일 */
function nextWeekday(today: ISODate, weekday: number): ISODate {
  return addISODays(today, (weekday - getISODay(parseISO(today)) + 7) % 7);
}

/** 연도 없이 쓴 M월 D일. 오늘보다 앞이면 내년이다. 달력에 없는 날짜면 읽지 않는다 */
function dateReading(today: ISODate, month: number, day: number): Reading | null {
  const inYear = (year: number) => `${year}-${pad(month)}-${pad(day)}`;
  const thisYear = inYear(yearOf(today));
  const date = thisYear < today ? inYear(yearOf(today) + 1) : thisYear;
  return isISODate(date) ? { kind: "date", date } : null;
}

/**
 * "H시"의 시(0~23). 오전·오후를 쓰면 1~12시만 받는다(오전 12시는 0시, 오후 12시는 낮 12시). 오전·오후를 쓴 HH:MM도 같다.
 * 오전·오후가 없으면 1~6시는 오후, 7~11시는 오전, 12시는 낮 12시이고, 0시와 13~23시는 24시간으로 읽는다.
 */
function hourOf(meridiem: string | undefined, hour: number): number | null {
  if (meridiem) return hour >= 1 && hour <= 12 ? (hour % 12) + (meridiem === "오후" ? 12 : 0) : null;
  if (hour > 23) return null;
  return hour >= 1 && hour <= 6 ? hour + 12 : hour;
}

/**
 * 반복의 첫 예정일: 오늘을 포함해 처음 오는 반복 날짜. 반복 규칙 엔진(nextOccurrence)으로 오늘 하루 전 다음 날짜를 구하므로,
 * 만든 뒤 완료할 때 이어지는 날짜와 규칙이 같다(그 날짜가 없는 달은 말일). 끝나는 날이 없어 늘 있다
 */
function firstOccurrence(recurrence: QuickAddRecurrence, today: ISODate): ISODate {
  return nextOccurrence(recurrence, today, addISODays(today, -1))!;
}

const RELATIVE_DAYS: Record<string, number> = { 오늘: 0, 내일: 1, 모레: 2, 내일모레: 2 };
const WEEK_OFFSET: Record<string, number> = { 이번: 0, 다음: 1, 다다음: 2 };

const RULES: Rule[] = [
  rule("매일", (_, today) => ({
    kind: "recurrence",
    recurrence: { kind: "daily", interval: 1, until: null },
    first: today,
  })),
  // 둘째 요일부터는 쉼표로 구분했거나("월, 수") 붙여 썼거나("월수금") "요일"이 붙었거나("월요일 수요일"),
  // 앞 요일도 홑글자일 때("월 수 금")만 읽는다. 앞에 "요일"이 붙었으면 공백만 띄운 홑글자("월요일 일 정리"의 일)는 제목에 남긴다
  rule(
    `매주\\s*(${WEEKDAY}(?:요일)?(?:\\s*,\\s*${WEEKDAY}(?:요일)?|${WEEKDAY}(?:요일)?|\\s+${WEEKDAY}요일|(?<!요일)\\s+${WEEKDAY})*)`,
    (m, today) => {
      // oxlint-disable-next-line typescript/no-misused-spread -- 요일 글자(월~일)만 남은 문자열이라 글자 단위로 나눠도 된다
      const weekdays = [...new Set([...m[1].replaceAll("요일", "").replace(/[\s,]/g, "")].map(weekdayNumber))].sort(
        (a, b) => a - b,
      );
      const recurrence: QuickAddRecurrence = { kind: "weekly", interval: 1, until: null, weekdays };
      return { kind: "recurrence", recurrence, first: firstOccurrence(recurrence, today) };
    },
  ),
  rule("매(?:월|달)\\s*(\\d{1,2})\\s*일", (m, today) => {
    const monthDay = Number(m[1]);
    if (monthDay < 1 || monthDay > 31) return null;
    const recurrence: QuickAddRecurrence = { kind: "monthly", interval: 1, until: null, monthDay };
    return { kind: "recurrence", recurrence, first: firstOccurrence(recurrence, today) };
  }),
  rule("(오늘|내일모레|내일|모레)", (m, today) => ({ kind: "date", date: addISODays(today, RELATIVE_DAYS[m[1]]) })),
  rule("(\\d{1,3})\\s*일\\s*(?:뒤|후)", (m, today) => ({ kind: "date", date: addISODays(today, Number(m[1])) })),
  rule(`(?:(이번|다음|다다음)\\s*주\\s*)?(${WEEKDAY})요일`, (m, today) => {
    const weekday = weekdayNumber(m[2]);
    if (m[1] === undefined) return { kind: "date", date: nextWeekday(today, weekday) };
    // 달력 주는 월요일에 시작한다
    const monday = startOfISOWeek(parseISO(today));
    return { kind: "date", date: toISODate(addDays(monday, WEEK_OFFSET[m[1]] * 7 + weekday - 1)) };
  }),
  rule("(\\d{1,2})(?:/(\\d{1,2})|\\s*월\\s*(\\d{1,2})\\s*일)", (m, today) =>
    dateReading(today, Number(m[1]), Number(m[2] ?? m[3])),
  ),
  rule("(?:(오전|오후)\\s*)?(\\d{1,2})\\s*시(?:\\s*(반)|\\s*(\\d{1,2})\\s*분)?", (m) => {
    const hour = hourOf(m[1], Number(m[2]));
    const minute = m[3] ? 30 : Number(m[4] ?? 0);
    return hour === null || minute > 59 ? null : { kind: "time", time: `${pad(hour)}:${pad(minute)}` };
  }),
  // HH:MM은 24시간이다. 앞에 오전·오후를 쓰면 H시처럼 1~12시만 받는다(오후 3:30은 15:30, 오전 12:10은 00:10, 오후 13:00은 읽지 않음)
  rule("(?:(오전|오후)\\s*)?([01]?\\d|2[0-3]):([0-5]\\d)", (m) => {
    const hour = m[1] ? hourOf(m[1], Number(m[2])) : Number(m[2]);
    return hour === null ? null : { kind: "time", time: `${pad(hour)}:${m[3]}` };
  }),
];

/**
 * start에서 시작하는 말. 규칙을 차례로 맞춰 보고 꼴이 맞는 첫 규칙으로 읽는다(지금 규칙들은 한 자리에서 둘 이상 맞지 않는다).
 * 꼴은 맞는데 달력에 없는 말(2/30, 오후 13시)은 reading이 null이고, 통째로 제목에 남는다.
 */
function readAt(text: string, start: number, today: ISODate): (TextSpan & { reading: Reading | null }) | null {
  for (const { re, read } of RULES) {
    re.lastIndex = start;
    const m = re.exec(text);
    if (m) return { start, end: start + m[0].length, reading: read(m, today) };
  }
  return null;
}

/** 범위가 만드는 것마다 읽는 말. 업무에는 시각과 반복이 없으므로 날짜 말만 마감으로 읽는다 */
const READS: Record<"task" | "project", Reading["kind"][]> = {
  task: ["date", "time", "recurrence"],
  project: ["date"],
};

/**
 * 빠른 추가 문장에서 날짜·시각·반복(할 일) 또는 마감(업무)을 알아듣는다. I/O 없는 순수 함수다.
 * 범위가 입력창을 두지 않으면(완료·휴지통) null이다.
 */
export function parseQuickAdd(text: string, scope: Scope, today: ISODate): ParsedQuickAdd | null {
  const spec = quickAddSpec(scope);
  if (!spec) return null;
  const readings: Reading[] = [];
  const matched: TextSpan[] = [];
  for (let i = 0; i < text.length; i++) {
    if (i > 0 && !/\s/.test(text[i - 1])) continue;
    const hit = readAt(text, i, today);
    if (!hit) continue;
    i = hit.end - 1;
    // 달력에 없는 말, 이 범위가 읽지 않는 말, 같은 종류의 두 번째 말은 통째로 제목에 남긴다.
    // 그 속의 말(예: 반복 속의 요일)도 다시 읽지 않는다
    const { reading } = hit;
    if (!reading || !READS[spec.creates].includes(reading.kind) || readings.some((r) => r.kind === reading.kind))
      continue;
    readings.push(reading);
    matched.push({ start: hit.start, end: hit.end });
  }
  // 말 바로 뒤에 붙은 구두점(경계가 허용한 쉼표·마침표·느낌표·물음표)은 말과 함께 뺀다("회의 내일." → "회의").
  // 알아들은 위치(matched)에는 넣지 않는다
  const title = matched
    .reduceRight((rest, span) => rest.slice(0, span.start) + rest.slice(span.end).replace(/^[,.!?]+/, ""), text)
    .replace(/\s+/g, " ")
    // 말을 빼고 앞뒤에 남은 쉼표도 그 공백과 함께 지운다("내일, 회의록 정리" → "회의록 정리"). 가운데 쉼표는 그대로다
    .replace(/^[\s,]+|[\s,]+$/g, "");
  // 읽은 말이 없거나 말을 빼니 제목이 비면 날짜로 읽지 않는다. 쓴 글자 전체가 제목이다(v2와 같다)
  if (matched.length === 0 || title === "") {
    return spec.creates === "project"
      ? { creates: "project", title: text, due: null, matched: [] }
      : { creates: "task", title: text, scheduled: null, time: null, recurrence: null, matched: [] };
  }
  const pick = <K extends Reading["kind"]>(kind: K) =>
    readings.find((r): r is Extract<Reading, { kind: K }> => r.kind === kind);
  const date = pick("date")?.date ?? null;
  if (spec.creates === "project") return { creates: "project", title, due: date, matched };
  const time = pick("time")?.time ?? null;
  const recurrence = pick("recurrence");
  // 시각만 있으면 범위의 기본 날짜다. 오늘·다음 7일 범위는 오늘이고, 기본 날짜가 없는 범위도 오늘이다
  const scheduled = date ?? recurrence?.first ?? (time ? today : null);
  return { creates: "task", title, scheduled, time, recurrence: recurrence?.recurrence ?? null, matched };
}
