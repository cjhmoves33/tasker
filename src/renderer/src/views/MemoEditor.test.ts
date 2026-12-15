import { editorStateJSONToMarkdown, markdownToEditorStateJSON } from "@astryxdesign/richtext";
import { describe, expect, it } from "vitest";

const openAndClose = (memo: string) => editorStateJSONToMarkdown(markdownToEditorStateJSON(memo));

describe("메모를 편집기로 열었다 닫으면 글자가 그대로다(검색과 반복 할 일의 체크 상자 비우기가 마크다운 글자에 기댄다)", () => {
  it.each([
    ["빈 메모", ""],
    ["빈 줄 없이 나눈 줄", "첫 줄\n둘째 줄\n\n다음 문단"],
    ["앞뒤의 빈 줄과 줄 끝 공백", "\n\n본문  \n다음\n\n\n"],
    ["윈도우 줄바꿈", "# 제목\r\n\r\n- 하나\r\n- 둘"],
    ["제목과 굵게·기울임·취소선·코드", '# 하나\n## 둘\n### 셋\n\n**굵게** _기울임_ ~~취소~~ `코드` **"따옴표"**는'],
    ["다른 기호로 쓴 목록", "* 별\n    * 네 칸\n\n+ 더하기\n\n3) 셋\n4) 넷"],
    ["들여쓴 체크 항목", "- [ ] 할 일1\n  - [x] 할 일 1-1\n* [X] 별표\n1. [x] 번호"],
    ["표", "| 이름 | 값 |\n|:--|--:|\n| 가 | `a\\|b` |"],
    ["코드 블록", "```js\nconst a = 1;\n\n```\n\n~~~\n물결\n~~~"],
    ["인용과 구분선", "> 여러 줄\n> 인용\n\n***\n\n---"],
    ["링크와 주소", '[글](https://example.com/a_b?c=1&d=2 "제목")\nhttps://example.com/x_y_z <https://a.b>'],
    [
      "HTML과 각주와 이스케이프",
      "<details>\n<summary>접기</summary>\n</details>\n\n각주[^1] \\*별표\\* &copy; 1 < 2\n\n[^1]: 설명",
    ],
  ])("%s", (_, memo) => {
    expect(openAndClose(memo)).toBe(memo);
  });
});
