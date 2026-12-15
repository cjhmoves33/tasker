import { describe, expect, it } from "vitest";
import { slashBlocksFor } from "./slashBlocks";

const labels = (query: string) => slashBlocksFor(query).map((block) => block.label);

describe('"/" 메뉴 거르기 (slashBlocksFor)', () => {
  it("아무것도 치지 않으면 아홉 가지를 모두 보인다", () => {
    expect(labels("")).toEqual([
      "본문",
      "제목 1",
      "제목 2",
      "제목 3",
      "점 목록",
      "번호 목록",
      "체크 항목",
      "인용",
      "구분선",
    ]);
  });

  it.each([
    ["제", ["제목 1", "제목 2", "제목 3"]],
    ["제목 2", ["제목 2"]],
    ["제목2", ["제목 2"]],
    ["3", ["제목 3"]],
    ["목록", ["점 목록", "번호 목록"]],
    ["항목", ["체크 항목"]],
    ["없는것", []],
    ["목록 제", []],
  ])("'%s' → %j", (query, expected) => {
    expect(labels(query)).toEqual(expected);
  });

  it.each(["ㅈ", "제", "젬", "제모", "제목"])("'제목'을 조합하는 중간 글자 '%s'에서도 제목이 남는다", (query) => {
    expect(labels(query)).toEqual(expect.arrayContaining(["제목 1", "제목 2", "제목 3"]));
  });

  it.each(["ㅂ", "보", "본", "볾", "본무", "본문"])("'본문'을 조합하는 중간 글자 '%s'", (query) => {
    expect(labels(query).includes("본문")).toBe(query !== "볾");
  });
});
