import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

const HERE = dirname(fileURLToPath(import.meta.url));
const SCRIPT = join(HERE, "check-exceptions.mjs");
const NODE_MODULES = resolve(HERE, "../../node_modules");
const DISABLE = "oxlint" + "-disable";
const ESLINT_DISABLE = "eslint" + "-disable";
const PUBLIC = "@" + "public";
const RULE = "typescript/no-unsafe-type-assertion";
const LIST = "scripts/lint/exceptions.json";
const CONFIG = { plugins: ["typescript"], categories: { correctness: "error" } };
const lines = (...rows) => `${rows.join("\n")}\n`;

let roots = [];

afterEach(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true });
  roots = [];
});

function repo(files, { list = [], config = CONFIG } = {}) {
  const root = mkdtempSync(join(tmpdir(), "check-exceptions-"));
  roots.push(root);
  mkdirSync(join(root, "scripts/lint"), { recursive: true });
  copyFileSync(SCRIPT, join(root, "scripts/lint/check-exceptions.mjs"));
  symlinkSync(NODE_MODULES, join(root, "node_modules"));
  const all = {
    ".gitignore": "node_modules\nout/\n",
    ".oxlintrc.json": JSON.stringify(config),
    [LIST]: JSON.stringify(list),
    ...files,
  };
  for (const [file, content] of Object.entries(all)) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), content);
  }
  execFileSync("git", ["init", "-q"], { cwd: root });
  return root;
}

function check(root) {
  const result = spawnSync(process.execPath, [join(root, "scripts/lint/check-exceptions.mjs")], {
    cwd: root,
    encoding: "utf8",
  });
  return { status: result.status, output: result.stderr };
}

describe("lint 예외 목록 검사", () => {
  it("목록에 같은 파일·규칙·이유로 올린 예외 주석과 knip 예외는 통과하고, 글 파일과 git이 무시하는 파일은 보지 않는다", () => {
    const root = repo(
      {
        "src/a.ts": lines(
          "const b: unknown = 1;",
          `// ${DISABLE}-next-line ${RULE} -- 바깥 라이브러리`,
          "const a = b as number;",
        ),
        "src/b.tsx": lines("<List>", `  {/* ${DISABLE}-next-line react/jsx-key -- 표본 */}`, "</List>"),
        "src/k.ts": lines(`/** ${PUBLIC} 테마 CLI가 읽는다 */`, "export const k = 1;"),
        "docs/a.md": lines(`/* ${DISABLE} */`),
        "out/a.js": lines(`/* ${DISABLE} */`),
      },
      {
        list: [
          { file: "src/a.ts", rule: RULE, reason: "바깥 라이브러리" },
          { file: "src/b.tsx", rule: "react/jsx-key", reason: "표본" },
          { file: "src/k.ts", rule: "knip", reason: "테마 CLI가 읽는다" },
        ],
      },
    );

    expect(check(root)).toEqual({ status: 0, output: "" });
  });

  it("목록에 없는 예외 주석(eslint-disable 꼴 포함)과 knip 예외는 자리·규칙·이유를 알리고 실패한다", () => {
    const comment = `// ${DISABLE}-next-line ${RULE} -- 이유`;
    const root = repo(
      {
        "src/a.ts": lines(
          comment,
          "const a = b as number;",
          comment,
          "const c = b as string;",
          `// ${ESLINT_DISABLE}-next-line no-debugger -- 이유`,
          `/* ${DISABLE} */`,
          `/** ${PUBLIC} 이유 */`,
        ),
      },
      { list: [{ file: "src/a.ts", rule: RULE, reason: "이유" }] },
    );

    const { status, output } = check(root);

    expect(status).toBe(1);
    expect(output).toContain(`src/a.ts:3: ${DISABLE}-next-line ${RULE} -- 이유\n`);
    expect(output).toContain(`src/a.ts:5: ${ESLINT_DISABLE}-next-line no-debugger -- 이유\n`);
    expect(output).toContain(`src/a.ts:6: ${DISABLE}\n`);
    expect(output).toContain(`src/a.ts:7: ${PUBLIC} 이유\n`);
    expect(output).not.toContain("src/a.ts:1:");
    expect(output).toContain("사용자에게");
  });

  it(".oxlintrc.json에서 끈 규칙과 범주(extends·overrides 포함)는 목록에 있어야 통과한다", () => {
    const config = {
      extends: ["./base.json"],
      plugins: ["typescript", "vitest"],
      categories: { correctness: "error", suspicious: "off" },
      rules: { "vitest/require-to-throw-message": "off" },
      overrides: [{ files: ["src/**"], rules: { eqeqeq: ["off", "always"] } }],
    };
    const files = { "base.json": JSON.stringify({ rules: { "no-debugger": 0 } }) };
    const rules = ["categories.suspicious", "vitest/require-to-throw-message", "no-debugger", "eqeqeq"];

    const unlisted = check(repo(files, { config }));

    expect(unlisted.status).toBe(1);
    for (const rule of rules) expect(unlisted.output).toContain(`.oxlintrc.json: ${rule}\n`);
    const list = rules.map((rule) => ({ file: ".oxlintrc.json", rule, reason: "표본" }));
    expect(check(repo(files, { config, list }))).toEqual({ status: 0, output: "" });
  });

  it("규칙에서 뺀 파일(excludeFiles), lint가 보지 않는 파일(ignorePatterns), 규칙 목록에서 !로 뺀 로컬 CSS는 목록에 있어야 통과한다", () => {
    const config = {
      plugins: ["react"],
      ignorePatterns: ["gen/**"],
      overrides: [
        {
          files: ["src/**/*.tsx"],
          excludeFiles: ["src/Raw.tsx"],
          rules: { "react/forbid-dom-props": ["error", { forbid: ["style"] }] },
        },
        {
          files: ["src/**"],
          rules: {
            "no-restricted-imports": [
              "error",
              { patterns: [{ group: ["*.css", "!@lib/*.css", "!./raw.css"] }, { group: ["./*", "!./index"] }] },
            ],
          },
        },
      ],
    };
    const shown = [
      ".oxlintrc.json: excludeFiles src/Raw.tsx (react/forbid-dom-props)\n",
      ".oxlintrc.json: ignorePatterns gen/**\n",
      ".oxlintrc.json: no-restricted-imports !./raw.css\n",
    ];

    const unlisted = check(repo({}, { config }));

    expect(unlisted.status).toBe(1);
    for (const line of shown) expect(unlisted.output).toContain(line);
    expect(unlisted.output).not.toContain("!@lib/*.css");
    expect(unlisted.output).not.toContain("!./index");
    const list = [
      { file: "src/Raw.tsx", rule: "react/forbid-dom-props", reason: "표본" },
      { file: "gen/**", rule: "ignorePatterns", reason: "표본" },
      { file: "./raw.css", rule: "no-restricted-imports", reason: "표본" },
    ];
    expect(check(repo({}, { config, list }))).toEqual({ status: 0, output: "" });
  });

  it("코드에서 사라진 목록 항목은 알리고 실패한다", () => {
    const { status, output } = check(repo({}, { list: [{ file: "src/a.ts", rule: RULE, reason: "옛 이유" }] }));

    expect(status).toBe(1);
    expect(output).toContain(`${LIST}: src/a.ts ${RULE} -- 옛 이유\n`);
    expect(output).not.toContain("사용자에게");
  });
});
