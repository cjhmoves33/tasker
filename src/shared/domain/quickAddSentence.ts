import { addDays, getISODay, parseISO, startOfISOWeek } from "date-fns";
import type { Command } from "./apply";
import { addISODays, isISODate, toISODate, yearOf } from "./dates";
import { nextOccurrence } from "./recurrence";
import { type Scope, quickAddSpec } from "./scopes";
import type { ISODate, RecurrenceInput } from "./types";

/** 문장 속 위치. end는 그 글자를 포함하지 않는다 */
type TextSpan = { start: number; end: number };

/** 문장에서 읽은 반복 규칙. 반복 규칙을 정할 때 넣는 값(RecurrenceInput)이라 빠른 추가 명령에 그대로 넘긴다. */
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

const PARTICLE = "(?:에는|에|까지는|까지|부터|은|는|엔)?";
const BOUNDARY = "(?=$|\\s|[,.!?])";
const END = PARTICLE + BOUNDARY;
const WEEKDAY_CHARS = "월화수목금토일";
const WEEKDAY = `[${WEEKDAY_CHARS}]`;
const weekdayNumber = (char: string) => WEEKDAY_CHARS.indexOf(char) + 1;

const WEEKDAY_WORD = `${WEEKDAY}(?:요일)?`;
const AFTER_COMMA = `\\s*,\\s*${WEEKDAY_WORD}`;
const GLUED = WEEKDAY_WORD;
const SPACED_FULL = `\\s+${WEEKDAY}요일`;
const BARE_AFTER_BARE = `(?<!요일)\\s+${WEEKDAY}`;
const NEXT_WEEKDAY = [AFTER_COMMA, GLUED, SPACED_FULL, BARE_AFTER_BARE].join("|");

type Reading =
  | { kind: "date"; date: ISODate }
  | { kind: "time"; time: string }
  | { kind: "recurrence"; recurrence: QuickAddRecurrence; first: ISODate };
type Rule = { re: RegExp; read: (m: RegExpExecArray, today: ISODate) => Reading | null };

const rule = (source: string, read: Rule["read"]): Rule => ({ re: new RegExp(source + END, "y"), read });
const pad = (n: number) => String(n).padStart(2, "0");

function weekdayOnOrAfter(today: ISODate, weekday: number): ISODate {
  return addISODays(today, (weekday - getISODay(parseISO(today)) + 7) % 7);
}

function dateReading(today: ISODate, month: number, day: number): Reading | null {
  const inYear = (year: number) => `${year}-${pad(month)}-${pad(day)}`;
  const thisYear = inYear(yearOf(today));
  const date = thisYear < today ? inYear(yearOf(today) + 1) : thisYear;
  return isISODate(date) ? { kind: "date", date } : null;
}

function hourOf(meridiem: string | undefined, hour: number): number | null {
  if (meridiem) return hour >= 1 && hour <= 12 ? (hour % 12) + (meridiem === "오후" ? 12 : 0) : null;
  if (hour > 23) return null;
  return hour >= 1 && hour <= 6 ? hour + 12 : hour;
}

function recurrenceReading(recurrence: QuickAddRecurrence, today: ISODate): Reading | null {
  const first = nextOccurrence(recurrence, today, addISODays(today, -1));
  return first === null ? null : { kind: "recurrence", recurrence, first };
}

const RELATIVE_DAYS: Record<string, number> = { 오늘: 0, 내일: 1, 모레: 2, 내일모레: 2 };
const WEEK_OFFSET: Record<string, number> = { 이번: 0, 다음: 1, 다다음: 2 };

const RULES: Rule[] = [
  rule("매일", (_, today) => ({
    kind: "recurrence",
    recurrence: { kind: "daily", interval: 1, until: null },
    first: today,
  })),
  rule(`매주\\s*(${WEEKDAY_WORD}(?:${NEXT_WEEKDAY})*)`, (m, today) => {
    const days = [...m[1].replaceAll("요일", "").matchAll(new RegExp(WEEKDAY, "g"))].map(([c]) => weekdayNumber(c));
    const weekdays = [...new Set(days)].sort((a, b) => a - b);
    return recurrenceReading({ kind: "weekly", interval: 1, until: null, weekdays }, today);
  }),
  rule("매(?:월|달)\\s*(\\d{1,2})\\s*일", (m, today) => {
    const monthDay = Number(m[1]);
    if (monthDay < 1 || monthDay > 31) return null;
    return recurrenceReading({ kind: "monthly", interval: 1, until: null, monthDay }, today);
  }),
  rule("(오늘|내일모레|내일|모레)", (m, today) => ({ kind: "date", date: addISODays(today, RELATIVE_DAYS[m[1]]) })),
  rule("(\\d{1,3})\\s*일\\s*(?:뒤|후)", (m, today) => ({ kind: "date", date: addISODays(today, Number(m[1])) })),
  rule(`(?:(이번|다음|다다음)\\s*주\\s*)?(${WEEKDAY})요일`, (m, today) => {
    const weekday = weekdayNumber(m[2]);
    if (m[1] === undefined) return { kind: "date", date: weekdayOnOrAfter(today, weekday) };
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
  rule("(?:(오전|오후)\\s*)?([01]?\\d|2[0-3]):([0-5]\\d)", (m) => {
    const hour = m[1] ? hourOf(m[1], Number(m[2])) : Number(m[2]);
    return hour === null ? null : { kind: "time", time: `${pad(hour)}:${m[3]}` };
  }),
];

function readAt(text: string, start: number, today: ISODate): (TextSpan & { reading: Reading | null }) | null {
  for (const { re, read } of RULES) {
    re.lastIndex = start;
    const m = re.exec(text);
    if (m) return { start, end: start + m[0].length, reading: read(m, today) };
  }
  return null;
}

const READS: Record<"task" | "project", Reading["kind"][]> = {
  task: ["date", "time", "recurrence"],
  project: ["date"],
};

/**
 * 빠른 추가 문장에서 날짜·시각·반복(할 일) 또는 마감(업무)을 알아듣는다.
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
    const { reading } = hit;
    if (!reading || !READS[spec.creates].includes(reading.kind) || readings.some((r) => r.kind === reading.kind))
      continue;
    readings.push(reading);
    matched.push({ start: hit.start, end: hit.end });
  }
  const title = matched
    .reduceRight((rest, span) => rest.slice(0, span.start) + rest.slice(span.end).replace(/^[,.!?]+/, ""), text)
    .replace(/\s+/g, " ")
    .replace(/^[\s,]+|[\s,]+$/g, "");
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
  const scheduled = date ?? recurrence?.first ?? (time ? today : null);
  return { creates: "task", title, scheduled, time, recurrence: recurrence?.recurrence ?? null, matched };
}

/**
 * 빠른 추가 명령을 만든다. 해석 결과(parsed)가 없으면 쓴 글자 그대로 보낸다.
 * 업무의 마감은 문장에서 알아들은 것이 마감 칸에서 고른 것(pickedDue)보다 앞선다.
 */
export function quickAddCommand(
  scope: Scope,
  text: string,
  parsed: ParsedQuickAdd | null,
  pickedDue: ISODate | undefined,
): Command {
  if (!parsed) return { type: "quickAdd", scope, title: text, due: pickedDue };
  if (parsed.creates === "project")
    return { type: "quickAdd", scope, title: parsed.title, due: parsed.due ?? pickedDue };
  const { title, scheduled, time, recurrence } = parsed;
  return { type: "quickAdd", scope, title, scheduled, time, recurrence };
}
