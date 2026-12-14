#!/usr/bin/env node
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
const RECORDS = [
  /^\.scratch\//u,
  /^docs\/(adr|research)\//u,
  /^docs\/spec-v[123]\.md$/u,
  /^docs\/walkthrough(-v2)?\.html$/u,
];

function readRules(text) {
  const rules = [];
  let current = null;
  for (const [index, line] of text.split("\n").entries()) {
    const head = TERM_LINE.exec(line);
    if (head) current = { term: head[1], line: index + 1 };
    if (!PHRASE_LINE.test(line)) continue;
    const phrases = [...line.matchAll(CODE_SPAN)].map((match) => match[1]);
    if (current === null || phrases.length === 0) {
      return {
        problem: `${GLOSSARY_PATH}:${index + 1}: _검사_ 줄은 \`**용어**:\` 줄 아래에 두고 구절을 백틱으로 적는다.`,
      };
    }
    rules.push({ ...current, phrases });
  }
  if (rules.length === 0)
    return { problem: `${GLOSSARY_PATH}: _검사_ 줄을 하나도 찾지 못했으니 용어 아래에 되살린다.` };
  return { rules };
}

// 폴더를 가리키는 링크(worktree의 node_modules 등)는 읽으면 EISDIR로 죽는다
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
    console.error(`${at}: "${phrase}" → ${rule.term}(${GLOSSARY_PATH}:${rule.line})`);
  }
  console.error("구절을 용어집의 용어로 고치거나, 뜻이 다르면 구절이 남지 않게 문장을 바꾼다.");
  return 1;
}

process.exitCode = main();
