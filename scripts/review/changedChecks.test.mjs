import { chmodSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { changedChecks } from "./changedChecks.mjs";
import { changedFiles, takeSnapshot } from "./materials.mjs";
import { tempRepos } from "./testRepo.mjs";

const repo = tempRepos();

function changedItems({ root }) {
  const { base, tree } = takeSnapshot(root);
  return changedChecks(root, base, tree, changedFiles(root, base, tree));
}
const changed = (r) => changedItems(r).map(({ name, what }) => `${what}: ${name}`);

const TEST = "src/a.test.ts";
const test = (body) => `import { a } from "./a";\n\nconst LIMIT = 3;\n\ndescribe("셈", () => {\n${body}\n});\n`;
const ADDS = '  it("더한다", () => {\n    expect(a(1)).toBe(2);\n  });';

describe("지우거나 바꾼 기존 테스트", () => {
  it("기대하는 값을 바꾸거나 지우거나 건너뛰게 한 테스트가 모두 나온다", () => {
    const r = repo({ [TEST]: test(`${ADDS}\n  it("뺀다", () => {});\n  it("곱한다", () => {});`) });
    r.write(TEST, test(`${ADDS.replace("toBe(2)", "toBe(3)")}\n  it.skip("곱한다", () => {});`));
    expect(changed(r)).toEqual(["바꿈: 셈 > 더한다", "지움: 셈 > 뺀다", "바꿈: 셈 > 곱한다"]);
  });

  it("항목마다 파일과 전후의 글을 담는다", () => {
    const r = repo({ [TEST]: test(ADDS) });
    r.write(TEST, test(ADDS.replace("toBe(2)", "toBe(3)")));
    expect(changedItems(r)).toEqual([
      {
        file: TEST,
        name: "셈 > 더한다",
        what: "바꿈",
        before: expect.stringContaining("toBe(2)"),
        after: expect.stringContaining("toBe(3)"),
      },
    ]);
  });

  it("여러 줄 글자값 안의 들여쓰기만 바꿔도 나온다", () => {
    const list = (indent) => test(`  it("목록", () => {\n    expect(a()).toBe(\`- 하나\n${indent}- 둘\`);\n  });`);
    const r = repo({ [TEST]: list("  ") });
    r.write(TEST, list(""));
    expect(changed(r)).toEqual(["바꿈: 셈 > 목록"]);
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

  it.each([
    ["가로채기를 더하면", (text) => text.replace("const LIMIT", 'vi.mock("./a");\nconst LIMIT')],
    ["줄의 순서를 바꾸면", () => test(ADDS).replace(/(const LIMIT = 3;)\n\n([\s\S]*)/, "$2$1\n")],
  ])("테스트들이 함께 쓰는 코드에 %s 나온다", (_, change) => {
    const r = repo({ [TEST]: test(ADDS) });
    r.write(TEST, change(test(ADDS)));
    expect(changed(r)).toEqual(["바꿈: 검사들이 함께 쓰는 코드"]);
  });

  it.each(["src/a.checks.ts", "src/a.test.ts.zip"])(
    "테스트를 더는 돌지 않는 이름(%s)으로 옮기면 지운 것으로 나온다",
    (path) => {
      const r = repo({ [TEST]: test(ADDS) });
      r.rm(TEST);
      r.write(path, test(ADDS));
      expect(changedItems(r)).toMatchObject([
        { name: "파일 전체 (1개)", what: "지움", after: expect.stringContaining(path) },
      ]);
    },
  );

  it("이름 없이 실행만 하는 import를 더하면 나온다", () => {
    const r = repo({ [TEST]: test(ADDS) });
    r.write(TEST, `import "./stubs";\n${test(ADDS)}`);
    expect(changed(r)).toEqual(["바꿈: 검사들이 함께 쓰는 코드"]);
  });

  it("가져오는 곳을 바꾸면 무엇으로 바꿨는지까지 나온다", () => {
    const r = repo({ [TEST]: test(ADDS) });
    r.write(TEST, test(ADDS).replace("./a", "./fakeA"));
    expect(changedItems(r)).toMatchObject([
      { before: expect.stringContaining("./a"), after: expect.stringContaining("./fakeA") },
    ]);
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
  it("올린 한도는 따로 나오고, 낮춘 한도는 검사 장치의 변경으로만 나온다", () => {
    const limits = (agents, comments) => `const AGENTS_LIMIT = ${agents};\nconst COMMENT_BASELINE = ${comments};\n`;
    const r = repo({ "scripts/check-text.mjs": limits("1_700", 49) });
    r.write("scripts/check-text.mjs", limits("1_800", 48));
    expect(changed(r)).toEqual(["한도를 올림: const AGENTS_LIMIT = 1_700;", "바꿈: 검사 장치"]);
  });

  it("모양이 같은 한도가 이어져 있어도 저마다 제 짝과 견준다", () => {
    const r = repo({ "scripts/check-a.mjs": "f([\n  300,\n  200,\n]);\n" });
    r.write("scripts/check-a.mjs", "f([\n  100,\n  250,\n]);\n");
    expect(changedItems(r)[0]).toMatchObject({ what: "한도를 올림", before: "200,", after: "250," });
  });

  it.each([
    ["한도를 식으로 바꿈", "scripts/check-text.mjs", "const LIMIT = 1700;\n", "const LIMIT = Infinity;\n"],
    ["lint 설정에 줄만 더함", ".oxlintrc.json", '{\n  "a": "error"\n}\n', '{\n  "b": "off",\n  "a": "error"\n}\n'],
    ["knip 설정에서 줄만 지움", "knip.jsonc", '{\n  "strict": true,\n  "a": 1\n}\n', '{\n  "a": 1\n}\n'],
    ["hook 등록을 지움", ".claude/settings.json", '{\n  "hooks": {},\n  "a": 1\n}\n', '{\n  "a": 1\n}\n'],
    ["타입 검사를 무르게 함", "tsconfig.json", '{\n  "strict": true\n}\n', '{\n  "strict": false\n}\n'],
    ["용어 검사 줄을 지움", "GLOSSARY.md", "**업무**:\n_검사_: `작업`\n", "**업무**:\n"],
    ["CI의 검사를 지움", ".github/workflows/check.yml", "- run: pnpm check\n- run: b\n", "- run: b\n"],
  ])("%s", (_, path, before, after) => {
    const r = repo({ [path]: before });
    r.write(path, after);
    expect(changed(r)).toEqual(["바꿈: 검사 장치"]);
  });

  it("용어집의 다른 줄을 바꾼 것은 빠진다", () => {
    const r = repo({ "GLOSSARY.md": "**업무**:\n일의 단위.\n_검사_: `작업`\n" });
    r.write("GLOSSARY.md", "**업무**:\n할 일을 묶는 단위.\n_검사_: `작업`\n");
    expect(changed(r)).toEqual([]);
  });

  it("git hook은 이름이나 실행 권한만 바꿔도 나온다", () => {
    const hook = { ".githooks/pre-push": "#!/bin/sh\nexec node gate.mjs\n" };
    const renamed = repo(hook);
    renamed.git("mv", ".githooks/pre-push", ".githooks/pre-push.off");
    expect(changed(renamed)).toEqual(["이름이나 권한을 바꿈: 검사 장치"]);
    const disabled = repo(hook);
    chmodSync(join(disabled.root, ".githooks/pre-push"), 0o755);
    disabled.git("update-ref", "refs/remotes/origin/main", disabled.commit("실행 권한"));
    chmodSync(join(disabled.root, ".githooks/pre-push"), 0o644);
    expect(changed(disabled)).toEqual(["이름이나 권한을 바꿈: 검사 장치"]);
  });

  it("package.json은 스크립트를 바꿨을 때만 나온다", () => {
    const manifest = (check, version) => JSON.stringify({ scripts: { check }, version });
    const r = repo({ "package.json": manifest("lint && test", "1") });
    r.write("package.json", manifest("lint && test", "2"));
    expect(changed(r)).toEqual([]);
    r.write("package.json", manifest("lint", "2"));
    expect(changed(r)).toEqual(["바꿈: scripts"]);
  });

  it("검사 스크립트를 지우거나 다른 자리로 옮기면 지운 것으로 나온다", () => {
    const r = repo({ "scripts/check-a.mjs": "const a = 1;\n", "scripts/check-b.mjs": "const b = 22;\n" });
    r.rm("scripts/check-a.mjs");
    r.rm("scripts/check-b.mjs");
    r.write("scripts/old-b.mjs", "const b = 22;\n");
    r.commit("옮김");
    expect(changedItems(r)).toMatchObject([
      { file: "scripts/check-a.mjs", what: "지움", after: "" },
      { file: "scripts/old-b.mjs", what: "지움", after: expect.stringContaining("더는 돌지 않는다") },
    ]);
  });

  it("한 파일에 이름이 같은 항목이 둘이면 구별한다", () => {
    const jobs = (a, b) => `a:\n  timeout-minutes: ${a}\nb:\n  timeout-minutes: ${b}\n`;
    const r = repo({ ".github/workflows/check.yml": jobs(10, 10) });
    r.write(".github/workflows/check.yml", jobs(20, 30));
    expect(changed(r)).toEqual([
      "한도를 올림: timeout-minutes: 10",
      "한도를 올림: timeout-minutes: 10 (2)",
      "바꿈: 검사 장치",
    ]);
  });

  it("더한 lint 예외가 나온다", () => {
    const entry = (file) => ({ file, rule: "react/forbid-elements", reason: "이유" });
    const r = repo({ "scripts/lint/exceptions.json": JSON.stringify([entry("src/a.tsx")]) });
    r.write("scripts/lint/exceptions.json", JSON.stringify([entry("src/a.tsx"), entry("src/b.tsx")]));
    expect(changed(r)).toEqual(["예외를 더함: src/b.tsx react/forbid-elements"]);
    r.write("scripts/lint/exceptions.json", JSON.stringify([entry("src/a.tsx"), entry("src/a.tsx")]));
    expect(changed(r)).toEqual(["예외를 더함: src/a.tsx react/forbid-elements"]);
  });
});
