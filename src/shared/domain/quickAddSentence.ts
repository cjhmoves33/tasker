import { addDays, parseISO, startOfISOWeek } from "date-fns";
import { type Command, isSameTagName } from "./apply";
import { addISODays, dateParts, isISODate, toISODate, weekdayOf, yearOf } from "./dates";
import { NO_PERIOD, oneDay } from "./period";
import { nextOccurrence } from "./recurrence";
import { type Scope, quickAddSpec } from "./scopes";
import { type ISODate, type IsoWeekday, type Period, type RecurrenceInput, type Tag, WEEKDAY_NAMES } from "./types";

type TextSpan = { start: number; end: number };

export type QuickAddRecurrence =
  | Extract<RecurrenceInput, { kind: "daily" }>
  | (Extract<RecurrenceInput, { kind: "weekly" }> & { weekdays: IsoWeekday[] })
  | (Extract<RecurrenceInput, { kind: "monthly" }> & { monthDay: number });

export type ParsedQuickAdd = Period & { title: string; matched: TextSpan[] } & (
    | { creates: "task"; time: string | null; recurrence: QuickAddRecurrence | null; tags: Tag[] }
    | { creates: "project" }
  );

const PARTICLE = "(?<particle>에는|에|까지는|까지|부터|은|는|엔)?";
const BOUNDARY = "(?=$|\\s|[,.!?~])";
const END = PARTICLE + BOUNDARY;
const WEEKDAY = `[${WEEKDAY_NAMES.join("")}]`;
const weekdayNumber = (char: string) => WEEKDAY_NAMES.indexOf(char) + 1;

const WEEKDAY_WORD = `${WEEKDAY}(?:요일)?`;
const AFTER_COMMA = `\\s*,\\s*${WEEKDAY_WORD}`;
const GLUED = WEEKDAY_WORD;
const SPACED_FULL = `\\s+${WEEKDAY}요일`;
const BARE_AFTER_BARE = `(?<!요일)\\s+${WEEKDAY}`;
const NEXT_WEEKDAY = [AFTER_COMMA, GLUED, SPACED_FULL, BARE_AFTER_BARE].join("|");

type DateReading = { kind: "date"; date: ISODate; from?: "weekday" | "month-day" };
type Reading =
  DateReading | { kind: "time"; time: string } | { kind: "recurrence"; recurrence: QuickAddRecurrence; first: ISODate };
type Rule = { re: RegExp; read: (m: RegExpExecArray, today: ISODate) => Reading | null };

const rule = (source: string, read: Rule["read"]): Rule => ({ re: new RegExp(source + END, "y"), read });
const pad = (n: number) => String(n).padStart(2, "0");

function weekdayOnOrAfter(today: ISODate, weekday: number): ISODate {
  return addISODays(today, (weekday - weekdayOf(today) + 7) % 7);
}

function dateReading(today: ISODate, month: number, day: number): Reading | null {
  const inYear = (year: number) => `${year}-${pad(month)}-${pad(day)}`;
  const thisYear = inYear(yearOf(today));
  const date = thisYear < today ? inYear(yearOf(today) + 1) : thisYear;
  return isISODate(date) ? { kind: "date", date, from: "month-day" } : null;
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
    if (m[1] === undefined) return { kind: "date", date: weekdayOnOrAfter(today, weekday), from: "weekday" };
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

type Role = "start" | "due" | "day";
type Hit<R extends Reading = Reading> = TextSpan & { reading: R; role: Role };

const roleOf = (particle: string | undefined): Role =>
  particle === "부터" ? "start" : particle?.startsWith("까지") ? "due" : "day";

function readAt(
  text: string,
  start: number,
  today: ISODate,
): (TextSpan & { reading: Reading | null; role: Role }) | null {
  for (const { re, read } of RULES) {
    re.lastIndex = start;
    const m = re.exec(text);
    if (m) return { start, end: start + m[0].length, reading: read(m, today), role: roleOf(m.groups?.particle) };
  }
  return null;
}

type TagHit = TextSpan & { tag: Tag };

const MARK_INSIDE_WORD = "[.!?~]+[^\\s,.!?~]";
const NAME_END = new RegExp(`(?!${MARK_INSIDE_WORD})${BOUNDARY}`, "y");

function tagAt(text: string, start: number, tags: Tag[]): TagHit | null {
  if (text[start] !== "#") return null;
  const hits = tags.flatMap((tag): TagHit[] => {
    const end = start + 1 + tag.name.length;
    NAME_END.lastIndex = end;
    return isSameTagName(text.slice(start + 1, end), tag.name) && NAME_END.test(text) ? [{ start, end, tag }] : [];
  });
  return hits.sort((a, b) => b.end - a.end)[0] ?? null;
}

const isDateHit = (hit: Hit): hit is Hit<DateReading> => hit.reading.kind === "date";

function periodBetween(start: DateReading, due: DateReading): Period | null {
  if (start.date <= due.date) return { start: start.date, due: due.date };
  if (due.from === "weekday") return { start: start.date, due: weekdayOnOrAfter(start.date, weekdayOf(due.date)) };
  if (start.from !== "month-day") return null;
  const { month, day } = dateParts(start.date);
  const inYear = (year: number) => `${year}-${pad(month)}-${pad(day)}`;
  const date = [yearOf(due.date), yearOf(due.date) - 1].map(inYear).find((d) => isISODate(d) && d <= due.date);
  return date ? { start: date, due: due.date } : null;
}

const TILDE = /\s*~\s*/y;

function rangeAfter(text: string, first: Hit<DateReading>, today: ISODate): (TextSpan & { period: Period }) | null {
  TILDE.lastIndex = first.end;
  const tilde = TILDE.exec(text);
  const hit = tilde && first.role === "day" ? readAt(text, TILDE.lastIndex, today) : null;
  if (hit?.reading?.kind !== "date" || hit.role === "start" || text[hit.end] === "~") return null;
  const period = periodBetween(first.reading, hit.reading);
  return period && { start: first.start, end: hit.end, period };
}

type Found = {
  dates: Hit<DateReading>[];
  range: (TextSpan & { period: Period }) | null;
  others: Hit[];
  tags: TagHit[];
};

function readSentence(text: string, today: ISODate, kinds: Reading["kind"][], tags: Tag[]): Found {
  const found: Found = { dates: [], range: null, others: [], tags: [] };
  for (let i = 0; i < text.length; i++) {
    if (i > 0 && !/\s/.test(text[i - 1])) continue;
    const tagHit = tagAt(text, i, tags);
    if (tagHit) {
      found.tags.push(tagHit);
      i = tagHit.end - 1;
      continue;
    }
    const hit = readAt(text, i, today);
    if (!hit) continue;
    i = hit.end - 1;
    const { reading, role } = hit;
    if (!reading || !kinds.includes(reading.kind)) continue;
    const read: Hit = { ...hit, reading, role };
    if (isDateHit(read)) {
      const range = found.dates.length === 0 && !found.range ? rangeAfter(text, read, today) : null;
      if (range) {
        found.range = range;
        i = range.end - 1;
      } else if (text[hit.end] !== "~" && !found.range) found.dates.push(read);
    } else if (text[hit.end] !== "~" && !found.others.some((o) => o.reading.kind === reading.kind))
      found.others.push(read);
  }
  return found;
}

type Dated = { period: Period | null; spans: TextSpan[]; isRange: boolean };

function datedFrom({ dates, range }: Found): Dated {
  if (range) return { period: range.period, spans: [range], isRange: true };
  const [first] = dates;
  if (!first) return { period: null, spans: [], isRange: false };
  const other = dates.find((d) => d.role !== "day" && d.role !== first.role);
  if (first.role !== "day" && other) {
    const [start, due] = first.role === "start" ? [first, other] : [other, first];
    const period = periodBetween(start.reading, due.reading);
    if (period) return { period, spans: [first, other], isRange: true };
  }
  const { date } = first.reading;
  const period =
    first.role === "start"
      ? { start: date, due: null }
      : first.role === "due"
        ? { start: null, due: date }
        : oneDay(date);
  return { period, spans: [first], isRange: false };
}

function titleWithout(text: string, spans: TextSpan[]): string {
  return spans
    .reduceRight((rest, span) => rest.slice(0, span.start) + rest.slice(span.end).replace(/^[,.!?]+/, ""), text)
    .replace(/\s+/g, " ")
    .replace(/^[\s,]+|[\s,]+$/g, "");
}

export function parseQuickAdd(text: string, scope: Scope, today: ISODate, tags: Tag[]): ParsedQuickAdd | null {
  const spec = quickAddSpec(scope);
  if (!spec) return null;
  const inOrder = (spans: TextSpan[]) =>
    spans.map(({ start, end }) => ({ start, end })).sort((a, b) => a.start - b.start);

  if (spec.creates === "project") {
    const { period, spans } = datedFrom(readSentence(text, today, ["date"], tags));
    const matched = inOrder(spans);
    const title = titleWithout(text, matched);
    if (period === null || title === "") return { creates: "project", title: text, ...NO_PERIOD, matched: [] };
    const isOneDate = period.start === period.due;
    return { creates: "project", title, start: isOneDate ? null : period.start, due: period.due, matched };
  }

  const found = readSentence(text, today, ["date", "time", "recurrence"], tags);
  const dated = datedFrom(found);
  const others = dated.isRange ? [] : found.others;
  const time = others.map((o) => o.reading).find((x) => x.kind === "time")?.time ?? null;
  const repeat = others.map((o) => o.reading).find((x) => x.kind === "recurrence") ?? null;
  const matched = inOrder([...dated.spans, ...others, ...found.tags]);
  const title = titleWithout(text, matched);
  if (matched.length === 0 || title === "")
    return { creates: "task", title: text, ...NO_PERIOD, time: null, recurrence: null, tags: [], matched: [] };
  const date = dated.period?.start ?? dated.period?.due ?? repeat?.first ?? today;
  const period = others.length > 0 ? oneDay(date) : (dated.period ?? NO_PERIOD);
  const written = [...new Set(found.tags.map((hit) => hit.tag))];
  return { creates: "task", title, ...period, time, recurrence: repeat?.recurrence ?? null, tags: written, matched };
}

export function quickAddCommand(
  scope: Scope,
  text: string,
  parsed: ParsedQuickAdd | null,
  pickedDue: ISODate | undefined,
): Command {
  if (!parsed) return { type: "quickAdd", scope, title: text, due: pickedDue };
  const { title, start, due } = parsed;
  if (parsed.creates === "project") return { type: "quickAdd", scope, title, start, due: due ?? pickedDue };
  const { time, recurrence, tags } = parsed;
  return { type: "quickAdd", scope, title, start, due, time, recurrence, tagIds: tags.map((tag) => tag.id) };
}
