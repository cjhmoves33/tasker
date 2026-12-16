import { describe, expect, it } from "vitest";
import { OPEN_SPAN, barOf, cells, daysMoved, draggedPeriod, offscreenSide, timelineScale } from "./timelineScale";

const scale = timelineScale({ first: "2026-12-01", last: "2026-12-31" });

describe("시간축의 칸 (timelineScale)", () => {
  it("첫날이 0번 칸이고, 보이는 기간 밖의 날짜는 음수이거나 dayCount 이상이다", () => {
    expect(scale.dayCount).toBe(31);
    expect(scale.indexOf("2026-12-01")).toBe(0);
    expect(scale.indexOf("2026-12-31")).toBe(30);
    expect(scale.indexOf("2026-11-30")).toBe(-1);
    expect(scale.indexOf("2027-01-01")).toBe(31);
    expect(scale.dateAt(9)).toBe("2026-12-10");
  });

  it("칸 n개의 길이는 하루 폭의 n배다. 칸 번호(칸 가운데 0.5도)를 넣으면 가로 위치, 칸 수를 넣으면 폭이다", () => {
    expect(cells(2.5)).toBe("calc(var(--tk-tl-day) * 2.5)");
  });
});

describe("막대의 모양과 차지하는 칸 (barOf)", () => {
  const barAt = (start: string | null, due: string | null) => barOf(scale, { start, due });

  it("두 날짜가 있으면 시작 칸부터 마감 칸까지다", () => {
    expect(barAt("2026-12-03", "2026-12-05")).toEqual({ shape: "bar", index: 2, span: 3 });
  });

  it("마감만 있으면 마감 칸 하나의 마름모, 시작일만 있으면 시작 칸부터 흐려지는 막대다", () => {
    expect(barAt(null, "2026-12-05")).toEqual({ shape: "mark", index: 4, span: 1 });
    expect(barAt("2026-12-05", null)).toEqual({ shape: "open", index: 4, span: OPEN_SPAN });
  });

  it("날짜가 없으면 막대도 없다", () => {
    expect(barAt(null, null)).toBeNull();
  });

  it("끄는 동안 시작일이 마감보다 늦어지면 마감 칸부터 시작일 칸까지다", () => {
    expect(barAt("2026-12-08", "2026-12-05")).toEqual({ shape: "bar", index: 4, span: 4 });
  });
});

describe("막대가 화면 밖에 있는 쪽 (offscreenSide)", () => {
  const side = (index: number, span: number) => offscreenSide({ shape: "bar", index, span }, { first: 10, last: 20 });

  it("한 칸이라도 보이면 밖이 아니다", () => {
    expect([side(5, 5), side(5, 6), side(20, 3), side(21, 3)]).toEqual(["before", null, null, "after"]);
  });
});

describe("끌어 간 거리를 날 수로 (daysMoved)", () => {
  it("하루 단위로 붙는다: 반 칸을 넘으면 다음 날, 못 미치면 그대로", () => {
    expect(daysMoved(19, 40)).toBe(0);
    expect(daysMoved(21, 40)).toBe(1);
    expect(daysMoved(-21, 40)).toBe(-1);
    expect(daysMoved(100, 40)).toBe(3);
  });

  it("하루 폭을 아직 모르면(0) 옮기지 않는다", () => {
    expect(daysMoved(100, 0)).toBe(0);
  });
});

describe("끌어서 바꾼 기간 (draggedPeriod)", () => {
  const period = { start: "2026-12-03", due: "2026-12-05" };

  it("move는 막대를 통째로 옮긴다: 시작일과 마감을 같은 날수만큼, 시작일이 없으면(마름모) 마감만", () => {
    expect(draggedPeriod(scale, period, "move", 2)).toEqual({ start: "2026-12-05", due: "2026-12-07" });
    expect(draggedPeriod(scale, { start: null, due: "2026-12-05" }, "move", 3)).toEqual({
      start: null,
      due: "2026-12-08",
    });
  });

  it("move는 막대의 한쪽 끝이 보이는 기간 끝에 닿으면 더 가지 않는다(길이는 그대로)", () => {
    expect(draggedPeriod(scale, period, "move", -10)).toEqual({ start: "2026-12-01", due: "2026-12-03" });
    expect(draggedPeriod(scale, { start: "2026-12-27", due: "2026-12-29" }, "move", 5)).toEqual({
      start: "2026-12-29",
      due: "2026-12-31",
    });
  });

  it("start는 시작일만, end는 마감만 옮기고 보이는 기간 밖으로는 넘기지 않는다", () => {
    expect(draggedPeriod(scale, period, "start", -1)).toEqual({ start: "2026-12-02", due: "2026-12-05" });
    expect(draggedPeriod(scale, period, "start", -10)).toEqual({ start: "2026-12-01", due: "2026-12-05" });
    expect(draggedPeriod(scale, period, "end", 2)).toEqual({ start: "2026-12-03", due: "2026-12-07" });
    expect(draggedPeriod(scale, period, "end", 40)).toEqual({ start: "2026-12-03", due: "2026-12-31" });
  });

  it("시작일을 마감 뒤로, 마감을 시작일 앞으로 넘겨도 자르지 않는다(놓으면 도메인이 start-after-due로 거부한다)", () => {
    expect(draggedPeriod(scale, period, "start", 4)).toEqual({ start: "2026-12-07", due: "2026-12-05" });
    expect(draggedPeriod(scale, period, "end", -3)).toEqual({ start: "2026-12-03", due: "2026-12-02" });
  });

  it("시작일만 있는 막대의 끝을 끌면 보이는 끝 칸을 기준으로 마감이 생긴다", () => {
    expect(draggedPeriod(scale, { start: "2026-12-03", due: null }, "end", 1)).toEqual({
      start: "2026-12-03",
      due: "2026-12-08",
    });
  });

  it("빈 줄을 끌면(create) 누른 칸과 놓은 칸이 기간이 된다. 왼쪽으로 끌어도 된다", () => {
    const empty = { start: null, due: null };
    expect(draggedPeriod(scale, empty, "create", 2, 4)).toEqual({ start: "2026-12-05", due: "2026-12-07" });
    expect(draggedPeriod(scale, empty, "create", -2, 4)).toEqual({ start: "2026-12-03", due: "2026-12-05" });
    expect(draggedPeriod(scale, empty, "create", -9, 4)).toEqual({ start: "2026-12-01", due: "2026-12-05" });
  });
});
