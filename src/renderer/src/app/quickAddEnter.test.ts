import { describe, expect, it } from "vitest";
import { type QuickAddInputEvent, createQuickAddEnter } from "./quickAddEnter";

// 입력칸에 온 이벤트를 차례로 넣고, 추가하게 된 글자를 모은다
function addsOf(events: QuickAddInputEvent[]): string[] {
  const enter = createQuickAddEnter();
  return events.flatMap((e) => {
    const text = enter(e);
    return text === null ? [] : [text];
  });
}

// 조합 없는 Enter(keyCode 13)
const enter13 = (value: string): QuickAddInputEvent => ({
  type: "keydown",
  key: "Enter",
  code: "Enter",
  keyCode: 13,
  isComposing: false,
  value,
});
// 조합 중 Enter(macOS Chromium: isComposing true, keyCode 229). 이때 입력칸에는 조합 중인 글자가 들어 있다
const enter229 = (value: string): QuickAddInputEvent => ({
  type: "keydown",
  key: "Enter",
  code: "Enter",
  keyCode: 229,
  isComposing: true,
  value,
});
const start: QuickAddInputEvent = { type: "compositionstart" };
const end = (value: string): QuickAddInputEvent => ({ type: "compositionend", value });

describe("빠른 추가 Enter 한 번에 추가 한 번 (createQuickAddEnter)", () => {
  it("④ 조합 없는 Enter는 그 자리에서 입력칸 글자를 추가한다", () => {
    expect(addsOf([enter13("회의록 정리")])).toEqual(["회의록 정리"]);
  });

  it("① 조합 중 Enter → compositionend → keydown 13: 조합을 마친 글자로 한 번만 추가한다", () => {
    const enter = createQuickAddEnter();
    expect(enter(start)).toBeNull();
    expect(enter(enter229("내일까지 리ㅂ"))).toBeNull();
    expect(enter(end("내일까지 리ㅂ"))).toBe("내일까지 리ㅂ");
    // 따라온 keydown 13은 같은 Enter다. 입력칸이 아직 비지 않았어도 다시 추가하지 않는다
    expect(enter(enter13("내일까지 리ㅂ"))).toBeNull();
  });

  it("② compositionend → keydown 13: 조합 중 Enter가 오지 않으면 keydown 13에서 한 번 추가한다", () => {
    expect(addsOf([start, end("내일 오후 4시 리뷰하기"), enter13("내일 오후 4시 리뷰하기")])).toEqual([
      "내일 오후 4시 리뷰하기",
    ]);
  });

  it("③ 조합 중 Enter → compositionend만 오고 keydown 13이 없어도 한 번 추가한다", () => {
    expect(addsOf([start, enter229("매주 월요일 주간 보고"), end("매주 월요일 주간 보고")])).toEqual([
      "매주 월요일 주간 보고",
    ]);
  });

  it("조합이 시작된 뒤의 Enter는 isComposing·keyCode 229가 없어도 조합을 마칠 때까지 기다린다", () => {
    expect(addsOf([start, enter13("금요일까지 기ㅎ"), end("금요일까지 기획"), enter13("금요일까지 기획")])).toEqual([
      "금요일까지 기획",
    ]);
  });

  it("조합이 끝난 뒤의 Enter는 keyCode 229여도 바로 추가한다(Safari처럼 compositionend가 먼저 오는 경우)", () => {
    const safariEnter: QuickAddInputEvent = {
      type: "keydown",
      key: "Enter",
      code: "Enter",
      keyCode: 229,
      isComposing: false,
      value: "리뷰",
    };
    expect(addsOf([start, end("리뷰"), safariEnter])).toEqual(["리뷰"]);
  });

  it('조합 중 Enter가 key "Process"로 와도 눌린 자리(code)가 Enter면 Enter로 본다', () => {
    const processEnter: QuickAddInputEvent = {
      type: "keydown",
      key: "Process",
      code: "Enter",
      keyCode: 229,
      isComposing: true,
      value: "리뷰",
    };
    expect(addsOf([start, processEnter, end("리뷰")])).toEqual(["리뷰"]);
  });

  it("입력칸이 비었거나 공백뿐이면 추가하지 않는다", () => {
    expect(addsOf([enter13(""), enter13("   ")])).toEqual([]);
    expect(addsOf([start, enter229(" "), end(" ")])).toEqual([]);
  });

  it("compositionend와 따라온 Enter 사이에 다른 이벤트가 끼어 버리지 못해도, 추가한 뒤 비운 입력칸이면 다시 추가하지 않는다", () => {
    expect(addsOf([start, enter229("리뷰"), end("리뷰"), { type: "input" }, enter13("")])).toEqual(["리뷰"]);
  });

  describe("따라온 Enter로 보고 버리는 것은 compositionend 바로 다음 Enter뿐이다", () => {
    const key = (k: string): QuickAddInputEvent => ({
      type: "keydown",
      key: k,
      code: `Key${k.toUpperCase()}`,
      keyCode: k.toUpperCase().charCodeAt(0),
      value: "",
    });
    const input: QuickAddInputEvent = { type: "input" };
    const blur: QuickAddInputEvent = { type: "blur" };

    it("③ 뒤에 다음 할 일을 쳐서 누른 Enter는 추가한다", () => {
      expect(addsOf([start, enter229("리뷰"), end("리뷰"), key("a"), input, enter13("a")])).toEqual(["리뷰", "a"]);
    });

    it("③ 뒤에 메뉴로 붙여 넣고(키 없이 입력만) 누른 Enter는 추가한다", () => {
      expect(addsOf([start, enter229("리뷰"), end("리뷰"), input, enter13("회의록")])).toEqual(["리뷰", "회의록"]);
    });

    it("③에서 추가가 거부된 뒤(업무 마감 없음) 마감 칸을 골랐다 돌아와 누른 Enter는 다시 추가한다", () => {
      expect(addsOf([start, enter229("디자인 시안"), end("디자인 시안"), blur, enter13("디자인 시안")])).toEqual([
        "디자인 시안",
        "디자인 시안",
      ]);
    });
  });
});
