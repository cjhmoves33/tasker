import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

const HERE = dirname(fileURLToPath(import.meta.url));
const OXLINT = resolve(HERE, "../../node_modules/.bin/oxlint");

let roots = [];

afterEach(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true });
  roots = [];
});

function commentProblems(...comments) {
  const root = mkdtempSync(join(tmpdir(), "tasker-lint-"));
  roots.push(root);
  const config = join(root, ".oxlintrc.json");
  const file = join(root, "a.ts");
  writeFileSync(
    config,
    JSON.stringify({
      jsPlugins: [join(HERE, "tasker.mjs")],
      categories: { correctness: "off" },
      rules: { "tasker/no-history-comments": "error" },
    }),
  );
  writeFileSync(file, comments.map((comment, i) => `// ${comment}\nexport const v${i} = ${i};\n`).join(""));
  const result = spawnSync(OXLINT, ["-c", config, "--disable-nested-config", "--format", "json", file], {
    encoding: "utf8",
  });
  return JSON.parse(result.stdout).diagnostics.map((d) => d.message);
}

describe("주석의 작업 이력 검사", () => {
  it("바깥 라이브러리의 이슈나 명세를 번호로 적으면 막고, 전체 URL로 적으라고 알린다", () => {
    const problems = commentProblems("FullCalendar 이슈 #7412: 막대가 사라진다", "RFC 5545 명세 3.8.5의 RDATE");

    expect(problems).toHaveLength(2);
    for (const problem of problems) expect(problem).toContain("바깥 라이브러리의 이슈나 명세는 전체 URL로 적는다");
  });

  it("바깥 근거를 전체 URL로 적은 주석은 통과한다", () => {
    expect(
      commentProblems(
        "https://github.com/fullcalendar/fullcalendar/issues/7412 막대가 사라진다",
        "https://www.rfc-editor.org/rfc/rfc5545#section-3.8.5 RDATE",
      ),
    ).toEqual([]);
  });
});
