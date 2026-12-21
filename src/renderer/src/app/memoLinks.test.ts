import { describe, expect, it } from "vitest";
import { finishedLinkAround, isInTypedLink, webAddress, withScheme } from "./memoLinks";

describe("붙여 넣은 글이 웹 주소 하나인지 (webAddress)", () => {
  it.each([
    ["http 주소", "http://a.b", "http://a.b"],
    ["물음표와 경로가 있는 주소", "https://example.com/plan?id=7&x=1#top", "https://example.com/plan?id=7&x=1#top"],
    ["앞뒤 공백과 줄바꿈", "  https://a.b\n", "https://a.b"],
  ])("%s는 링크로 만들 주소다", (_, pasted, address) => {
    expect(webAddress(pasted)).toBe(address);
  });

  it.each([
    ["주소 뒤에 글", "https://a.b 참고"],
    ["두 줄의 주소", "https://a.b\nhttps://c.d"],
    ["http가 아닌 주소", "javascript:alert(1)"],
    ["도메인만", "example.com"],
    ["빈 글", ""],
  ])("%s는 주소가 아니다(null)", (_, pasted) => {
    expect(webAddress(pasted)).toBeNull();
  });
});

describe("커서를 감싼, 글자와 주소를 다 채운 [글](주소) (finishedLinkAround)", () => {
  const text = "앞 [글](https://a.b) 뒤";

  it("커서가 [와 ) 사이에 있으면 그 링크를 돌려준다", () => {
    expect(finishedLinkAround(text, 3)).toEqual({ start: 2, end: 18, label: "글", url: "https://a.b" });
    expect(finishedLinkAround(text, 17)).toEqual({ start: 2, end: 18, label: "글", url: "https://a.b" });
  });

  it("커서가 [ 앞이나 ) 뒤에 있으면 링크 밖이다", () => {
    expect(finishedLinkAround(text, 2)).toBeNull();
    expect(finishedLinkAround(text, 18)).toBeNull();
  });

  it.each([
    ["글자가 빈 것", "[](https://a.b)"],
    ["주소가 빈 것", "[글]()"],
    ["주소에 공백이 있는 것", "[글](https://a .b)"],
  ])("%s은 아직 다 채우지 않았다", (_, typed) => {
    expect(finishedLinkAround(typed, 1)).toBeNull();
  });

  it("여러 링크 가운데 커서가 있는 것을 고른다", () => {
    expect(finishedLinkAround("[가](a) [나](b)", 9)).toEqual({ start: 7, end: 13, label: "나", url: "b" });
  });

  it("고른 범위는 [부터 )까지 안에 있으면 그 링크 안이다", () => {
    expect(finishedLinkAround(text, 4, 3)).toEqual({ start: 2, end: 18, label: "글", url: "https://a.b" });
    expect(finishedLinkAround(text, 2, 18)).toEqual({ start: 2, end: 18, label: "글", url: "https://a.b" });
    expect(finishedLinkAround(text, 1, 4)).toBeNull();
  });

  it("주소 안의 짝 맞은 괄호를 받아들인다", () => {
    expect(finishedLinkAround("[A](https://w.org/A_(B))", 1)).toEqual({
      start: 0,
      end: 24,
      label: "A",
      url: "https://w.org/A_(B)",
    });
  });
});

describe("링크 창이나 [글](주소)로 친 주소에 스킴 붙이기 (withScheme)", () => {
  it.each([
    ["스킴이 있는 주소", "https://a.b", "https://a.b"],
    ["mailto", "mailto:me@a.b", "mailto:me@a.b"],
    ["메일 주소", "a@b.com", "mailto:a@b.com"],
    ["전화번호", "010-1234-5678", "tel:010-1234-5678"],
    ["도메인만", "example.com/a", "https://example.com/a"],
    ["포트가 붙은 localhost", "localhost:3000/a", "https://localhost:3000/a"],
    ["포트가 붙은 도메인", "example.com:8080", "https://example.com:8080"],
    ["경로에 @가 든 웹 주소(유튜브 채널)는 메일 주소가 아니다", "youtube.com/@tasker", "https://youtube.com/@tasker"],
    [
      "경로에 @가 든 웹 주소(npm 패키지)",
      "www.npmjs.com/package/@lexical/link",
      "https://www.npmjs.com/package/@lexical/link",
    ],
    ["스킴이 있고 경로에 @가 든 주소", "https://youtube.com/@tasker", "https://youtube.com/@tasker"],
  ])("%s", (_, address, href) => {
    expect(withScheme(address)).toBe(href);
  });
});

describe("커서나 고른 글이 먼저 친 링크의 글자 자리나 주소 자리 안인지 (isInTypedLink)", () => {
  it.each([
    ["( 바로 뒤", "[글](", ""],
    ["주소를 치던 중", "앞 [글](https://a", ""],
    ["글자가 빈 링크의 주소 자리", "[](", ")"],
    ["고른 주소", "[글](", ")"],
    ["빈 글자 자리", "[", "]()"],
    ["글자 사이", "앞 [가", "나](https://a.b) 뒤"],
  ])("%s는 링크 안이다", (_, before, after) => {
    expect(isInTypedLink(before, after)).toBe(true);
  });

  it.each([
    ["닫힌 링크 뒤", "[글](https://a.b) ", ""],
    ["주소가 이어지지 않는 대괄호 안", "[글", "] 뒤"],
    ["닫히지 않은 대괄호 안", "[글", ""],
    ["보통 괄호", "합계(", ")"],
  ])("%s는 링크 안이 아니다", (_, before, after) => {
    expect(isInTypedLink(before, after)).toBe(false);
  });
});
