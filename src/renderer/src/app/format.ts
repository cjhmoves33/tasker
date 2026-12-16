import type { ISODateString } from "@astryxdesign/core/Calendar";
import { createISOTimeString } from "@astryxdesign/core/utils";
import {
  type Data,
  type DomainErrorCode,
  type Group,
  type ISODate,
  MAX_INTERVAL,
  type Outside,
  type ParsedQuickAdd,
  type Period,
  type Priority,
  type Progress,
  type QuickAddRecurrence,
  type Recurrence,
  type Remaining,
  SOON_DAYS,
  type Scope,
  WEEKDAY_NAMES,
  addISODays,
  dateParts,
  daysBetween,
  isISODate,
  isOneDay,
  weekdayOf,
} from "../../../shared/domain";
import { TODAY_GROUP_LABEL } from "../../../shared/labels";

export const UNCLASSIFIED_LABEL = "미분류";
export const areaName = (area: { name: string } | null) => area?.name ?? UNCLASSIFIED_LABEL;
export const INBOX_LABEL = "기본함";

export const tagsText = (tags: { name: string }[]) => tags.map((t) => `#${t.name}`).join(" ");

export const RECURRENCE_LABEL: Record<Recurrence["kind"], string> = {
  daily: "매일",
  weekly: "매주",
  monthly: "매월",
  yearly: "매년",
};
export const INTERVAL_UNIT: Record<Recurrence["kind"], string> = {
  daily: "일마다",
  weekly: "주마다",
  monthly: "개월마다",
  yearly: "년마다",
};

export function anchorText(rule: Extract<Recurrence, { kind: "monthly" | "yearly" }>): string {
  if (rule.kind === "monthly")
    return `매월 ${rule.monthDay}일${rule.monthDay > 28 ? " · 그 날짜가 없는 달은 말일" : ""}`;
  return `매년 ${rule.month}월 ${rule.monthDay}일${rule.month === 2 && rule.monthDay === 29 ? " · 평년에는 2월 28일" : ""}`;
}

function recurrenceDays(rule: Recurrence): string | null {
  switch (rule.kind) {
    case "daily":
      return null;
    case "weekly":
      return rule.weekdays.map((d) => WEEKDAY_NAMES[d - 1]).join("·");
    case "monthly":
      return `${rule.monthDay}일`;
    case "yearly":
      return `${rule.month}월 ${rule.monthDay}일`;
  }
}

export function recurrenceText(rule: Recurrence): string {
  const every = rule.interval === 1 ? RECURRENCE_LABEL[rule.kind] : `${rule.interval}${INTERVAL_UNIT[rule.kind]}`;
  const end = rule.until && `(${shortDate(rule.until)}까지)`;
  return [every, recurrenceDays(rule), end].filter(Boolean).join(" ");
}

function sentenceRecurrenceText(rule: QuickAddRecurrence): string {
  if (rule.kind === "weekly")
    return `${RECURRENCE_LABEL.weekly} ${rule.weekdays.map((d) => WEEKDAY_NAMES[d - 1]).join(", ")}`;
  if (rule.kind === "monthly") return `${RECURRENCE_LABEL.monthly} ${rule.monthDay}일`;
  return RECURRENCE_LABEL.daily;
}

export function quickAddPreviewText(parsed: ParsedQuickAdd): string {
  const period = hasDate(parsed) && periodWith(dayLabel, parsed);
  if (parsed.creates === "project") return [period, `이름: ${parsed.title}`].filter(Boolean).join(" · ");
  const when = [period, parsed.time].filter(Boolean).join(" ");
  return [when, parsed.recurrence && sentenceRecurrenceText(parsed.recurrence), `제목: ${parsed.title}`]
    .filter(Boolean)
    .join(" · ");
}

export const PRIORITY_LABEL: Record<Priority, string> = { high: "높음", medium: "보통", low: "낮음", none: "없음" };

const isDateString = (v: string): v is ISODateString => isISODate(v);
export const asDate = (iso: string | null | undefined) => (iso && isDateString(iso) ? iso : undefined);
export const asTime = (hhmm: string | null | undefined) =>
  hhmm ? (createISOTimeString(hhmm) ?? undefined) : undefined;

export function dayLabel(iso: ISODate): string {
  const { month, day } = dateParts(iso);
  return `${month}월 ${day}일 (${WEEKDAY_NAMES[weekdayOf(iso) - 1]})`;
}
export function monthDayText(iso: ISODate): string {
  const { month, day } = dateParts(iso);
  return `${month}월 ${day}일`;
}
export function shortDate(iso: ISODate): string {
  const { month, day } = dateParts(iso);
  return `${month}/${day}`;
}

export function relativeDay(iso: ISODate, today: ISODate): string {
  if (iso === today) return "오늘";
  if (iso === addISODays(today, 1)) return "내일";
  return dayLabel(iso);
}

export function scheduleText(date: ISODate, time: string | null, today: ISODate): string {
  const daysAway = daysBetween(today, date);
  const nearDay = new Map([
    [-1, "어제"],
    [0, "오늘"],
    [1, "내일"],
  ]).get(daysAway);
  return [nearDay, nearDay ? monthDayText(date) : dayLabel(date), time].filter(Boolean).join(", ");
}

export function taskPeriodText(task: Period & { time: string | null }, today: ISODate): string {
  return isOneDay(task) && task.start ? scheduleText(task.start, task.time, today) : periodLabel(task);
}

export const NO_PERIOD_LABEL = "기간 없음";
export const hasDate = ({ start, due }: Period) => start !== null || due !== null;

function periodWith(format: (iso: ISODate) => string, { start, due }: Period): string {
  if (start && due) return start === due ? format(due) : `${format(start)} ~ ${format(due)}`;
  if (start) return `${format(start)}부터`;
  return due ? `${format(due)} 마감` : NO_PERIOD_LABEL;
}

export const periodLabel = (period: Period) => periodWith(monthDayText, period);
export const periodText = (period: Period) => periodWith(shortDate, period);

export function outsideText({ before, after }: Outside): string | null {
  const parts = [before > 0 && `시작 ${before}일 앞섬`, after > 0 && `마감 ${after}일 넘김`].filter(Boolean);
  return parts.length ? parts.join(" · ") : null;
}

export const progressText = (p: Progress) => `${p.done}/${p.total}`;

export const NO_HOLIDAY_INFO_HINT =
  "마감이 있는 해의 공휴일 정보가 없어 주말과 직접 더한 쉬는 날만 뺐습니다. 실제 영업일은 더 적을 수 있습니다.";

export function businessDaysText(r: Remaining): string | null {
  if (r.days <= 0) return null;
  return r.noHolidayInfo ? `영업일 최대 ${r.businessDays}` : `영업일 ${r.businessDays}`;
}

export function remainingText(r: Remaining, { withReason = false }: { withReason?: boolean } = {}): string {
  const businessDays = businessDaysText(r);
  if (!businessDays) return r.label;
  return `${r.label} · ${businessDays}${withReason && r.noHolidayInfo ? " · 공휴일 정보 없음" : ""}`;
}

export function groupTitle(group: Group, today: ISODate): string {
  switch (group.kind) {
    case "slipped":
    case "ongoing":
      return TODAY_GROUP_LABEL[group.kind];
    case "date":
      return group.date === today ? `${dayLabel(group.date)} · 오늘` : dayLabel(group.date);
    case "done":
      return "완료";
    case "overdue":
      return "마감 초과";
    case "soon":
      return `D-${SOON_DAYS} 이내`;
    case "later":
      return `남은 기간 ${SOON_DAYS + 1}일 이상`;
    case "open":
      return "진행 중";
    case "completedOn":
      return `${dayLabel(group.date)} 완료`;
    case "deletedOn":
      return `${dayLabel(group.date)} 삭제`;
  }
}

export function scopeTitle(scope: Scope, data: Data): string {
  switch (scope.kind) {
    case "today":
      return "오늘";
    case "next7":
      return "다음 7일";
    case "deadlines":
      return "마감 임박";
    case "inbox":
      return INBOX_LABEL;
    case "unclassified":
      return UNCLASSIFIED_LABEL;
    case "completed":
      return "완료 목록";
    case "trash":
      return "휴지통";
    case "area":
      return nameOf(data.areas, scope.areaId);
    case "project":
      return nameOf(data.projects, scope.projectId);
    case "tag":
      return tagsText([{ name: nameOf(data.tags, scope.tagId) }]);
  }
}

function nameOf(items: { id: string; name: string }[], id: string): string {
  const found = items.find((item) => item.id === id);
  if (!found) throw new Error(`범위가 가리키는 리스트·업무·태그(${id})가 데이터에 없습니다`);
  return found.name;
}

export function errorMessage(code: DomainErrorCode): string {
  switch (code) {
    case "name-required":
      return "이름은 비워 둘 수 없습니다.";
    case "title-required":
      return "제목은 비워 둘 수 없습니다.";
    case "due-required":
      return "마감 임박에는 마감이 있는 업무만 보입니다. 마감을 고르거나 '금요일까지'처럼 써 주세요.";
    case "start-after-due":
      return "시작일이 마감보다 늦을 수 없습니다.";
    case "not-found":
      return "이미 삭제되어 찾을 수 없습니다.";
    case "not-allowed":
      return "완료 목록과 휴지통에서는 추가할 수 없습니다.";
    case "invalid-date":
      return "달력에 없는 날짜입니다.";
    case "project-completed":
      return "완료된 업무에는 할 일을 넣을 수 없습니다. 업무를 먼저 되돌려 주세요.";
    case "area-completed":
      return "완료된 리스트에는 업무를 넣을 수 없습니다. 리스트를 먼저 되돌려 주세요.";
    case "invalid-priority":
      return "우선순위는 높음·보통·낮음·없음 중 하나입니다.";
    case "tag-exists":
      return "같은 이름의 태그가 이미 있습니다.";
    case "invalid-recurrence":
      return `간격은 1~${MAX_INTERVAL}, 매주 반복은 요일을 하나 이상 고르세요.`;
    case "recurrence-needs-date":
      return "반복 할 일에는 시작일이 필요합니다. 시작일을 지우려면 반복을 먼저 꺼 주세요.";
    case "task-completed":
      return "완료 체크를 풀면 반복할 수 있습니다.";
    case "not-movable":
      return "완료한 것은 끌어 옮길 수 없습니다.";
  }
}

const HUES = ["blue", "green", "purple", "orange", "teal", "pink", "cyan", "yellow", "red"] as const;
type Hue = (typeof HUES)[number] | "gray";
export function hueOf(data: Data, areaId: string | null): Hue {
  const i = data.areas.findIndex((a) => a.id === areaId);
  return i < 0 ? "gray" : HUES[i % HUES.length];
}
