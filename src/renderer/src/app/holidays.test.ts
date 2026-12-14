import { describe, expect, it } from "vitest";
import { calendar, emptyData } from "../../../shared/domain";
import { KOREAN_HOLIDAYS } from "./holidays";

describe("공휴일 패키지 연결", () => {
  it("패키지가 해마다 내보내는 목록(y2026 등)의 해를 공휴일 정보가 있는 해로 본다", () => {
    expect(KOREAN_HOLIDAYS.coveredYears).toContain(2026);
  });

  it("2026년 노동절(5/1)과 제헌절(7/17)이 쉬는 날이다", () => {
    const days = calendar(emptyData(), { hidden: [] }, "2026-12-09", KOREAN_HOLIDAYS).days;

    expect(days.filter((d) => d.date === "2026-05-01" || d.date === "2026-07-17")).toEqual([
      { date: "2026-05-01", dayOff: true, holiday: "노동절" },
      { date: "2026-07-17", dayOff: true, holiday: "제헌절" },
    ]);
  });
});
