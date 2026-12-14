import { describe, expect, it } from "vitest";
import { ASTRYX_LOCALE, ASTRYX_OVERRIDES } from "./astryxText";

describe("Astryx 컴포넌트 문구", () => {
  it("ICU 문법에서 작은따옴표(')는 이스케이프 문자라 문구에 쓰지 않는다. 따옴표는 큰따옴표를 쓴다", () => {
    const texts = Object.entries(ASTRYX_OVERRIDES[ASTRYX_LOCALE] ?? {});
    expect(texts.length).toBeGreaterThan(0);
    expect(texts.filter(([, text]) => text.includes("'"))).toEqual([]);
  });
});
