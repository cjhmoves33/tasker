import { describe, expect, it } from "vitest";
import { calendar, emptyData } from "../../../shared/domain";
import { KOREAN_HOLIDAYS } from "./holidays";

// 공휴일 패키지 자체는 테스트하지 않는다. 연결한 목록이 도메인에서 쉬는 날로 잡히는지만 본다(docs/spec-v2.md "테스트 결정").
describe("공휴일 패키지 연결", () => {
  it("2026년 노동절(5/1)과 제헌절(7/17)이 쉬는 날이다", () => {
    const days = calendar(emptyData(), { hidden: [] }, "2026-12-09", KOREAN_HOLIDAYS).days;

    expect(days.filter((d) => d.date === "2026-05-01" || d.date === "2026-07-17")).toEqual([
      { date: "2026-05-01", dayOff: true, holiday: "노동절" },
      { date: "2026-07-17", dayOff: true, holiday: "제헌절" },
    ]);
  });
});
