#!/usr/bin/env node
// PreToolUse(Bash) hook: git 훅을 건너뛰거나 끄는 호출을 돌리기 전에 막는다.
// 앱 코드를 바꾼 push는 pre-push 훅(.githooks/pre-push)이 시나리오 전체의 통과 표시와 견줘 막는다. Claude가 그 훅을
// --no-verify나 훅 폴더 설정(core.hooksPath) 바꾸기로 건너뛰지 못하게 한다. 사용자가 직접 하는 것은 막지 않는다.
// 명령을 |, ;, && 등으로 나눠, git을 부르거나 git 설정 환경 변수를 다루는 부분만 본다. 그래서 grep이 그 말을 찾기만 하는 것은 막지 않는다.
// 부분의 글자만 보므로 커밋 메시지에 이 말들을 적으면 막힌다. 그때는 메시지를 파일로 넘긴다(git commit -F).
// 커밋 전 pnpm check hook(.claude/settings.json)도 건너뛰지 못하게 한다. 그 hook은 명령 글자에서 git 바로 뒤에 commit이 오는
// 꼴(앞은 줄 처음·공백·;&|( 가운데 하나)만 알아봐서, git -C <폴더> commit, git -c … commit, /usr/bin/git commit,
// sh -c 'git commit'으로 커밋하면 돌지 않는다.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { splitCommand } from "./excluded-alone.mjs";

// 따옴표 안(sh -c 'git …')과 경로를 붙인 것(/usr/bin/git)도 git으로 본다
const GIT = /(^|[\s;&|(/`'"])git(\s|$)/;
// 다음 명령에 설정을 실어 넘기는 환경 변수(export GIT_CONFIG_PARAMETERS=…; git push)
const GIT_CONFIG_ENV = /\bGIT_CONFIG_(?:PARAMETERS|COUNT|KEY_\d+)\b/;
// git은 긴 옵션을 겹치지 않는 데까지 줄여 써도 받는다(--no-veri)
const NO_VERIFY = /--no-veri(?:f|fy)?(?=[\s=]|$)/;
const HOOKS_PATH = /hookspath/i;
// 값 없이 읽기만 하는 꼴: git config [--local] [--get|--get-all] core.hooksPath
const READS_HOOKS_PATH =
  /\bgit\s+config\s+(?:--(?:local|global|system)\s+)?(?:--get(?:-all)?\s+)?core\.hookspath(?=\s*(?:$|[;&|)]))/gi;
// .claude/settings.json의 커밋 전 hook과 같은 정규식
const CHECKED_COMMIT = /(^|[;&|(]|\s)git\s+commit(\s|$)/;
// git과 commit 사이의 전역 옵션. 값을 띄어 받는 옵션은 그 값까지 넘긴다
const VALUE_OPTION = String.raw`(?:-C|-c|--git-dir|--work-tree|--namespace|--config-env)`;
const WORD = String.raw`(?:"[^"]*"|'[^']*'|\S+)`;
const ANY_COMMIT = new RegExp(
  String.raw`(^|[\s;&|(/\\\`'"])git(?:\s+(?:${VALUE_OPTION}\s+${WORD}|-\S*))*\s+commit(?=[\s'"\`)]|$)`,
);

/**
 * git 훅을 건너뛰거나 끄는 호출인가.
 * @param {string} command
 */
export function bypassesGitHooks(command) {
  return splitCommand(command).parts.some((part) => {
    const callsGit = GIT.test(part);
    if (callsGit && NO_VERIFY.test(part)) return true;
    return (callsGit || GIT_CONFIG_ENV.test(part)) && HOOKS_PATH.test(part.replace(READS_HOOKS_PATH, ""));
  });
}

/**
 * 커밋 전 pnpm check hook이 알아보지 못하는 꼴로 커밋하는 호출인가.
 * @param {string} command
 */
export function skipsCommitCheck(command) {
  return splitCommand(command).parts.some((part) => ANY_COMMIT.test(part) && !CHECKED_COMMIT.test(part));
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
  if (bypassesGitHooks(command)) {
    process.stderr.write(
      "git 훅을 건너뛰거나 끄는 호출이라 막았습니다(--no-verify, core.hooksPath 바꾸기). " +
        '앱 코드를 바꿨으면 pnpm verify로 시나리오 전체를 통과시킨 뒤 push하세요(AGENTS.md "화면 확인", #30). ' +
        "커밋 메시지에 이 말이 있어 막혔으면 메시지를 파일로 넘기세요(git commit -F).\n",
    );
    return 2;
  }
  if (skipsCommitCheck(command)) {
    process.stderr.write(
      "커밋 전 pnpm check hook이 알아보지 못하는 커밋이라 막았습니다(git -C·-c·--no-pager 같은 옵션, 경로를 붙인 git, sh -c 안의 git). " +
        "저장소 폴더에서 옵션 없이 git commit으로 커밋하세요(cd <저장소> && git commit …).\n",
    );
    return 2;
  }
  return 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exitCode = main();
