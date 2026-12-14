import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { AGENTS_LIMIT, COMMENT_BASELINE, textProblems } from "./check-text.mjs";

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), "check-text.mjs");
const REPO = resolve(dirname(SCRIPT), "..");
const ASTRYX_BLOCK = `<!-- ASTRYX:START -->\n${"Astryx 안내 ".repeat(AGENTS_LIMIT)}\n<!-- ASTRYX:END -->`;

const commented = (lines) => `${"// 주석\n".repeat(lines)}export const a = 1; // 줄 끝 주석은 세지 않는다\n`;

let roots = [];

afterEach(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true });
  roots = [];
});

function repo(files) {
  const root = mkdtempSync(join(tmpdir(), "check-text-"));
  roots.push(root);
  const base = { "AGENTS.md": "# 안내\n", "src/a.ts": commented(COMMENT_BASELINE) };
  for (const [file, content] of Object.entries({ ...base, ...files })) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), content);
  }
  execFileSync("git", ["init", "-q"], { cwd: root });
  return root;
}

describe("md 자리·AGENTS.md 길이·주석 줄 수 검사", () => {
  it("지금 저장소는 통과한다", () => {
    expect(textProblems(REPO)).toEqual([]);
  });

  it("md는 정한 자리에만 둘 수 있고, 자리 밖의 md는 파일마다 알린다", () => {
    const root = repo({
      "GLOSSARY.md": "용어\n",
      "docs/adr/0001-a.md": "결정\n",
      "docs/agents/a.md": "설정\n",
      ".claude/skills/a/SKILL.md": "스킬\n",
      "README.md": "소개\n",
      "docs/notes.md": "메모\n",
      "docs/adr/old/0001-a.md": "옛 결정\n",
      ".claude/skills/a/guide.md": "안내\n",
      "src/NOTES.MD": "메모\n",
      ".gitignore": "out/\n",
      "out/a.md": "만든 파일\n",
    });

    const files = textProblems(root).map((problem) => problem.split(": ")[0]);

    expect(files.toSorted()).toEqual(
      [".claude/skills/a/guide.md", "README.md", "docs/adr/old/0001-a.md", "docs/notes.md", "src/NOTES.MD"].toSorted(),
    );
  });

  it("AGENTS.md는 공백과 Astryx 블록을 빼고 센 글자 수가 상한을 넘으면 실패한다", () => {
    const atLimit = `${"가".repeat(AGENTS_LIMIT)} \n\t \n${ASTRYX_BLOCK}\n`;

    expect(textProblems(repo({ "AGENTS.md": atLimit }))).toEqual([]);
    expect(textProblems(repo({ "AGENTS.md": `나${atLimit}` }))).toEqual([
      `AGENTS.md를 공백 빼고 ${AGENTS_LIMIT}자 이하로 줄이세요(지금 ${AGENTS_LIMIT + 1}자, Astryx 블록 제외).`,
    ]);
  });

  it("앱 코드 주석 줄이 기준값보다 많으면 실패한다", () => {
    const root = repo({ "src/b.tsx": "/**\n * 설명\n */\nexport const b = 2;\n" });

    expect(textProblems(root)).toEqual([
      expect.stringContaining(`COMMENT_BASELINE을 ${COMMENT_BASELINE + 3}로 올리세요`),
    ]);
  });

  it("앱 코드 주석 줄이 기준값보다 줄었는데 기준값을 낮추지 않으면 실패한다", () => {
    const root = repo({ "src/a.ts": commented(COMMENT_BASELINE - 2) });

    expect(textProblems(root)).toEqual([
      expect.stringContaining(`COMMENT_BASELINE을 ${COMMENT_BASELINE - 2}로 낮추세요`),
    ]);
  });

  it("src 밖의 파일과 ts가 아닌 파일의 주석은 세지 않는다", () => {
    const root = repo({ "scripts/a.ts": commented(5), "src/a.mjs": commented(5), "src/a.css": "/* 모양 */\n" });

    expect(textProblems(root)).toEqual([]);
  });

  it("명령으로 돌리면 어긴 것을 오류 출력에 적고 1로 끝난다", () => {
    const root = repo({ "docs/notes.md": "메모\n" });
    mkdirSync(join(root, "scripts"));
    copyFileSync(SCRIPT, join(root, "scripts/check-text.mjs"));

    const result = spawnSync(process.execPath, [join(root, "scripts/check-text.mjs")], { cwd: root, encoding: "utf8" });

    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/^docs\/notes\.md: /u);
  });
});
