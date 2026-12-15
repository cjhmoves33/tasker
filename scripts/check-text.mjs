#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { lstatSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const SELF = "scripts/check-text.mjs";
const MD_PLACES = ["AGENTS.md", "GLOSSARY.md", "docs/adr/*.md", "docs/agents/*.md", ".claude/skills/*/SKILL.md"];
export const AGENTS_LIMIT = 1700;
export const COMMENT_BASELINE = 46;

const MD_FILE = /\.(?:md|mdx|markdown)$/iu;
const APP_CODE = /^src\/.*\.tsx?$/u;
const COMMENT_LINE = /^\s*(?:\/\/|\/\*|\*)/u;
const ASTRYX_BLOCK = /<!-- ASTRYX:START -->[\s\S]*?<!-- ASTRYX:END -->/u;
const placeMatchers = MD_PLACES.map(
  (place) => new RegExp(`^${place.replace(/[.+?^${}()|[\]\\]/gu, "\\$&").replaceAll("*", "[^/]*")}$`, "u"),
);

const commentLines = (text) => text.split("\n").filter((line) => COMMENT_LINE.test(line)).length;

function listFiles(root) {
  const listed = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], {
    cwd: root,
    encoding: "utf8",
  });
  return [...new Set(listed.split("\0"))].filter((file) => {
    const stat = file === "" ? undefined : lstatSync(join(root, file), { throwIfNoEntry: false });
    return stat !== undefined && stat.isFile();
  });
}

export function textProblems(root) {
  const files = listFiles(root);
  const read = (file) => readFileSync(join(root, file), "utf8");
  const problems = files
    .filter((file) => MD_FILE.test(file) && !placeMatchers.some((place) => place.test(file)))
    .map(
      (file) =>
        `${file}: 내용은 ADR·마일스톤·이슈·테스트로 옮기고, md로만 둘 수 있으면 사용자에게 물은 뒤 ${SELF}의 MD_PLACES에 자리를 더하세요.`,
    );

  const agents = files.includes("AGENTS.md") ? read("AGENTS.md").replace(ASTRYX_BLOCK, "") : "";
  const agentsLength = [...agents.replace(/\s/gu, "")].length;
  if (agentsLength > AGENTS_LIMIT) {
    problems.push(`AGENTS.md를 공백 빼고 ${AGENTS_LIMIT}자 이하로 줄이세요(지금 ${agentsLength}자, Astryx 블록 제외).`);
  }

  const comments = files
    .filter((file) => APP_CODE.test(file))
    .map(read)
    .filter((text) => !text.slice(0, 300).includes("@generated"))
    .reduce((sum, text) => sum + commentLines(text), 0);
  if (comments > COMMENT_BASELINE) {
    problems.push(
      `앱 코드 주석 줄(지금 ${comments}줄)을 ${COMMENT_BASELINE}줄 이하로 줄이거나, 꼭 둘 주석이면 사용자에게 물은 뒤 ${SELF}의 COMMENT_BASELINE을 ${comments}로 올리세요.`,
    );
  }
  if (comments < COMMENT_BASELINE) {
    problems.push(`앱 코드 주석 줄이 ${comments}줄로 줄었으니 ${SELF}의 COMMENT_BASELINE을 ${comments}로 낮추세요.`);
  }
  return problems;
}

if (import.meta.main) {
  const problems = textProblems(resolve(dirname(fileURLToPath(import.meta.url)), ".."));
  for (const problem of problems) console.error(problem);
  process.exitCode = problems.length > 0 ? 1 : 0;
}
