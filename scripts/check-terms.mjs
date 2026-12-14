#!/usr/bin/env node
// 정한 용어 대신 이미 바로잡은 말을 다시 쓴 곳을 찾는다. pnpm check가 부른다.
// 구절은 용어 문서에서 용어(`**용어**:` 줄) 아래 `_검사_:` 줄에 백틱으로 적은 것을 읽는다.
// 구절이 하나도 없으면 실패한다. 형식이 바뀌어 아무것도 검사하지 않은 채 통과하지 않게 하려는 것이다.
import { execFileSync } from "node:child_process";
import { lstatSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const GLOSSARY_PATH = "GLOSSARY.md";
const TERM_LINE = /^\*\*(.+)\*\*:\s*$/u;
const PHRASE_LINE = /^_검사_:/u;
const LISTING_LINE = /^_(Avoid|검사)_:/u;
const CODE_SPAN = /`([^`]+)`/gu;
// 기록이라 고치지 않는 글: 점검·티켓 기록, ADR, 조사, 끝난 버전(v1~v3)의 명세와 기능 테스트 보고서.
// 새 버전의 명세와 보고서는 검사한다. 버전을 마무리하면 그 파일 이름을 여기에 더할 수 있다.
const RECORDS = [
  /^\.scratch\//u,
  /^docs\/(adr|research)\//u,
  /^docs\/spec-v[123]\.md$/u,
  /^docs\/walkthrough(-v2)?\.html$/u,
];

/**
 * 용어마다 검사할 구절을 읽는다. 형식이 어긋나면 그 까닭을 돌려준다.
 * @param {string} text
 * @returns {{ rules: { term: string, line: number, definition: string, phrases: string[] }[] } | { problem: string }}
 */
function readRules(text) {
  const rules = [];
  let current = null;
  const lines = text.split("\n");
  for (const [index, line] of lines.entries()) {
    const head = TERM_LINE.exec(line);
    if (head) {
      current = { term: head[1], line: index + 1, definition: "" };
      continue;
    }
    if (!PHRASE_LINE.test(line)) {
      if (current !== null && current.definition === "") current.definition = line.trim();
      continue;
    }
    const phrases = [...line.matchAll(CODE_SPAN)].map((match) => match[1]);
    if (current === null || phrases.length === 0) {
      return {
        problem: `${GLOSSARY_PATH}:${index + 1}: _검사_ 줄은 \`**용어**:\` 줄 아래에 두고 구절을 백틱으로 적는다(\`_검사_: \`구절\`, \`구절\`\`).`,
      };
    }
    rules.push({ ...current, phrases });
  }
  if (rules.length === 0) {
    return {
      problem: `${GLOSSARY_PATH}에서 _검사_ 줄을 하나도 찾지 못했다. 용어 아래 \`_검사_: \`구절\`\` 꼴로 적는다. 이 줄을 지웠거나 형식을 바꿨으면 되살린다.`,
    };
  }
  return { rules };
}

// 지운 파일과 심볼릭 링크는 건너뛴다. 디렉터리를 가리키는 링크(worktree의 node_modules 등)를 읽으면 EISDIR로 죽는다.
function isPlainFile(file) {
  const stat = lstatSync(join(ROOT, file), { throwIfNoEntry: false });
  return stat !== undefined && stat.isFile();
}

function listFiles() {
  const listed = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], {
    cwd: ROOT,
    encoding: "utf8",
  });
  return [...new Set(listed.split("\0"))].filter(
    (file) => file !== "" && !RECORDS.some((record) => record.test(file)) && isPlainFile(file),
  );
}

function main() {
  const read = readRules(readFileSync(join(ROOT, GLOSSARY_PATH), "utf8"));
  if ("problem" in read) {
    console.error(read.problem);
    return 1;
  }
  const misuses = [];
  for (const file of listFiles()) {
    const bytes = readFileSync(join(ROOT, file));
    if (bytes.includes(0)) continue;
    for (const [index, line] of bytes.toString("utf8").split("\n").entries()) {
      if (file === GLOSSARY_PATH && LISTING_LINE.test(line)) continue;
      for (const rule of read.rules) {
        for (const phrase of rule.phrases) {
          if (line.includes(phrase)) misuses.push({ at: `${file}:${index + 1}`, phrase, rule });
        }
      }
    }
  }
  if (misuses.length === 0) return 0;
  for (const { at, phrase, rule } of misuses) {
    console.error(`${at}: "${phrase}" — 용어집 "${rule.term}"(${GLOSSARY_PATH}:${rule.line})`);
  }
  console.error(`\n용어집과 다른 말 ${misuses.length}곳. 걸린 용어의 뜻:`);
  for (const rule of new Set(misuses.map((misuse) => misuse.rule))) {
    console.error(`- ${rule.term}(${GLOSSARY_PATH}:${rule.line}): ${rule.definition}`);
  }
  console.error(
    "구절이 그 용어의 뜻이면 용어 이름으로 고친다. 다른 뜻이면 용어집에서 그 뜻의 용어를 찾아 그 이름으로 쓰고, " +
      "맞는 용어가 없으면 이 구절이 남지 않게 문장을 바꾼다.\n" +
      `사용자가 새로 바로잡은 말은 ${GLOSSARY_PATH}에서 그 용어의 _Avoid_에 더하고, 그 잘못을 글자 그대로 잡는 짧은 구절을 _검사_ 줄에 백틱으로 더한다.`,
  );
  return 1;
}

process.exitCode = main();
