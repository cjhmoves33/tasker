import { describe, expect, it } from "vitest";
import { type Remaining, parseQuickAdd } from "../../../shared/domain";
import {
  anchorText,
  businessDaysText,
  dayLabel,
  periodLabel,
  periodText,
  progressText,
  quickAddPreviewText,
  recurrenceText,
  remainingText,
  scheduleText,
  shortDate,
  tagsText,
} from "./format";

const SUNDAY = "2026-12-13";

const remaining = (r: Partial<Remaining>): Remaining => ({
  days: 5,
  label: "D-5",
  businessDays: 3,
  state: "normal",
  noHolidayInfo: false,
  ...r,
});

function preview(text: string, scope: Parameters<typeof parseQuickAdd>[1]): string {
  const parsed = parseQuickAdd(text, scope, SUNDAY);
  if (!parsed) throw new Error(`입력창이 없는 범위다: ${scope.kind}`);
  return quickAddPreviewText(parsed);
}

describe("날짜 글자", () => {
  it("dayLabel은 월·일과 요일: 12월 10일 (목)", () => {
    expect(dayLabel("2026-12-10")).toBe("12월 10일 (목)");
    expect(dayLabel("2027-01-03")).toBe("1월 3일 (일)");
  });

  it("shortDate는 월/일: 12/10, 1/3", () => {
    expect(shortDate("2026-12-10")).toBe("12/10");
    expect(shortDate("2027-01-03")).toBe("1/3");
  });
});

describe("날짜 버튼 글자 (scheduleText)", () => {
  it.each([
    ["2026-12-13", "19:30", "오늘, 12월 13일, 19:30"],
    ["2026-12-14", null, "내일, 12월 14일"],
    ["2026-12-12", null, "어제, 12월 12일"],
    ["2026-12-20", "09:00", "12월 20일 (일), 09:00"],
    ["2026-12-11", null, "12월 11일 (금)"],
  ])("%s %s → %s", (scheduled, time, expected) => {
    expect(scheduleText(scheduled, time, SUNDAY)).toBe(expected);
  });
});

it('기간 버튼 글자는 "12월 1일 ~ 12월 18일", 시작일이 없으면 "12월 18일 마감"', () => {
  expect(periodLabel({ start: "2026-12-01", due: "2026-12-18" })).toBe("12월 1일 ~ 12월 18일");
  expect(periodLabel({ start: null, due: "2026-12-18" })).toBe("12월 18일 마감");
});

describe("반복 줄 글자 (recurrenceText)", () => {
  it("간격이 1이면 매일·매주·매월·매년, 아니면 n일마다·n주마다처럼 쓴다", () => {
    expect(recurrenceText({ kind: "daily", interval: 1, until: null })).toBe("매일");
    expect(recurrenceText({ kind: "daily", interval: 3, until: null })).toBe("3일마다");
    expect(recurrenceText({ kind: "weekly", interval: 1, until: null, weekdays: [1, 3] })).toBe("매주 월·수");
    expect(recurrenceText({ kind: "weekly", interval: 2, until: null, weekdays: [5] })).toBe("2주마다 금");
    expect(recurrenceText({ kind: "monthly", interval: 1, until: null, monthDay: 25 })).toBe("매월 25일");
    expect(recurrenceText({ kind: "yearly", interval: 1, until: null, month: 12, monthDay: 25 })).toBe(
      "매년 12월 25일",
    );
  });

  it("끝나는 날이 있으면 덧붙인다", () => {
    expect(recurrenceText({ kind: "daily", interval: 1, until: "2027-01-31" })).toBe("매일 (1/31까지)");
  });
});

describe("업무 기간 (periodText)", () => {
  it('"3/1 ~ 3/10 마감", 시작일이 없으면 "3/10 마감"', () => {
    expect(periodText({ start: "2027-03-01", due: "2027-03-10" })).toBe("3/1 ~ 3/10 마감");
    expect(periodText({ start: null, due: "2027-03-10" })).toBe("3/10 마감");
  });

  it('datesOnly면 "마감" 없이 날짜만: "12/24 ~ 1/3", 시작일이 없으면 "12/9"', () => {
    expect(periodText({ start: "2026-12-24", due: "2027-01-03" }, { datesOnly: true })).toBe("12/24 ~ 1/3");
    expect(periodText({ start: null, due: "2026-12-09" }, { datesOnly: true })).toBe("12/9");
  });
});

it('진행률은 "끝낸 수/전체 수": 3/10', () => {
  expect(progressText({ done: 3, total: 10 })).toBe("3/10");
});

it('붙은 태그 이름은 #을 붙여 한 칸씩 띄운다: "#회의 #대기 중"', () => {
  expect(tagsText([{ name: "회의" }, { name: "대기 중" }])).toBe("#회의 #대기 중");
  expect(tagsText([])).toBe("");
});

describe("남은 기간과 영업일", () => {
  it('"D-5 · 영업일 3"', () => {
    expect(businessDaysText(remaining({}))).toBe("영업일 3");
    expect(remainingText(remaining({}))).toBe("D-5 · 영업일 3");
  });

  it("마감이 지났거나 오늘이면 영업일이 없고 D 표기만 쓴다", () => {
    const dueToday = remaining({ days: 0, label: "D-Day", businessDays: 0, state: "soon" });
    const overdue = remaining({ days: -2, label: "D+2", businessDays: 0, state: "overdue" });

    expect(businessDaysText(dueToday)).toBeNull();
    expect(businessDaysText(overdue)).toBeNull();
    expect(remainingText(dueToday)).toBe("D-Day");
    expect(remainingText(overdue, { withReason: true })).toBe("D+2");
  });

  it('마감이 있는 해의 공휴일 목록이 없으면 공휴일을 빼지 못한 값이라 "영업일 최대 n"으로 쓰고, withReason이면 이유를 붙인다', () => {
    const noHolidayInfo = remaining({ days: 400, label: "D-400", businessDays: 270, noHolidayInfo: true });

    expect(businessDaysText(noHolidayInfo)).toBe("영업일 최대 270");
    expect(remainingText(noHolidayInfo)).toBe("D-400 · 영업일 최대 270");
    expect(remainingText(noHolidayInfo, { withReason: true })).toBe("D-400 · 영업일 최대 270 · 공휴일 정보 없음");
    expect(remainingText(remaining({}), { withReason: true })).toBe("D-5 · 영업일 3");
  });
});

describe("매월·매년 반복이 기억하는 날짜 (anchorText)", () => {
  it('매월은 "매월 25일", 29일 이후면 그 날짜가 없는 달은 말일이라고 덧붙인다', () => {
    expect(anchorText({ kind: "monthly", interval: 1, until: null, monthDay: 25 })).toBe("매월 25일");
    expect(anchorText({ kind: "monthly", interval: 1, until: null, monthDay: 28 })).toBe("매월 28일");
    expect(anchorText({ kind: "monthly", interval: 1, until: null, monthDay: 29 })).toBe(
      "매월 29일 · 그 날짜가 없는 달은 말일",
    );
    expect(anchorText({ kind: "monthly", interval: 1, until: null, monthDay: 31 })).toBe(
      "매월 31일 · 그 날짜가 없는 달은 말일",
    );
  });

  it('매년은 "매년 12월 25일", 2월 29일이면 평년에는 2월 28일이라고 덧붙인다', () => {
    expect(anchorText({ kind: "yearly", interval: 1, until: null, month: 12, monthDay: 25 })).toBe("매년 12월 25일");
    expect(anchorText({ kind: "yearly", interval: 1, until: null, month: 2, monthDay: 29 })).toBe(
      "매년 2월 29일 · 평년에는 2월 28일",
    );
  });
});

describe("빠른 추가 미리보기 줄 (quickAddPreviewText)", () => {
  it('할 일은 알아들은 날짜·시각, 반복, 이름을 " · "로 잇는다: "12월 14일 (월) 15:00 · 매주 월 · 이름: 리뷰"', () => {
    expect(preview("매주 월요일 오후 3시 리뷰", { kind: "today" })).toBe("12월 14일 (월) 15:00 · 매주 월 · 이름: 리뷰");
  });

  it('반복은 "매일", "매주 월, 수", "매월 25일"로 쓴다', () => {
    expect(preview("매일 메일 정리", { kind: "today" })).toBe("12월 13일 (일) · 매일 · 이름: 메일 정리");
    expect(preview("매주 월, 수 운동", { kind: "today" })).toBe("12월 14일 (월) · 매주 월, 수 · 이름: 운동");
    expect(preview("매월 25일 정산", { kind: "today" })).toBe("12월 25일 (금) · 매월 25일 · 이름: 정산");
  });

  it("알아들은 것이 없으면 이름만 쓴다", () => {
    expect(preview("회의록 정리", { kind: "today" })).toBe("이름: 회의록 정리");
  });

  it('업무는 "마감 12월 18일 (금) · 이름: 기획서"', () => {
    expect(preview("12월 18일 기획서", { kind: "deadlines" })).toBe("마감 12월 18일 (금) · 이름: 기획서");
    expect(preview("기획서", { kind: "deadlines" })).toBe("이름: 기획서");
  });
});
