import type { ISODateString } from "@astryxdesign/core/Calendar";
import type { ISOTimeString } from "@astryxdesign/core/TimeInput";
import { format, parseISO } from "date-fns";
import { ko } from "date-fns/locale";
import {
  type Data,
  type DomainErrorCode,
  type Group,
  type ISODate,
  MAX_INTERVAL,
  type ParsedQuickAdd,
  type Period,
  type Priority,
  type Progress,
  type QuickAddRecurrence,
  type Recurrence,
  type Remaining,
  SOON_DAYS,
  type Scope,
  addISODays,
} from "../../../shared/domain";
import { TODAY_GROUP_LABEL } from "../../../shared/labels";

export const UNCLASSIFIED_LABEL = "미분류";
export const INBOX_LABEL = "기본함";

/** 붙은 태그 이름: #회의 #대기 중 */
export const tagsText = (tags: { name: string }[]) => tags.map((t) => `#${t.name}`).join(" ");

/** 반복 규칙의 종류 이름과 간격의 단위 */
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
/** 요일 이름. 1=월 … 7=일 순서다 */
export const WEEKDAY_LABEL = ["월", "화", "수", "목", "금", "토", "일"] as const;

/** 매월·매년 반복이 기억하는 날짜: 매월 31일 · 그 날짜가 없는 달은 말일 */
export function anchorText(rule: Extract<Recurrence, { kind: "monthly" | "yearly" }>): string {
  if (rule.kind === "monthly")
    return `매월 ${rule.monthDay}일${rule.monthDay > 28 ? " · 그 날짜가 없는 달은 말일" : ""}`;
  return `매년 ${rule.month}월 ${rule.monthDay}일${rule.month === 2 && rule.monthDay === 29 ? " · 평년에는 2월 28일" : ""}`;
}

/** 빠른 추가 문장에서 읽은 반복: 매일 · 매주 월, 수 · 매월 25일 */
function sentenceRecurrenceText(rule: QuickAddRecurrence): string {
  if (rule.kind === "weekly")
    return `${RECURRENCE_LABEL.weekly} ${rule.weekdays.map((d) => WEEKDAY_LABEL[d - 1]).join(", ")}`;
  if (rule.kind === "monthly") return `${RECURRENCE_LABEL.monthly} ${rule.monthDay}일`;
  return RECURRENCE_LABEL.daily;
}

/**
 * 빠른 추가 미리보기 줄(spec-v3 사용자 이야기 54): 알아들은 값과 제목을 한 줄로.
 * 할 일은 "12월 14일 (월) 15:00 · 매주 월 · 이름: 리뷰", 업무는 "마감 12월 18일 (금) · 이름: 기획서".
 * 날짜·시각은 줄과 상세 패널의 표기(dayLabel, HH:mm)를 따른다. 남는 글자는 상세 패널의 칸 이름("할 일 이름"·"업무 이름",
 * v2 UI 점검 B에서 "이름"으로 통일)과 같게 "이름:"으로 부른다(2026-12-11 v3 UI 점검 B)
 */
export function quickAddPreviewText(parsed: ParsedQuickAdd): string {
  const title = `이름: ${parsed.title}`;
  if (parsed.creates === "project")
    return [parsed.due && `마감 ${dayLabel(parsed.due)}`, title].filter(Boolean).join(" · ");
  const when = [parsed.scheduled && dayLabel(parsed.scheduled), parsed.time].filter(Boolean).join(" ");
  return [when, parsed.recurrence && sentenceRecurrenceText(parsed.recurrence), title].filter(Boolean).join(" · ");
}

/** 우선순위 이름 */
export const PRIORITY_LABEL: Record<Priority, string> = { high: "높음", medium: "보통", low: "낮음", none: "없음" };

/** 도메인의 날짜·시각 문자열을 Astryx 입력 컴포넌트의 타입으로 넘긴다. 형식은 도메인이 보장한다. */
export const asDate = (iso: string | null | undefined) => (iso ?? undefined) as ISODateString | undefined;
export const asTime = (hhmm: string | null | undefined) => (hhmm ?? undefined) as ISOTimeString | undefined;

/** 12월 10일 (목) */
export const dayLabel = (iso: ISODate) => format(parseISO(iso), "M월 d일 (EEE)", { locale: ko });
/** 12/10 */
export const shortDate = (iso: ISODate) => format(parseISO(iso), "M/d");

export function relativeDay(iso: ISODate, today: ISODate): string {
  if (iso === today) return "오늘";
  if (iso === addISODays(today, 1)) return "내일";
  return dayLabel(iso);
}

/**
 * 업무 기간: "3/1 ~ 3/10 마감", 시작일이 없으면 "3/10 마감". 업무 줄의 설명과 타임라인 막대의 툴팁이 쓴다.
 * datesOnly면 "마감" 없이 날짜만 쓴다: 타임라인에서 끄는 동안 막대에 쓰는 놓을 기간("12/24 ~ 1/3", 마름모는 "12/9")
 */
export function periodText({ start, due }: Period, { datesOnly = false }: { datesOnly?: boolean } = {}): string {
  const dates = start ? `${shortDate(start)} ~ ${shortDate(due)}` : shortDate(due);
  return datesOnly ? dates : `${dates} 마감`;
}

/** 3/10 */
export const progressText = (p: Progress) => `${p.done}/${p.total}`;

/** 영업일 앞에 "최대"를 붙인 이유. 줄·사이드바·캘린더 막대에서는 툴팁으로 보여 준다 */
export const NO_HOLIDAY_INFO_HINT =
  "마감이 있는 해의 공휴일 정보가 없어 주말과 직접 더한 쉬는 날만 뺐습니다. 실제 영업일은 더 적을 수 있습니다.";

/**
 * D-5 · 영업일 3 (마감이 지났거나 오늘이면 D 표기만).
 * 마감이 있는 해의 공휴일 목록이 없으면 공휴일을 빼지 못한 값이라 "영업일 최대 270"으로 쓴다.
 * "공휴일 정보 없음"은 업무 머리글에만 붙인다(withReason). 줄·사이드바·막대는 이유를 툴팁으로 알린다(spec-v2, 2026-12-10 사용자 결정)
 */
export function remainingText(r: Remaining, { withReason = false }: { withReason?: boolean } = {}): string {
  if (r.days <= 0) return r.label;
  if (!r.noHolidayInfo) return `${r.label} · 영업일 ${r.businessDays}`;
  return `${r.label} · 영업일 최대 ${r.businessDays}${withReason ? " · 공휴일 정보 없음" : ""}`;
}

export function groupTitle(group: Group, today: ISODate): string {
  switch (group.kind) {
    case "slipped":
    case "scheduled":
      return TODAY_GROUP_LABEL[group.kind];
    case "date":
      return group.date === today ? `${dayLabel(group.date!)} · 오늘` : dayLabel(group.date!);
    case "done":
      return "완료";
    case "overdue":
      return "마감 초과";
    case "soon":
      return `D-${SOON_DAYS} 이내`;
    case "later":
      // "D-4 이후"는 D-3·D-2로 읽힐 수 있어 남은 기간으로 쓴다
      return `남은 기간 ${SOON_DAYS + 1}일 이상`;
    case "open":
      return "진행 중";
    case "completedOn":
      return `${dayLabel(group.date!)} 완료`;
    case "deletedOn":
      return `${dayLabel(group.date!)} 삭제`;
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
      return data.areas.find((a) => a.id === scope.areaId)?.name ?? "리스트";
    case "project":
      return data.projects.find((p) => p.id === scope.projectId)?.name ?? "업무";
    case "tag":
      return tagsText([data.tags.find((t) => t.id === scope.tagId) ?? { name: "태그" }]);
  }
}

export function errorMessage(code: DomainErrorCode): string {
  switch (code) {
    case "name-required":
      // 이름 칸을 비우면 원래 이름으로 돌리고 "…원래대로 되돌렸습니다."를 덧붙여 알린다(DetailPanel useDraft)
      return "이름은 비워 둘 수 없습니다.";
    case "due-required":
      return "업무에는 마감이 필요합니다. 마감 날짜를 골라 주세요.";
    case "start-after-due":
      return "시작일이 마감보다 늦을 수 없습니다.";
    case "not-found":
      return "이미 삭제되어 찾을 수 없습니다.";
    case "not-allowed":
      // 입력창이 없는 범위(완료 목록, 휴지통)
      return "완료 목록과 휴지통에서는 추가할 수 없습니다.";
    case "invalid-date":
      return "달력에 없는 날짜입니다.";
    case "project-completed":
      return "완료된 업무에는 할 일을 넣을 수 없습니다. 업무를 먼저 되돌려 주세요.";
    case "invalid-priority":
      return "우선순위는 높음·보통·낮음·없음 중 하나입니다.";
    case "tag-exists":
      return "같은 이름의 태그가 이미 있습니다.";
    case "invalid-recurrence":
      return `간격은 1~${MAX_INTERVAL}, 매주 반복은 요일을 하나 이상 고르세요.`;
    case "recurrence-needs-date":
      return "반복 할 일에는 예정일이 필요합니다. 예정일을 지우려면 반복을 먼저 꺼 주세요.";
    case "task-completed":
      return "완료 체크를 풀면 반복할 수 있습니다.";
    case "not-movable":
      return "완료한 것은 끌어 옮길 수 없습니다.";
  }
}

/** 리스트별 색. 리스트 순서대로 돌려 쓴다. 미분류·기본함은 회색. */
const HUES = ["blue", "green", "purple", "orange", "teal", "pink", "cyan", "yellow", "red"] as const;
export type Hue = (typeof HUES)[number] | "gray";
export function hueOf(data: Data, areaId: string | null): Hue {
  const i = data.areas.findIndex((a) => a.id === areaId);
  return i < 0 ? "gray" : HUES[i % HUES.length];
}
