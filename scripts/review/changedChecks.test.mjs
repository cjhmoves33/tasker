import { describe, expect, it } from "vitest";
import { changedChecks } from "./changedChecks.mjs";
import { changedFiles, takeSnapshot } from "./materials.mjs";
import { tempRepos } from "./testRepo.mjs";

const repo = tempRepos();

function changed({ root }) {
  const { base, tree } = takeSnapshot(root);
  return changedChecks(root, base, tree, changedFiles(root, base, tree)).map(({ name, what }) => `${what}: ${name}`);
}

const TEST = "src/a.test.ts";
const test = (body) => `import { a } from "./a";\n\nconst LIMIT = 3;\n\ndescribe("셈", () => {\n${body}\n});\n`;
const ADDS = '  it("더한다", () => {\n    expect(a(1)).toBe(2);\n  });';

describe("지우거나 바꾼 기존 테스트", () => {
  it("기대하는 값을 바꾸거나 지우거나 건너뛰게 한 테스트가 모두 나온다", () => {
    const r = repo({ [TEST]: test(`${ADDS}\n  it("뺀다", () => {});\n  it("곱한다", () => {});`) });
    r.write(TEST, test(`${ADDS.replace("toBe(2)", "toBe(3)")}\n  it.skip("곱한다", () => {});`));
    expect(changed(r)).toEqual(["바꿈: 셈 > 더한다", "지움: 셈 > 뺀다", "바꿈: 셈 > 곱한다"]);
  });

  it("새로 더한 테스트, 그 테스트가 쓰는 import, 주석과 들여쓰기만 바꾼 것은 빠진다", () => {
    const r = repo({ [TEST]: test(ADDS) });
    const indented = ADDS.replace("    expect", "      // 하나를 더한다\n      expect");
    r.write(TEST, test(`${indented}\n  it("새 테스트", () => {});`).replace("{ a }", "{ a, b }"));
    expect(changed(r)).toEqual([]);
  });

  it("이름이 같은 테스트가 둘이어도 바꾼 쪽이 나온다", () => {
    const twice = (second) => test(`${ADDS}\n${ADDS.replace("a(1)", second)}`);
    const r = repo({ [TEST]: twice("a(5)") });
    r.write(TEST, twice("a(6)"));
    expect(changed(r)).toEqual(["바꿈: 셈 > 더한다 (2)"]);
  });

  it("표로 쓴 테스트의 줄을 바꾸면 나온다", () => {
    const each = (row) => test(`  it.each([[${row}]])("%s을 더한다", () => {});`);
    const r = repo({ [TEST]: each("1, 2") });
    r.write(TEST, each("1, 3"));
    expect(changed(r)).toEqual(["바꿈: 셈 > %s을 더한다"]);
  });

  it("테스트들이 함께 쓰는 값이나 describe를 바꾸면 나온다", () => {
    const r = repo({ [TEST]: test(ADDS) });
    r.write(TEST, test(ADDS).replace("LIMIT = 3", "LIMIT = 4").replace("describe(", "describe.skip("));
    expect(changed(r)).toEqual(["바꿈: 검사들이 함께 쓰는 코드"]);
  });

  it("파일을 통째로 지우거나, 옮기면서 바꿔도 나온다", () => {
    const r = repo({ [TEST]: test(ADDS), "src/b.test.ts": test(ADDS) });
    r.rm(TEST);
    r.rm("src/b.test.ts");
    r.write("src/moved/b.test.ts", test(ADDS.replace("toBe(2)", "toBe(3)")));
    expect(changed(r).toSorted()).toEqual(["바꿈: 셈 > 더한다", "지움: 파일 전체 (1개)"]);
  });
});

describe("지우거나 바꾼 기존 시나리오", () => {
  const FEATURE = ".claude/skills/verify-tasker/features/panels.mjs";
  const feature = ({ width = 300, more = "", code = "src/a.ts" } = {}) =>
    `const OPEN = "click:button";\nexport default {\n  title: "패널",\n  code: ["${code}"],\n  scenarios: [\n` +
    `    { name: "width", title: "폭", steps: [OPEN, "wait-for:width === ${width}"] },\n${more}  ],\n};\n`;

  it("확인하는 숫자를 바꾼 시나리오가 나온다", () => {
    const r = repo({ [FEATURE]: feature() });
    r.write(FEATURE, feature({ width: 332 }));
    expect(changed(r)).toEqual(["바꿈: width"]);
  });

  it("새로 더한 시나리오와 닿는 코드 목록을 바꾼 것은 빠진다", () => {
    const r = repo({ [FEATURE]: feature() });
    r.write(FEATURE, feature({ code: "src/b.ts", more: '    { name: "new", title: "새", steps: ["see:x"] },\n' }));
    expect(changed(r)).toEqual([]);
  });

  it("시나리오들이 함께 쓰는 단계를 바꾸면 나온다", () => {
    const r = repo({ [FEATURE]: feature() });
    r.write(FEATURE, feature().replace("click:button", "click:a"));
    expect(changed(r)).toEqual(["바꿈: 검사들이 함께 쓰는 코드"]);
  });
});

describe("느슨하게 한 검사 설정", () => {
  it("올린 한도는 나오고 낮춘 한도는 빠진다", () => {
    const limits = (agents, comments) => `const AGENTS_LIMIT = ${agents};\nconst COMMENT_BASELINE = ${comments};\n`;
    const r = repo({ "scripts/check-text.mjs": limits("1_700", 49) });
    r.write("scripts/check-text.mjs", limits("1_800", 48));
    expect(changed(r)).toEqual(["한도를 올림: const AGENTS_LIMIT = 1_700;"]);
  });

  it("더한 lint 예외가 나온다", () => {
    const entry = (file) => ({ file, rule: "react/forbid-elements", reason: "이유" });
    const r = repo({ "scripts/lint/exceptions.json": JSON.stringify([entry("src/a.tsx")]) });
    r.write("scripts/lint/exceptions.json", JSON.stringify([entry("src/a.tsx"), entry("src/b.tsx")]));
    expect(changed(r)).toEqual(["예외를 더함: src/b.tsx react/forbid-elements"]);
  });

  it("바꾼 lint 규칙과 더한 knip 예외가 나온다", () => {
    const r = repo({ ".oxlintrc.json": '{\n  "a": "error"\n}\n', "knip.jsonc": '{\n  "entry": [\n  ]\n}\n' });
    r.write(".oxlintrc.json", '{\n  "a": "off"\n}\n');
    r.write("knip.jsonc", '{\n  "entry": [\n    "scripts/x.mjs"\n  ]\n}\n');
    expect(changed(r)).toEqual(['규칙을 바꿈: "a": "error"', '예외를 더함: "scripts/x.mjs"']);
  });
});
