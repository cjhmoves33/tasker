import { describe, expect, it } from "vitest";
import { ReviewStopped } from "./claude.mjs";
import { changesExport, chooseMore, requiredReviews } from "./choose.mjs";
import { changedFiles, takeSnapshot } from "./materials.mjs";
import { tempRepos } from "./testRepo.mjs";

const repo = tempRepos();

function required({ root }, options) {
  const { base, tree } = takeSnapshot(root);
  return requiredReviews(root, base, tree, changedFiles(root, base, tree), options).map(({ kind }) => kind);
}

describe("규칙이 정하는 리뷰", () => {
  const manifest = (fields) => JSON.stringify({ name: "x", scripts: {}, devDependencies: { a: "1" }, ...fields });

  it.each([
    ["화면만 고치면 기본만", "src/renderer/a.ts", "const a = 1;\n", "const a = 2;\n", ["basic"]],
    ["메인을 고치면 보안", "src/main/a.ts", "const a = 1;\n", "const a = 2;\n", ["basic", "security"]],
    ["preload를 고치면 보안", "src/preload/index.ts", "const a = 1;\n", "const a = 2;\n", ["basic", "security"]],
    ["IPC를 고치면 보안", "src/shared/ipc.ts", "const a = 1;\n", "const a = 2;\n", ["basic", "security"]],
    [
      "의존성을 바꾸면 보안",
      "package.json",
      manifest(),
      manifest({ devDependencies: { a: "2" } }),
      ["basic", "security"],
    ],
    ["잠금 파일을 바꾸면 보안", "pnpm-lock.yaml", "a: 1\n", "a: 2\n", ["basic", "security"]],
    ["의존성 말고 스크립트만 바꾸면 기본만", "package.json", manifest(), manifest({ scripts: { b: "c" } }), ["basic"]],
    [
      "저장 형식을 고치면 바뀐 곳 밖 영향",
      "src/main/persistence/index.ts",
      "const a = 1;\n",
      "const a = 2;\n",
      ["basic", "security", "impact"],
    ],
    [
      "기존 export를 바꾸면 바뀐 곳 밖 영향",
      "src/a.ts",
      "export const a = 1;\n",
      "export const a = 2;\n",
      ["basic", "impact"],
    ],
    ["주석을 더하면 주석", "src/a.ts", "const a = 1;\n", "// 하나\nconst a = 1;\n", ["basic", "comments"]],
    [
      "lint 억제를 더하면 주석",
      "src/a.ts",
      "const a = 1;\n",
      `const a = 1; ${"//"} oxlint-disable-line no-x -- 이유\n`,
      ["basic", "comments"],
    ],
    [
      "화면 요소 사이에 주석을 더하면 주석",
      "src/a.tsx",
      "<a>\n</a>;\n",
      "<a>\n  {/* 감춘다 */}\n</a>;\n",
      ["basic", "comments"],
    ],
    ["CI 설정에 주석을 더하면 주석", ".github/workflows/a.yml", "a: 1\n", "# 까닭\na: 1\n", ["basic", "comments"]],
    ["lint 예외를 더하면 주석", "scripts/lint/exceptions.json", "[]\n", '[{ "file": "a" }]\n', ["basic", "comments"]],
    ["lint 예외를 지우기만 하면 기본만", "scripts/lint/exceptions.json", '[{ "file": "a" }]\n', "[]\n", ["basic"]],
    [
      "lint 억제를 다른 코드로 옮기면 주석",
      "src/a.ts",
      `${"//"} oxlint-disable-next-line no-x -- 이유\nf();\ng();\n`,
      `f();\n${"//"} oxlint-disable-next-line no-x -- 이유\ng();\n`,
      ["basic", "comments"],
    ],
    [
      "CI가 쓰는 액션을 바꾸면 보안",
      ".github/workflows/a.yml",
      "- uses: a@v1\n",
      "- uses: a@v2\n",
      ["basic", "security"],
    ],
    [
      "패키지 관리자의 판을 바꾸면 보안",
      "package.json",
      manifest(),
      manifest({ packageManager: "pnpm@2" }),
      ["basic", "security"],
    ],
    [
      "주석을 옮기기만 하면 기본만",
      "src/a.ts",
      "// 하나\nf();\ng();\n",
      "f();\nif (a) {\n  // 하나\n  g();\n}\n",
      ["basic"],
    ],
    ["주석을 지우기만 하면 기본만", "src/a.ts", "// 하나\nconst a = 1;\n", "const a = 1;\n", ["basic"]],
  ])("%s", (_, path, before, after, kinds) => {
    const r = repo({ [path]: before });
    r.write(path, after);
    expect(required(r)).toEqual(kinds);
  });

  it("기본 리뷰를 나누면 묶음에 걸친 문제를 볼 바뀐 곳 밖 영향 리뷰가 붙는다", () => {
    const r = repo({ "src/a.ts": "const a = 1;\n" });
    r.write("src/a.ts", "const a = 2;\n");
    expect(required(r, { split: true })).toEqual(["basic", "impact"]);
  });
});

describe("기존 export를 바꿨는가", () => {
  const before =
    'import { z, type Q } from "./z";\nexport { z };\nexport const q = (a: Q) => a;\nconst memo = 1;\nexport const { d } = make(1);\ntype P = { c: string };\nconst EMPTY: P = make();\nexport function f(a: number, p: P) {\n  return a;\n}\nexport type T = { a: string; memo: string };\nconst k = 1;\nexport { k };\nexport { x } from "./x";\n';
  it.each([
    ["함수의 몸통만 바꿈", before.replace("return a", "return a + 1"), false],
    ["새 export를 더함", `${before}export const b = 1;\n`, false],
    ["묶어 내보내는 목록에 이름을 더함", before.replace("{ x }", "{ x, y }"), false],
    ["값으로 내보내던 것을 타입으로만 내보냄", before.replace("export { x }", "export type { x }"), true],
    ["가져와서 내보내는 것의 출처를 바꿈", before.replace("./z", "./y"), true],
    ["내보내는 것이 쓰지 않는 이름을 더 가져옴", before.replace("{ z, type Q }", "{ z, type Q, w }"), false],
    ["인자의 타입을 다른 곳에서 가져옴", before.replace('type Q } from "./z"', 'type R as Q } from "./z"'), true],
    ["풀어서 내보내는 값을 바꿈", before.replace("make(1)", "make(2)"), true],
    ["칸 이름과 이름만 같은 값을 바꿈", before.replace("memo = 1", "memo = 2"), false],
    ["묶어 내보내는 곳을 바꿈", before.replace("./x", "./y"), true],
    ["인자의 타입으로 쓰는, 내보내지 않은 타입을 바꿈", before.replace("c: string", "c: number"), true],
    ["따로 내보낸 값을 바꿈", before.replace("k = 1", "k = 2"), true],
    ["인자를 바꿈", before.replace("a: number", "a: number, b: number"), true],
    ["타입의 칸을 바꿈", before.replace("a: string", "a?: string"), true],
    ["이름을 바꿈", before.replace("function f", "function g"), true],
    ["파일을 지움", null, true],
  ])("%s", (_, after, changed) => {
    expect(changesExport("src/a.ts", before, after)).toBe(changed);
  });
});

describe("Claude가 더하는 리뷰", () => {
  const given = {
    cwd: "/",
    required: [
      { kind: "basic", why: "늘 한다" },
      { kind: "security", why: "메인을 바꿨다" },
    ],
    materials: { files: [], diff: "", issues: [] },
  };
  const choosing = (add) => () => ({ answer: { add }, models: ["m"], costUsd: 0.1 });

  it("메뉴에 있는 것만 이유와 함께 더하고, 규칙이 정한 것과 메뉴에 없는 것은 무시한다", async () => {
    const ask = choosing([
      { kind: "adversarial", why: "저장이 겹친다" },
      { kind: "security", why: "필요 없다" },
      { kind: "performance", why: "느리다" },
      { kind: "comments", why: " " },
    ]);
    const choice = await chooseMore({ ask, ...given });
    expect(choice.added).toEqual([{ kind: "adversarial", why: "저장이 겹친다" }]);
  });

  it("고르기가 실패해도 멈추지 않고 실패한 이유와 든 비용을 남긴다", async () => {
    const spent = { models: ["m"], costUsd: 0.2 };
    const ask = () => Promise.reject(new ReviewStopped("네트워크 오류", spent));
    expect(await chooseMore({ ask, ...given })).toEqual({ added: [], failed: "네트워크 오류", ...spent });
  });
});
