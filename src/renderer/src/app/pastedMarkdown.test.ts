import { describe, expect, it } from "vitest";
import { pastedMarkdown } from "./pastedMarkdown";

describe("붙여 넣은 글을 마크다운으로 읽기 (pastedMarkdown)", () => {
  it.each([
    ["서식이 없는 글", "첫 줄\n둘째 줄"],
    ["낱말 안의 *와 _", "합계 = 2*3*4 원"],
    ["파일 이름의 __", "photos/__cover__.jpg"],
    ["빈 글", "  \n"],
  ])("%s은 마크다운으로 읽지 않는다(null)", (_, text) => {
    expect(pastedMarkdown(text)).toBeNull();
  });

  it.each([
    ["목록", "- 하나\n- 둘"],
    ["제목", "## 안건"],
    ["굵게", "이건 **굵게**는"],
    ["링크", "[글](https://example.com)"],
    ["코드 블록", "```\na\nb\n```"],
    ["표", "| 가 | 나 |\n| --- | --- |\n| 1 | 2 |"],
    ["인용", "> 한 줄\n> 두 줄"],
  ])("%s은 그대로 마크다운이다", (_, text) => {
    expect(pastedMarkdown(text)).toBe(text);
  });

  it("앞뒤 빈 줄과, 모든 줄에 함께 있는 들여쓰기를 뺀다", () => {
    expect(pastedMarkdown("\n  - 하나\n  - 둘\n    - 셋\n\n")).toBe("- 하나\n- 둘\n  - 셋");
  });

  it("이어진 보통 줄은 문단으로 나누고 목록·코드·표는 그대로 둔다", () => {
    expect(pastedMarkdown("참석: 김\n장소: 3층\n\n- 안건\n  이어짐\n\n```\na\nb\n```")).toBe(
      "참석: 김\n\n장소: 3층\n\n- 안건\n  이어짐\n\n```\na\nb\n```",
    );
  });

  it("윈도우 줄바꿈도 같게 읽는다", () => {
    expect(pastedMarkdown("# 제목\r\n가\r\n나")).toBe("# 제목\n가\n\n나");
  });
});
