#!/usr/bin/env node
// lint 예외가 목록(scripts/lint/exceptions.json)에 올린 것뿐인지 본다. pnpm lint가 oxlint 뒤에 부른다.
// 예외는 셋이다: oxlint를 끄는 주석, .oxlintrc.json에서 끈 규칙·범주·설정, knip이 보지 않게 하는 @public 태그.
// oxlint 안의 규칙으로 두지 않는다. 파일 첫 줄의 `oxlint-disable` 주석 하나가 그 규칙까지 끈다.
import { execFileSync } from "node:child_process";
import { existsSync, lstatSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const SELF = relative(ROOT, fileURLToPath(import.meta.url));
const LIST = "scripts/lint/exceptions.json";
const CONFIG = ".oxlintrc.json";
const PLUGIN = "scripts/lint/tasker.mjs";
const CODE_FILE = /\.[cm]?[jt]sx?$/u;
// oxlint는 eslint-disable 주석도 예외로 받는다. 주석 첫머리의 지시어만 예외가 되는 것도 oxlint와 같다.
const DIRECTIVE = /(?:\/\/|\/\*)[\s*]*(?:oxlint|eslint)-disable/gu;
const NEXT_LINE = /^(?:\/\/|\/\*)\s*oxlint-disable-next-line\s+([\w@][\w@/-]*)\s+--\s+(\S[^\n]*?)\s*(?:\*\/)?$/u;
// knip 6은 export 바로 위의 블록 주석과 제 줄에 선 `//` 주석에서, 글 어디에 있든 @public·@beta·@alias를 태그로 읽고
// 그 export를 보고하지 않는다. 문자열 안의 글자도 함께 찾아, 받는 꼴 하나 말고는 모두 꼴 틀림으로 본다.
const KNIP_TAG = /@(?:public|beta|alias)(?![A-Za-z0-9_])/gu;
const KNIP_LINE = /^\s*\/\*\*\s*@public\s+(\S.*?)\s*\*\/\s*$/u;
const EXPORT_GROUP = /^\s*export\s+(?:type\s+)?\{/u;
const COMMENT_FORM = "`// oxlint-disable-next-line <규칙 하나> -- <이유>`(JSX 안에서는 `{/* … */}`)";
const KNIP_FORM = "`/** @public <이유> */`";
// 꺼지면 규칙이 돌지 않거나(typeAware: 타입을 보는 규칙), "warn"으로 낮춘 규칙이 통과한다(denyWarnings)
const REQUIRED_OPTIONS = ["typeAware", "denyWarnings"];

/** 끈 규칙·범주의 값은 --print-config가 "off"를 "allow"로 바꿔 낸다. 배열이면 첫 칸이 세기다 */
function isOff(level) {
  const severity = Array.isArray(level) ? level[0] : level;
  return severity === "off" || severity === "allow" || severity === 0;
}

// 지운 파일과 심볼릭 링크는 건너뛴다. 디렉터리를 가리키는 링크(worktree의 node_modules 등)를 읽으면 EISDIR로 죽는다.
function isPlainFile(file) {
  const stat = lstatSync(join(ROOT, file), { throwIfNoEntry: false });
  return stat !== undefined && stat.isFile();
}

function gitFiles(...options) {
  const listed = execFileSync("git", ["ls-files", "-z", ...options], { cwd: ROOT, encoding: "utf8" });
  return [...new Set(listed.split("\0"))].filter((file) => file !== "");
}

/**
 * oxlint는 어느 폴더의 .eslintignore든, git이 무시하는 파일이면 추적 중이어도 말없이 건너뛴다. 하위 .oxlintrc.json처럼
 * 예외 목록을 거치지 않고 규칙을 끄는 길이다. .eslintignore는 git이 무시하게 해 두어도 찾도록 폴더마다 본다.
 */
function ignoreProblems(files, setup) {
  const fix = `oxlint가 보지 않을 파일은 ${CONFIG}의 ignorePatterns에만 둔다.`;
  const dirs = new Set(["."]);
  for (const file of files) {
    for (let dir = dirname(file); dir !== "." && !dirs.has(dir); dir = dirname(dir)) dirs.add(dir);
  }
  for (const dir of dirs) {
    const file = join(dir, ".eslintignore");
    if (existsSync(join(ROOT, file))) {
      setup.push(`${file}: oxlint는 .eslintignore에 적은 파일을 말없이 건너뛴다. 이 파일을 지운다. ${fix}`);
    }
  }
  for (const file of gitFiles("--cached", "--ignored", "--exclude-standard")) {
    setup.push(
      `${file}: git이 추적하는 파일인데 .gitignore(또는 .git/info/exclude)에 걸려 oxlint가 말없이 건너뛴다. 그 줄을 지운다. ${fix}`,
    );
  }
}

/** start에서 시작한 주석의 글: `//`면 줄 끝까지, 블록 주석이면 닫히는 곳까지 */
function commentAt(text, start) {
  const isLine = text.startsWith("//", start);
  const close = text.indexOf(isLine ? "\n" : "*/", start);
  if (close === -1) return text.slice(start);
  return text.slice(start, isLine ? close : close + 2);
}

function commentExceptions(file, text, found, problems) {
  for (const { index } of text.matchAll(DIRECTIVE)) {
    const at = `${file}:${text.slice(0, index).split("\n").length}`;
    const form = NEXT_LINE.exec(commentAt(text, index));
    if (form === null) {
      problems.push(
        `${at}: lint 예외 주석은 ${COMMENT_FORM} 꼴로만 단다. 파일 전체·같은 줄(-line)·여러 규칙·이유 없는 꼴과 eslint-disable은 쓰지 않는다.`,
      );
      continue;
    }
    found.push({ at, kind: "예외 주석", file, rule: form[1], reason: form[2] });
  }
}

function knipExceptions(file, text, found, problems) {
  const lines = text.split("\n");
  for (const { index } of text.matchAll(KNIP_TAG)) {
    const row = text.slice(0, index).split("\n").length - 1;
    const at = `${file}:${row + 1}`;
    const form = KNIP_LINE.exec(lines[row]);
    const tags = [...lines[row].matchAll(KNIP_TAG)].length;
    const next = lines.slice(row + 1).find((rest) => rest.trim() !== "");
    if (form === null || tags !== 1 || (next !== undefined && EXPORT_GROUP.test(next))) {
      problems.push(
        `${at}: knip은 export 위 주석의 @public·@beta·@alias를 어디에 쓰든 읽고 그 export를 보고하지 않는다. ` +
          `knip 예외는 묶음(export { … }) 위가 아니라 그 이름 바로 위 한 줄에 ${KNIP_FORM}로만 단다. ` +
          "@beta·@alias, 이유 없는 @public, 설명 글이나 `//`·`/* */` 주석 안의 @public은 쓰지 않는다. " +
          '문자열에 이 글자를 넣어야 하면 "@" + "public"처럼 나눠 적는다.',
      );
      continue;
    }
    found.push({ at, kind: "knip 예외", file, rule: "knip", reason: form[1] });
  }
}

/** 이 저장소의 규칙(tasker/…)은 루트 rules에서 모두 켠다. 루트 rules에서 끄거나 지운 JS 플러그인 규칙은 --print-config에 나오지 않는다 */
async function pluginRules() {
  if (!existsSync(join(ROOT, PLUGIN))) return [];
  const { default: plugin } = await import(pathToFileURL(join(ROOT, PLUGIN)).href);
  return Object.keys(plugin.rules).map((name) => `${plugin.meta.name}/${name}`);
}

/** 하위 폴더의 oxlint 설정은 pnpm lint가 --disable-nested-config로 읽지 않는다. 루트 설정은 extends까지 합쳐 읽는다 */
async function configExceptions(found, setup) {
  const printed = execFileSync(join(ROOT, "node_modules/.bin/oxlint"), ["--print-config"], {
    cwd: ROOT,
    encoding: "utf8",
  });
  const config = JSON.parse(printed);
  const add = (rule) => found.push({ at: CONFIG, kind: "끈 규칙", file: CONFIG, rule });
  for (const [category, level] of Object.entries(config.categories ?? {})) {
    if (isOff(level)) add(`categories.${category}`);
  }
  const overrides = (config.overrides ?? []).map((override) => override.rules ?? {});
  for (const rules of [config.rules ?? {}, ...overrides]) {
    for (const [rule, level] of Object.entries(rules)) {
      if (isOff(level)) add(rule);
    }
  }
  for (const rule of await pluginRules()) {
    if (config.rules?.[rule] !== undefined) continue;
    if (overrides.some((rules) => rules[rule] !== undefined && !isOff(rules[rule]))) {
      setup.push(
        `${CONFIG}: ${rule}을 overrides에서만 켰다. ${PLUGIN}의 규칙은 루트 rules에서 켜고, 일부 파일만 볼 규칙은 규칙 안에서 context.filename으로 거른다.`,
      );
    } else {
      add(rule);
    }
  }
  for (const option of REQUIRED_OPTIONS) {
    if (config.options?.[option] !== true) {
      found.push({ at: CONFIG, kind: "끈 설정", file: CONFIG, rule: `options.${option}` });
    }
  }
}

function readList() {
  const list = JSON.parse(readFileSync(join(ROOT, LIST), "utf8"));
  const isEntry = (entry) =>
    typeof entry === "object" &&
    entry !== null &&
    Object.keys(entry).toSorted().join() === "file,reason,rule" &&
    [entry.file, entry.rule, entry.reason].every((value) => typeof value === "string" && value.trim() !== "");
  return Array.isArray(list) && list.every(isEntry) ? list : null;
}

async function main() {
  const list = readList();
  if (list === null) {
    console.error(
      `${LIST}: 목록은 { "file": 파일, "rule": 규칙, "reason": 이유 } 항목의 배열로 둔다. 셋 다 비우지 않는다.`,
    );
    return 1;
  }
  const found = [];
  const problems = [];
  const setup = [];
  const files = gitFiles("--cached", "--others", "--exclude-standard");
  for (const file of files.filter((name) => CODE_FILE.test(name) && name !== SELF && isPlainFile(name))) {
    const text = readFileSync(join(ROOT, file), "utf8");
    commentExceptions(file, text, found, problems);
    knipExceptions(file, text, found, problems);
  }
  ignoreProblems(files, setup);
  await configExceptions(found, setup);

  const unused = [...list];
  for (const exception of found) {
    const index = unused.findIndex(
      (entry) =>
        entry.file === exception.file &&
        entry.rule === exception.rule &&
        (exception.reason === undefined || entry.reason === exception.reason),
    );
    if (index === -1) {
      const reason = exception.reason === undefined ? "" : ` (이유: "${exception.reason}")`;
      problems.push(`${exception.at}: ${exception.kind} ${exception.rule}${reason} — ${LIST}에 없다.`);
    } else {
      unused.splice(index, 1);
    }
  }
  const stale = unused.map(
    (entry) =>
      `${LIST}: ${entry.file}의 ${entry.rule} (이유: "${entry.reason}") — 코드에 이 예외가 없다. 예외를 지웠으면 목록에서도 지우고, 주석의 이유를 고쳤으면 목록의 이유도 똑같이 고친다.`,
  );
  if (setup.length === 0 && problems.length === 0 && stale.length === 0) return 0;

  for (const problem of [...setup, ...problems, ...stale]) console.error(problem);
  if (problems.length > 0) {
    console.error(
      `\nlint 예외 ${problems.length}곳이 목록에 없거나 꼴이 틀렸다. 예외를 달거나 규칙을 끄지 말고 규칙이 가리킨 코드를 고친다` +
        '(oxlint 규칙 설명: https://oxc.rs/docs/guide/usage/linter/rules, knip은 AGENTS.md "막는 장치" 표).\n' +
        "꼭 필요하면 멈추고 사용자에게 규칙·자리·이유를 말해 묻는다. 허락받으면 그 줄 위에 " +
        `${COMMENT_FORM}나 ${KNIP_FORM}를 달거나 ${CONFIG}에서 규칙을 끄고, ${LIST}에 { "file", "rule", "reason" }을 더한다. ` +
        '주석의 이유와 목록의 이유는 똑같이 쓰고(knip 예외의 rule은 "knip"), 줄 번호는 넣지 않는다. 목록은 PR diff에서 사람이 본다.',
    );
  }
  return 1;
}

process.exitCode = await main();
