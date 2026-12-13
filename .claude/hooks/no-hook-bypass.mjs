#!/usr/bin/env node
// PreToolUse(Bash) hook: git 훅을 건너뛰거나 끄는 호출을 돌리기 전에 막는다(#30).
// 앱 코드를 바꾼 push는 pre-push 훅(.githooks/pre-push)이 시나리오 전체의 통과 표시와 견줘 막는다. Claude가 그 훅을
// --no-verify나 훅 폴더 설정(core.hooksPath) 바꾸기로 건너뛰지 못하게 한다. 사용자가 직접 하는 것은 막지 않는다.
// 명령 글자만 보므로 커밋 메시지에 이 말들을 적으면 막힌다. 그때는 메시지를 파일로 넘긴다(git commit -F).
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const GIT = /(^|[\s;&|(/`])git(\s|$)/;
// git은 긴 옵션을 겹치지 않는 데까지 줄여 써도 받는다(--no-veri)
const NO_VERIFY = /--no-veri(?:f|fy)?(?=[\s=]|$)/;
const HOOKS_PATH = /hookspath/i;
// 값 없이 읽기만 하는 꼴: git config [--local] [--get|--get-all] core.hooksPath
const READS_HOOKS_PATH =
  /\bgit\s+config\s+(?:--(?:local|global|system)\s+)?(?:--get(?:-all)?\s+)?core\.hookspath(?=\s*(?:$|[;&|)]))/gi;

/**
 * git 훅을 건너뛰거나 끄는 호출인가.
 * @param {string} command
 */
export function bypassesGitHooks(command) {
  if (!GIT.test(command)) return false;
  if (NO_VERIFY.test(command)) return true;
  return HOOKS_PATH.test(command.replace(READS_HOOKS_PATH, ""));
}

function main() {
  let input;
  try {
    input = JSON.parse(readFileSync(0, "utf8"));
  } catch {
    return 0;
  }
  const command = input?.tool_input?.command;
  if (typeof command !== "string" || !bypassesGitHooks(command)) return 0;
  process.stderr.write(
    "git 훅을 건너뛰거나 끄는 호출이라 막았습니다(--no-verify, core.hooksPath 바꾸기). " +
      '앱 코드를 바꿨으면 pnpm verify로 시나리오 전체를 통과시킨 뒤 push하세요(AGENTS.md "화면 확인", #30). ' +
      "커밋 메시지에 이 말이 있어 막혔으면 메시지를 파일로 넘기세요(git commit -F).\n",
  );
  return 2;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exitCode = main();
