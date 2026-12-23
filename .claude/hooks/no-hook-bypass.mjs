#!/usr/bin/env node
// PreToolUse(Bash) hook: git 훅을 건너뛰거나 끄는 호출, 프로토타입 브랜치를 바로 지우는 호출, 샌드박스 안에서 반쯤만 되는 git 호출을 돌리기 전에 막는다.
// 앱 코드를 바꾼 push는 pre-push 훅(.githooks/pre-push)이 시나리오 전체의 통과 표시와 견줘 막는다. Claude가 그 훅을
// --no-verify나 훅 폴더 설정(core.hooksPath) 바꾸기로 건너뛰지 못하게 한다. 사용자가 직접 하는 것은 막지 않는다.
// 명령을 |, ;, && 등으로 나눠, git을 부르거나 git 설정 환경 변수를 다루는 부분만 본다. 그래서 grep이 그 말을 찾기만 하는 것은 막지 않는다.
// 부분의 글자만 보므로 커밋 메시지에 이 말들을 적으면 막힌다. 그때는 메시지를 파일로 넘긴다(git commit -F).
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { ENV_PREFIX, splitCommand, withoutHeredocBodies } from "./excluded-alone.mjs";

// 따옴표 안(sh -c 'git …')과 경로를 붙인 것(/usr/bin/git)도 git으로 본다
const GIT = /(^|[\s;&|(/`'"])git(\s|$)/;
// 다음 명령에 설정을 실어 넘기는 환경 변수(export GIT_CONFIG_PARAMETERS=…; git push)
const GIT_CONFIG_ENV = /\bGIT_CONFIG_(?:PARAMETERS|COUNT|KEY_\d+)\b/;
// git은 긴 옵션을 겹치지 않는 데까지 줄여 써도 받는다(--no-veri)
const NO_VERIFY = /--no-veri(?:f|fy)?(?=[\s=)`<>]|$)/;
// 옵션 뒤의 따옴표는 글자를 찾는 명령(grep "… --no-verify")에도 있어, 다른 셸에 넘긴 명령에서만 본다
const SHELL_CALL = /\b(?:ba|da|z)?sh\s+(?:-\S+\s+)*-\w*c\s/;
const NO_VERIFY_IN_SHELL = /--no-veri(?:f|fy)?(?![\w-])/;
const NO_VERIFY_WORD = /^--no-veri(?:f|fy)?$/;
const HOOKS_PATH = /hookspath/i;
// 값 없이 읽기만 하는 꼴: git config [--local] [--get|--get-all] core.hooksPath
const READS_HOOKS_PATH =
  /\bgit\s+config\s+(?:--(?:local|global|system)\s+)?(?:--get(?:-all)?\s+)?core\.hookspath(?=\s*(?:$|[;&|)]))/gi;
// .claude/settings.json의 커밋 전 hook과 같은 정규식
const CHECKED_COMMIT = /(^|[;&|(]|\s)git\s+commit(\s|$)/;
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
  const pushes = gitCalls(command).filter(({ subcommand }) => subcommand === "push");
  if (pushes.some(({ args }) => args.some((arg) => NO_VERIFY_WORD.test(arg.replace(/["'\\]/g, ""))))) return true;
  return splitCommand(command).parts.some((part) => {
    const callsGit = GIT.test(part);
    if (callsGit && NO_VERIFY.test(part)) return true;
    if (callsGit && SHELL_CALL.test(part) && NO_VERIFY_IN_SHELL.test(part)) return true;
    return (callsGit || GIT_CONFIG_ENV.test(part)) && HOOKS_PATH.test(part.replace(READS_HOOKS_PATH, ""));
  });
}

export function skipsCommitCheck(command) {
  return splitCommand(command).parts.some((part) => ANY_COMMIT.test(part) && !CHECKED_COMMIT.test(part));
}

const GIT_CALL = new RegExp(String.raw`^\(?\\?(?:\S*/)?git(?:\s+(?:${VALUE_OPTION}\s+${WORD}|-\S*))*\s+(\S+)`, "s");
const WORDS = /"[^"]*"|'[^']*'|\S+/g;
const FILE_CHECKOUT = new Set(["--", "--ours", "--theirs", "-p", "--patch", "-h", "--help"]);
const CHECKOUT_NEW_BRANCH = new Set(["-b", "-B", "--orphan"]);
const BRANCH_CREATE_OPTIONS = new Set(["-f", "--force", "-q", "--quiet", "--recurse-submodules"]);
// git은 시작점이 원격 추적 브랜치일 때만 추적을 설정한다(branch.autoSetupMerge 기본값)
const REMOTE_TRACKING = /^(?:(?:refs\/)?remotes\/|origin\/)|@\{(?:u|upstream|push)\}$/;
const abbreviates = (option, arg, shortest) => arg.length >= shortest && option.startsWith(arg);
const isOption = (arg) => arg.startsWith("-");
const isTrack = (arg) => arg === "-t" || abbreviates("--track", arg.split("=")[0], 4);
const nonOptions = (args) => args.filter((arg) => !isOption(arg));

const SANDBOXED_GIT = [
  {
    subcommand: "checkout",
    breaks: (args) =>
      args.length > 0 &&
      !args.some((arg) => FILE_CHECKOUT.has(arg)) &&
      (args.some((arg) => CHECKOUT_NEW_BRANCH.has(arg)) || nonOptions(args).length < 2),
    fix: "`git checkout`은 샌드박스 안에서 `.claude` 파일을 옮기지 못하니, 브랜치는 `git switch <브랜치>`로 옮기고 파일은 `git restore <파일>`로 되돌리세요.",
  },
  {
    subcommand: "push",
    breaks: (args) => args.some((arg) => /^-[A-Za-z]*u/.test(arg) || abbreviates("--set-upstream", arg, 4)),
    fix: "샌드박스가 `.git/config` 쓰기를 막으니 `-u` 없이 `git push origin <브랜치>`로 push하세요.",
  },
  {
    subcommand: "branch",
    breaks: (args) => {
      if (args.some((arg) => abbreviates("--no-track", arg, 6))) return false;
      if (!args.every((arg) => !isOption(arg) || isTrack(arg) || BRANCH_CREATE_OPTIONS.has(arg))) return false;
      const [, start] = nonOptions(args);
      return start !== undefined && (args.some(isTrack) || REMOTE_TRACKING.test(start.replace(/^(["'])(.*)\1$/, "$2")));
    },
    fix: "샌드박스가 `.git/config` 쓰기를 막으니 원격 추적 브랜치에서 만들거나 --track을 준 브랜치는 `git branch --no-track <브랜치> <시작점>`으로 만드세요.",
  },
];

function gitCalls(command) {
  return splitCommand(withoutHeredocBodies(command)).parts.flatMap((part) => {
    const call = part.replace(ENV_PREFIX, "");
    const match = GIT_CALL.exec(call);
    return match ? [{ subcommand: match[1], args: call.slice(match[0].length).match(WORDS) ?? [] }] : [];
  });
}

/**
 * 샌드박스 안에서 반쯤만 되는 git 호출이면 대신 쓸 명령을 알리는 문장, 아니면 null.
 * @param {string} command
 * @returns {string | null}
 */
export function sandboxedGitFix(command) {
  for (const call of gitCalls(command)) {
    const rule = SANDBOXED_GIT.find(({ subcommand, breaks }) => subcommand === call.subcommand && breaks(call.args));
    if (rule) return rule.fix;
  }
  return null;
}

const BRANCH_DELETERS = new Set(["branch", "update-ref"]);
const isDelete = (arg) => /^-[A-Za-z]*[dD]/.test(arg) || abbreviates("--delete", arg, 4);

/**
 * 프로토타입 브랜치를 git으로 바로 지우는 호출인가.
 * @param {string} command
 */
export function deletesPrototype(command) {
  return gitCalls(command).some(
    ({ subcommand, args }) =>
      BRANCH_DELETERS.has(subcommand) && args.some(isDelete) && args.some((arg) => arg.includes("proto/")),
  );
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
        "앱 코드를 바꿨으면 pnpm verify로 시나리오 전체를 통과시킨 뒤 push하세요(#30). " +
        "커밋 메시지에 이 말이 있어 막혔으면 메시지를 파일로 넘기세요(git commit -F).\n",
    );
    return 2;
  }
  if (skipsCommitCheck(command)) {
    process.stderr.write("저장소 폴더에서 옵션·경로 없이 `git commit`으로 커밋하세요.\n");
    return 2;
  }
  if (deletesPrototype(command)) {
    process.stderr.write(
      "프로토타입 브랜치는 이슈에 남길 것이 다 있는지 보는 `pnpm proto done <이슈 번호>`로 지우세요(#54).\n",
    );
    return 2;
  }
  const fix = sandboxedGitFix(command);
  if (fix) {
    process.stderr.write(`${fix}\n`);
    return 2;
  }
  return 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exitCode = main();
