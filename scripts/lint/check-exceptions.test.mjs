import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

const HERE = dirname(fileURLToPath(import.meta.url));
const SCRIPT = join(HERE, "check-exceptions.mjs");
const NODE_MODULES = resolve(HERE, "../../node_modules");
// 이 파일의 표본 글이 저장소 검사에 걸리지 않게 지시어와 태그를 나눠 적는다
const DISABLE = "oxlint" + "-disable";
const ESLINT_DISABLE = "eslint" + "-disable";
const PUBLIC = "@" + "public";
const BETA = "@" + "beta";
const RULE = "typescript/no-unsafe-type-assertion";
const LIST = "scripts/lint/exceptions.json";
const lines = (...rows) => `${rows.join("\n")}\n`;
const OPTIONS = { typeAware: true, denyWarnings: true };
const CONFIG = { plugins: ["typescript"], categories: { correctness: "error" }, options: OPTIONS };
const PLUGIN = lines(
  "const rule = { create: () => ({}) };",
  'export default { meta: { name: "tasker" }, rules: { a: rule, b: rule, c: rule } };',
);

let roots = [];

afterEach(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true });
  roots = [];
});

/**
 * @param {Record<string, string>} files 저장소 루트에서 센 경로와 내용
 * @param {{ list?: unknown[], config?: object }} [options] 예외 목록과 .oxlintrc.json
 */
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
  it("목록에 같은 파일·규칙·이유로 올린 예외 주석은 통과하고, 글 파일과 git이 무시하는 파일은 보지 않는다", () => {
    const comment = `// ${DISABLE}-next-line ${RULE} -- 바깥 라이브러리가 any를 준다`;
    const root = repo(
      {
        "src/a.ts": lines("const b: unknown = 1;", comment, "const a = b as number;"),
        "src/b.tsx": lines("<List>", `  {/* ${DISABLE}-next-line react/jsx-key -- 표본 */}`, "</List>"),
        "docs/a.md": lines(`/* ${DISABLE} */`),
        "out/a.js": lines(`/* ${DISABLE} */`),
      },
      {
        list: [
          { file: "src/a.ts", rule: RULE, reason: "바깥 라이브러리가 any를 준다" },
          { file: "src/b.tsx", rule: "react/jsx-key", reason: "표본" },
        ],
      },
    );

    expect(check(root)).toEqual({ status: 0, output: "" });
  });

  it("목록에 없는 예외 주석은 파일·줄·이유를 알리고, 코드를 고치거나 사용자에게 물은 뒤 목록에 올리라고 알린다", () => {
    const comment = `// ${DISABLE}-next-line ${RULE} -- 이유`;
    const root = repo(
      {
        "src/a.ts": lines(
          "const b: unknown = 1;",
          comment,
          "const a = b as number;",
          comment,
          "const c = b as string;",
        ),
      },
      { list: [{ file: "src/a.ts", rule: RULE, reason: "이유" }] },
    );

    const { status, output } = check(root);

    expect(status).toBe(1);
    expect(output).toContain(`src/a.ts:4: 예외 주석 ${RULE} (이유: "이유") — ${LIST}에 없다.`);
    expect(output).not.toContain("src/a.ts:2:");
    expect(output).toContain(
      "lint 예외 1곳이 목록에 없거나 꼴이 틀렸다. 예외를 달거나 규칙을 끄지 말고 규칙이 가리킨 코드를 고친다",
    );
    expect(output).toContain("꼭 필요하면 멈추고 사용자에게 규칙·자리·이유를 말해 묻는다.");
  });

  it("다음 줄 하나·규칙 하나·이유가 있는 꼴이 아닌 예외 주석은 목록과 상관없이 실패한다", () => {
    const root = repo({
      "src/a.ts": lines(
        `/* ${DISABLE} ${RULE} */`,
        `const a = 1; // ${DISABLE}-line ${RULE} -- 이유`,
        `// ${DISABLE}-next-line ${RULE}, no-debugger -- 이유`,
        `// ${DISABLE}-next-line ${RULE}`,
        `// ${ESLINT_DISABLE}-next-line ${RULE} -- 이유`,
        "/*",
        ` * ${DISABLE}-next-line ${RULE} -- 이유`,
        " */",
      ),
    });

    const { status, output } = check(root);

    expect(status).toBe(1);
    for (const line of [1, 2, 3, 4, 5, 6]) expect(output).toContain(`src/a.ts:${line}: lint 예외 주석은`);
    expect(output).toContain("lint 예외 6곳이");
  });

  it(".oxlintrc.json에서 끈 규칙과 범주(extends·overrides 포함)는 목록에 있어야 통과한다", () => {
    const config = {
      extends: ["./base.json"],
      plugins: ["typescript", "vitest"],
      categories: { correctness: "error", suspicious: "off" },
      options: OPTIONS,
      rules: { "vitest/require-to-throw-message": "off" },
      overrides: [{ files: ["src/**"], rules: { eqeqeq: ["off", "always"] } }],
    };
    const files = { "base.json": JSON.stringify({ rules: { "no-debugger": 0 } }) };

    const unlisted = check(repo(files, { config }));

    expect(unlisted.status).toBe(1);
    for (const rule of ["categories.suspicious", "vitest/require-to-throw-message", "no-debugger", "eqeqeq"]) {
      expect(unlisted.output).toContain(`.oxlintrc.json: 끈 규칙 ${rule} — ${LIST}에 없다.`);
    }
    const list = ["categories.suspicious", "vitest/require-to-throw-message", "no-debugger", "eqeqeq"].map((rule) => ({
      file: ".oxlintrc.json",
      rule,
      reason: "표본",
    }));
    expect(check(repo(files, { config, list }))).toEqual({ status: 0, output: "" });
  });

  it(`knip 예외는 이름 바로 위 한 줄에 이유와 함께 단 ${PUBLIC}만 목록과 맞춰 보고, knip이 읽는 다른 꼴은 모두 실패한다`, () => {
    const root = repo(
      {
        "src/k.ts": lines(
          `/** ${PUBLIC} 테마 CLI가 읽는다 */`,
          "export const a = 1;",
          `/** ${BETA} 이유 */`,
          "export const b = 2;",
          "/**",
          ` * ${PUBLIC} 이유`,
          " */",
          "export const c = 3;",
          `/** ${PUBLIC} 묶음 */`,
          "export { a as d };",
          `// ${PUBLIC} 이유`,
          "export const e = 5;",
          `/* ${PUBLIC} 이유 */`,
          "export const f = 6;",
          `/** 설명 ${PUBLIC} */`,
          "export const g = 7;",
          `/** ${PUBLIC} 이유 ${BETA} */`,
          "export const h = 8;",
          `const i = "${PUBLIC} 문자열";`,
        ),
      },
      { list: [{ file: "src/k.ts", rule: "knip", reason: "테마 CLI가 읽는다" }] },
    );

    const { status, output } = check(root);

    expect(status).toBe(1);
    for (const line of [3, 6, 9, 11, 13, 15, 17, 19]) expect(output).toContain(`src/k.ts:${line}: knip은`);
    expect(output).not.toContain("src/k.ts:1:");
    expect(output).toContain("lint 예외 9곳이");
  });

  it("scripts/lint/tasker.mjs의 규칙을 루트 rules에서 끄거나 지우거나 overrides에서 끄면 목록에 있어야 통과한다", () => {
    const config = {
      ...CONFIG,
      jsPlugins: ["./scripts/lint/tasker.mjs"],
      rules: { "tasker/a": "error", "tasker/b": "off" },
      overrides: [{ files: ["src/**"], rules: { "tasker/a": "off" } }],
    };
    const files = { "scripts/lint/tasker.mjs": PLUGIN };

    const unlisted = check(repo(files, { config }));

    expect(unlisted.status).toBe(1);
    for (const rule of ["tasker/a", "tasker/b", "tasker/c"]) {
      expect(unlisted.output).toContain(`.oxlintrc.json: 끈 규칙 ${rule} — ${LIST}에 없다.`);
    }
    expect(unlisted.output).toContain("lint 예외 3곳이");
    const list = ["tasker/a", "tasker/b", "tasker/c"].map((rule) => ({ file: ".oxlintrc.json", rule, reason: "표본" }));
    expect(check(repo(files, { config, list }))).toEqual({ status: 0, output: "" });
    const allOn = {
      ...config,
      rules: { "tasker/a": "error", "tasker/b": "error", "tasker/c": "error" },
      overrides: [],
    };
    expect(check(repo(files, { config: allOn }))).toEqual({ status: 0, output: "" });
  });

  it("scripts/lint/tasker.mjs의 규칙을 overrides에서만 켜면 목록과 상관없이 실패하고, 루트 rules에서 켜라고 알린다", () => {
    const config = {
      ...CONFIG,
      jsPlugins: ["./scripts/lint/tasker.mjs"],
      rules: { "tasker/a": "error", "tasker/b": "error" },
      overrides: [{ files: ["src/**"], rules: { "tasker/c": "error" } }],
    };
    const list = [{ file: ".oxlintrc.json", rule: "tasker/c", reason: "표본" }];

    const { status, output } = check(repo({ "scripts/lint/tasker.mjs": PLUGIN }, { config, list }));

    expect(status).toBe(1);
    expect(output).toContain(
      ".oxlintrc.json: tasker/c을 overrides에서만 켰다. scripts/lint/tasker.mjs의 규칙은 루트 rules에서 켜고, 일부 파일만 볼 규칙은 규칙 안에서 context.filename으로 거른다.",
    );
    expect(output).not.toContain("끈 규칙 tasker/c");
    expect(output).not.toContain("lint 예외");
  });

  it("oxlint가 말없이 건너뛰게 하는 .eslintignore(어느 폴더든, git이 무시해도)와 .gitignore에 걸린 추적 파일은 실패한다", () => {
    const root = repo({
      ".gitignore": "node_modules\nout/\n.eslintignore\nsrc/a.ts\n",
      ".eslintignore": "src/a.ts\n",
      "src/deep/.eslintignore": "b.ts\n",
      "src/deep/inner/b.ts": "export const b = 1;\n",
      "src/a.ts": "export const a = 1;\n",
    });
    execFileSync("git", ["add", "-f", "src/a.ts"], { cwd: root });

    const { status, output } = check(root);

    expect(status).toBe(1);
    for (const file of [".eslintignore", "src/deep/.eslintignore"]) {
      expect(output).toContain(`${file}: oxlint는 .eslintignore에 적은 파일을 말없이 건너뛴다. 이 파일을 지운다.`);
    }
    expect(output).toContain(
      "src/a.ts: git이 추적하는 파일인데 .gitignore(또는 .git/info/exclude)에 걸려 oxlint가 말없이 건너뛴다. 그 줄을 지운다. oxlint가 보지 않을 파일은 .oxlintrc.json의 ignorePatterns에만 둔다.",
    );
    expect(output).not.toContain("src/deep/inner/b.ts");
  });

  it("타입을 보는 규칙을 끄는 typeAware와 warn을 실패로 보는 denyWarnings를 끄거나 지우면 목록에 있어야 통과한다", () => {
    const config = { ...CONFIG, options: { typeAware: false } };

    const unlisted = check(repo({}, { config }));

    expect(unlisted.status).toBe(1);
    for (const option of ["typeAware", "denyWarnings"]) {
      expect(unlisted.output).toContain(`.oxlintrc.json: 끈 설정 options.${option} — ${LIST}에 없다.`);
    }
    const list = ["options.typeAware", "options.denyWarnings"].map((rule) => ({
      file: ".oxlintrc.json",
      rule,
      reason: "표본",
    }));
    expect(check(repo({}, { config, list }))).toEqual({ status: 0, output: "" });
  });

  it("코드에서 사라진 목록 항목은 목록에서 지우라고 알린다", () => {
    const { status, output } = check(repo({}, { list: [{ file: "src/a.ts", rule: RULE, reason: "옛 이유" }] }));

    expect(status).toBe(1);
    expect(output).toContain(`${LIST}: src/a.ts의 ${RULE} (이유: "옛 이유") — 코드에 이 예외가 없다.`);
    expect(output).not.toContain("사용자에게");
  });

  it("목록 항목에 파일·규칙·이유 가운데 하나가 빠지면 실패한다", () => {
    const { status, output } = check(repo({}, { list: [{ file: "src/a.ts", rule: RULE }] }));

    expect(status).toBe(1);
    expect(output).toContain(`${LIST}: 목록은 { "file": 파일, "rule": 규칙, "reason": 이유 } 항목의 배열로 둔다.`);
  });
});
