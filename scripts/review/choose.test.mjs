import { describe, expect, it } from "vitest";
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
  const before = "export function f(a: number) {\n  return a;\n}\nexport type T = { a: string };\n";
  it.each([
    ["함수의 몸통만 바꿈", before.replace("return a", "return a + 1"), false],
    ["새 export를 더함", `${before}export const b = 1;\n`, false],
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

  it("고르기가 실패해도 멈추지 않고 실패한 이유를 남긴다", async () => {
    const ask = () => Promise.reject(new Error("네트워크 오류"));
    expect(await chooseMore({ ask, ...given })).toMatchObject({ added: [], failed: "네트워크 오류" });
  });
});
