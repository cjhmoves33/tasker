#!/usr/bin/env node
// PreToolUse(Bash) hook: 샌드박스 예외 명령(settings의 sandbox.excludedCommands)을 단독으로 쓰지 않은 호출을 돌리기 전에 막는다.
// 예외는 호출의 모든 명령이 항목에 맞을 때만 듣는다. cd, 백틱이나 $(, fd 복제(2>&1) 말고의 리다이렉트(heredoc 포함)가 있어도
// 샌드박스 안에서 돈다(settings 스키마의 excludedCommands 설명). 그러면 Electron이 뜨지 못하고 gh는 인증서 확인에 실패해
// 원인을 알기 어려운 오류가 난다. 앞에 붙인 환경 변수도 항목에 맞지 않게 만든다.
// dangerouslyDisableSandbox로 일부러 샌드박스 밖에서 돌리는 호출은 막지 않지만, 데이터 폴더를 정하지 않은 앱 실행(pnpm dev 등)은 언제나 막는다.
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const ENV_PREFIX = /^(?:[A-Za-z_][A-Za-z0-9_]*=(?:'[^']*'|"[^"]*"|\S*)\s+)+/;
const FD_DUPLICATION = /^\d*[<>]&(?:\d+|-)/;
const APP_DATA_DIR = "TASKER_DATA_DIR=";
const WORD = /(?:"[^"]*"|'[^']*'|\\.|[^\s"'\\])+/g;
const WRAPPERS = new Set(["nohup", "env", "exec", "command", "time"]);
const SHELLS = new Set(["sh", "bash", "zsh", "dash"]);
const PACKAGE_MANAGERS = new Set(["pnpm", "npm", "yarn"]);
// 값을 받는 패키지 관리자 옵션(pnpm -C <폴더> dev)
const VALUE_OPTIONS = new Set(["-C", "--dir", "--prefix", "--cwd", "--filter", "-F"]);
const INFO_ONLY = new Set(["--version", "-v", "--help", "-h"]);
// 순서대로 견준다: \로 막은 글자, 작은따옴표, $(, here-string, heredoc 표시, 주석, 나머지 한 글자
const TOKEN =
  /\\[\s\S]|'[^']*'?|\$\(|<<<|<<(?<dash>-?)[ \t]*(?<mark>(?:'[^'\n]*'|"[^"\n]*"|\\.|[^\s'"\\;&|<>()`])+)|(?<![^\s;&|()])#[^\n]*|[\s\S]/y;

/** heredoc 본문들이 start에서 시작할 때 마지막 표시 줄의 끝. 끝나지 않는 본문이 있으면 null */
function heredocsEnd(command, start, heredocs) {
  let at = start;
  for (const { mark, dash } of heredocs) {
    for (;;) {
      if (at >= command.length) return null;
      const newline = command.indexOf("\n", at);
      const end = newline === -1 ? command.length : newline;
      const line = command.slice(at, end);
      at = end + 1;
      if ((dash ? line.replace(/^\t+/, "") : line) === mark) break;
    }
  }
  return at - 1;
}

export function withoutHeredocsAndComments(command) {
  let kept = "";
  let heredocs = [];
  const closers = [];
  for (let at = 0; at < command.length;) {
    TOKEN.lastIndex = at;
    const match = TOKEN.exec(command);
    const quoted = closers.at(-1) === '"';
    const isSpecialInQuotes = /^(?:\\|\$\(|")/.test(match[0]);
    const token = quoted && !isSpecialInQuotes ? command[at] : match[0];
    at += token.length;
    if (token === closers.at(-1)) closers.pop();
    else if (token === '"') closers.push('"');
    else if (!quoted && token === "(") closers.push(")");
    else if (token === "$(") closers.push(")");
    else if (!quoted && match.groups.mark !== undefined) {
      heredocs.push({ mark: match.groups.mark.replace(/\\(.)|['"]/g, "$1"), dash: match.groups.dash === "-" });
    } else if (!quoted && token === "\n" && heredocs.length > 0) {
      at = heredocsEnd(command, at, heredocs) ?? at;
      heredocs = [];
      if (command[at] === "\n") at++;
    }
    kept += token.startsWith("#") ? "#" : token;
  }
  return kept;
}
const ungrouped = (part) => part.replace(/^(?:[({]\s*)+/, "").replace(/(?:\s*[)}])+$/, "");

/**
 * 셸 명령을 따옴표를 지키며 |, ||, &&, ;, &, 줄바꿈으로 나누고, 예외를 깨는 것(리다이렉트, 서브셸)을 모은다.
 * @param {string} command
 * @returns {{ parts: string[], breakers: Set<string> }}
 */
export function splitCommand(command) {
  const parts = [];
  const breakers = new Set();
  let current = "";
  /** @type {"'" | '"' | null} */
  let quote = null;
  const push = () => {
    const part = current.trim();
    if (part) parts.push(part);
    current = "";
  };

  for (let i = 0; i < command.length; i++) {
    const c = command[i];
    const next = command[i + 1];
    if (quote === "'") {
      if (c === "'") quote = null;
      current += c;
      continue;
    }
    if (c === "\\") {
      current += c + (next ?? "");
      i++;
      continue;
    }
    if (c === "$" && next === "(") {
      current += "$(";
      i++;
      continue;
    }
    if (quote === '"') {
      if (c === '"') quote = null;
      current += c;
      continue;
    }
    if (c === "'" || c === '"') {
      quote = c;
      current += c;
      continue;
    }
    if (c === "|" || c === ";" || c === "\n") {
      push();
      if ((c === "|" && (next === "|" || next === "&")) || (c === ";" && next === ";")) i++;
      continue;
    }
    if (c === "&") {
      if (next === ">") {
        breakers.add("리다이렉트");
        current += c;
        continue;
      }
      push();
      if (next === "&") i++;
      continue;
    }
    if (c === ">" || c === "<" || /\d/.test(c)) {
      const dup = FD_DUPLICATION.exec(command.slice(i));
      if (dup && (c !== "<" || dup[0].startsWith("<&"))) {
        current += dup[0];
        i += dup[0].length - 1;
        continue;
      }
      if (c === ">" || c === "<") {
        breakers.add(c === "<" && next === "<" ? "heredoc" : next === "(" ? "프로세스 치환" : "리다이렉트");
        current += c;
        if (next === "(") {
          current += next;
          i++;
        }
        continue;
      }
    }
    if (c === "(") {
      breakers.add("서브셸");
      current += c;
      continue;
    }
    current += c;
  }
  push();
  return { parts, breakers };
}

/**
 * Bash 권한 규칙 문법의 항목 하나에 명령 하나가 맞는가. `gh *`는 `gh`와 `gh <인자…>`, 별표가 없으면 그 명령 그대로다.
 * @param {string} pattern
 * @param {string} part
 */
function patternMatches(pattern, part) {
  const trimmed = pattern.trim();
  const hasArgs = trimmed.endsWith(" *");
  const body = hasArgs ? trimmed.slice(0, -2) : trimmed;
  const source = body.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*");
  return new RegExp(hasArgs ? `^${source}(?:\\s.*)?$` : `^${source}$`, "s").test(part);
}

/**
 * 예외 명령을 쓴 호출이 예외를 받지 못하면 그 명령과 이유를 돌려준다. 예외 명령이 없거나 단독이면 null.
 * @param {string} command
 * @param {string[]} patterns
 * @returns {{ command: string, reasons: string[] } | null}
 */
export function verdict(command, patterns) {
  const { parts: written, breakers } = splitCommand(withoutHeredocsAndComments(command));
  const parts = written.map(ungrouped);
  const matches = (part) => patterns.some((pattern) => patternMatches(pattern, part));
  const excludedAt = parts.findIndex((part) => matches(part.replace(ENV_PREFIX, "")));
  if (excludedAt === -1) return null;

  const reasons = [...breakers];
  // 셸이 치환하지 않는 작은따옴표 안이나 \ 뒤에 있어도 예외를 받지 못한다
  if (/`|\$\(/.test(command)) reasons.push("백틱이나 $(");
  if (parts.some((part) => ENV_PREFIX.test(part))) reasons.push("앞에 붙인 환경 변수");
  if (parts.some((part) => /^cd(?:\s|$)/.test(part))) reasons.push("cd");
  if (written.some((part) => part.startsWith("{"))) reasons.push("중괄호 묶음");
  const others = parts.filter((part) => part && !matches(part.replace(ENV_PREFIX, "")) && !/^cd(?:\s|$)/.test(part));
  if (others.length > 0) reasons.push(`예외가 아닌 명령(${others.map((part) => part.split(/\s+/)[0]).join(", ")})`);
  return reasons.length === 0 ? null : { command: written[excludedAt], reasons };
}

const unquote = (word) => word.replace(/^(["'])([\s\S]*)\1$/, "$2");
const baseName = (word) => unquote(word).split("/").at(-1);

function skipOptions(words) {
  let i = 0;
  while (i < words.length && words[i].startsWith("-")) i += VALUE_OPTIONS.has(words[i]) ? 2 : 1;
  return words.slice(i);
}

/** 앞에 붙인 환경 변수와 nohup·env·exec 같은 감싸는 명령을 벗긴다 */
function withoutWrappers(words) {
  let rest = words;
  for (;;) {
    if (/^[A-Za-z_]\w*=/.test(rest[0] ?? "")) rest = rest.slice(1);
    else if (WRAPPERS.has(rest[0])) rest = skipOptions(rest.slice(1));
    else return rest;
  }
}

function runsElectron([tool = "", ...args]) {
  const name = baseName(tool);
  if (name !== "electron" && name !== "electron-vite") return false;
  if (args.length > 0 && args.every((arg) => INFO_ONLY.has(arg))) return false;
  if (name === "electron") return true;
  const [subcommand] = args;
  return subcommand === undefined || subcommand === "dev" || subcommand === "preview" || subcommand.startsWith("-");
}

function startsApp(part) {
  const words = withoutWrappers(ungrouped(part).match(WORD) ?? []);
  const [first = "", ...args] = words;
  const name = baseName(first);
  if (SHELLS.has(name)) {
    const at = args.findIndex((arg) => /^-[a-z]*c[a-z]*$/.test(arg));
    return at !== -1 && at + 1 < args.length && launchesApp(unquote(args[at + 1]));
  }
  if (name === "npx" || name === "pnpx") return runsElectron(skipOptions(args));
  if (!PACKAGE_MANAGERS.has(name)) return runsElectron(words);
  let rest = skipOptions(args);
  if (rest[0] === "exec" || rest[0] === "dlx") return runsElectron(skipOptions(rest.slice(1)));
  if (rest[0] === "run" || rest[0] === "run-script") rest = skipOptions(rest.slice(1));
  return rest[0] === "dev" || (name !== "npm" && runsElectron(rest));
}

const launchesApp = (command) => splitCommand(withoutHeredocsAndComments(command)).parts.some(startsApp);

/**
 * 데이터 폴더를 정하지 않고 앱을 켜는 호출인가.
 * @param {string} command
 */
export function launchesAppWithoutDataDir(command) {
  return !command.includes(APP_DATA_DIR) && launchesApp(command);
}

/** 프로젝트·로컬·사용자 설정의 sandbox 값. 샌드박스를 끈 설정이 있으면 enabled가 false다 */
function sandboxSettings(projectDir) {
  const files = [
    join(homedir(), ".claude", "settings.json"),
    join(projectDir, ".claude", "settings.json"),
    join(projectDir, ".claude", "settings.local.json"),
  ];
  const patterns = [];
  let enabled = false;
  for (const file of files) {
    let sandbox;
    try {
      sandbox = JSON.parse(readFileSync(file, "utf8")).sandbox;
    } catch {
      continue;
    }
    if (!sandbox) continue;
    if (typeof sandbox.enabled === "boolean") enabled = sandbox.enabled;
    patterns.push(...(sandbox.excludedCommands ?? []));
  }
  return { enabled, patterns };
}

function main() {
  let input;
  try {
    input = JSON.parse(readFileSync(0, "utf8"));
  } catch {
    return 0;
  }
  const command = input?.tool_input?.command;
  if (typeof command !== "string") return 0;
  if (launchesAppWithoutDataDir(command)) {
    process.stderr.write(
      "앱을 직접 켜는 호출이라 막았습니다. 샌드박스 안에서 켜지면 같은 맥의 다른 Electron까지 몇 분 동안 켜지지 않습니다. 앱은 `node .claude/skills/verify-tasker/driver.mjs <증거 폴더>`로 표본 데이터의 사본에서 켜세요.\n",
    );
    return 2;
  }
  if (input.tool_input.dangerouslyDisableSandbox === true) return 0;
  const { enabled, patterns } = sandboxSettings(process.env.CLAUDE_PROJECT_DIR ?? process.cwd());
  if (!enabled) return 0;
  const found = verdict(command, patterns);
  if (!found) return 0;
  process.stderr.write(
    `샌드박스 예외를 받지 못하는 호출이라 막았습니다. 예외 명령: \`${found.command}\`. 이유: ${found.reasons.join(", ")}. ` +
      "이대로 돌리면 샌드박스 안에서 실패합니다(Electron이 뜨지 못하거나 gh가 인증서 확인에 실패). " +
      "예외 명령은 단독으로 실행하세요. 출력은 거르지 말고 그대로 받고, gh로 걸러 볼 때는 --jq를 쓰세요. " +
      "백틱이나 $(가 든 글은 파일로 쓰고 --body-file로 넘기세요.\n",
  );
  return 2;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exitCode = main();
