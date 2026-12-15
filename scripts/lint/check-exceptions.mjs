#!/usr/bin/env node
// oxlint 규칙으로 두면 파일 첫 줄의 끄기 주석 하나가 이 검사까지 끈다.
import { execFileSync } from "node:child_process";
import { lstatSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const SELF = relative(ROOT, fileURLToPath(import.meta.url));
const LIST = "scripts/lint/exceptions.json";
const CONFIG = ".oxlintrc.json";
const CODE_FILE = /\.[cm]?[jt]sx?$/u;
// oxlint는 eslint-disable도 받고, 주석 첫머리의 지시어만 읽는다
const DIRECTIVE = /(?:\/\/|\/\*)[\s*]*((?:oxlint|eslint)-disable[^\n]*)/gu;
const DIRECTIVE_PARTS = /^\S+\s*(.*?)(?:\s+--\s+(.*))?$/u;
const KNIP_TAG = /@public(?![A-Za-z0-9_])([^\n]*)/gu;

const lineOf = (text, index) => text.slice(0, index).split("\n").length;
const commentBody = (rest) => rest.replace(/\*\/.*$/u, "").trim();

// --print-config는 "off"를 "allow"로 바꿔 낸다
const isOff = (level) => ["off", "allow", 0].includes(Array.isArray(level) ? level[0] : level);

// 폴더를 가리키는 링크(worktree의 node_modules 등)는 읽으면 EISDIR로 죽는다
function isPlainFile(file) {
  const stat = lstatSync(join(ROOT, file), { throwIfNoEntry: false });
  return stat !== undefined && stat.isFile();
}

function codeFiles() {
  const listed = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], {
    cwd: ROOT,
    encoding: "utf8",
  });
  return [...new Set(listed.split("\0"))].filter((file) => CODE_FILE.test(file) && file !== SELF && isPlainFile(file));
}

function codeExceptions(file) {
  const text = readFileSync(join(ROOT, file), "utf8");
  const comments = [...text.matchAll(DIRECTIVE)].map((match) => {
    const shown = commentBody(match[1]);
    const [, rule = "", reason = ""] = DIRECTIVE_PARTS.exec(shown) ?? [];
    return { at: `${file}:${lineOf(text, match.index)}`, file, rule, reason, shown };
  });
  const knip = [...text.matchAll(KNIP_TAG)].map((match) => ({
    at: `${file}:${lineOf(text, match.index)}`,
    file,
    rule: "knip",
    reason: commentBody(match[1]),
    shown: commentBody(match[0]),
  }));
  return [...comments, ...knip];
}

// 규칙 목록에서 !로 뺀 로컬 CSS 파일(!./calendar.css)도 새 CSS 파일을 막는 규칙의 예외다
const ALLOWED_LOCAL_CSS = /^!\.\.?\/.*\.css$/u;

const importGroups = (level) =>
  (Array.isArray(level) ? (level[1]?.patterns ?? []) : []).flatMap((pattern) => pattern.group ?? []);

function configExceptions() {
  const printed = execFileSync(join(ROOT, "node_modules/.bin/oxlint"), ["--print-config"], {
    cwd: ROOT,
    encoding: "utf8",
  });
  const config = JSON.parse(printed);
  const overrides = config.overrides ?? [];
  const categories = Object.entries(config.categories ?? {}).map(([name, level]) => [`categories.${name}`, level]);
  const rules = [config.rules ?? {}, ...overrides.map((override) => override.rules ?? {})];
  const off = [...categories, ...rules.flatMap((entries) => Object.entries(entries))]
    .filter(([, level]) => isOff(level))
    .map(([rule]) => ({ file: CONFIG, rule, shown: rule }));
  const excluded = overrides.flatMap((override) =>
    (override.excludeFiles ?? []).flatMap((file) =>
      Object.keys(override.rules ?? {}).map((rule) => ({ file, rule, shown: `excludeFiles ${file} (${rule})` })),
    ),
  );
  const ignored = (config.ignorePatterns ?? []).map((file) => ({
    file,
    rule: "ignorePatterns",
    shown: `ignorePatterns ${file}`,
  }));
  const allowedCss = overrides
    .flatMap((override) => importGroups(override.rules?.["no-restricted-imports"]))
    .filter((pattern) => ALLOWED_LOCAL_CSS.test(pattern))
    .map((pattern) => ({
      file: pattern.slice(1),
      rule: "no-restricted-imports",
      shown: `no-restricted-imports ${pattern}`,
    }));
  return [...off, ...excluded, ...ignored, ...allowedCss].map((exception) => ({ at: CONFIG, ...exception }));
}

const unused = JSON.parse(readFileSync(join(ROOT, LIST), "utf8"));
const unlisted = [...codeFiles().flatMap(codeExceptions), ...configExceptions()].filter((exception) => {
  const index = unused.findIndex(
    (entry) =>
      entry.file === exception.file &&
      entry.rule === exception.rule &&
      (exception.reason === undefined || entry.reason === exception.reason),
  );
  if (index !== -1) unused.splice(index, 1);
  return index === -1;
});

for (const { at, shown } of unlisted) console.error(`${at}: ${shown}`);
if (unlisted.length > 0) {
  console.error(`예외 대신 규칙이 가리킨 코드를 고치고, 꼭 필요하면 사용자에게 물어 허락받은 뒤 ${LIST}에 올린다.`);
}
for (const { file, rule, reason } of unused) console.error(`${LIST}: ${file} ${rule} -- ${reason}`);
if (unused.length > 0) console.error("코드에 없는 목록 항목은 지우거나 이유를 주석과 똑같이 고친다.");
process.exitCode = unlisted.length + unused.length > 0 ? 1 : 0;
