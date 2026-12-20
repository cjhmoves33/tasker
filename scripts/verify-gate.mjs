#!/usr/bin/env node
// 앱 코드를 바꾼 push는 시나리오 전체와 독립 리뷰(pnpm verify)를 통과한 뒤에만 되게 한다.
// - 통과 표시: run-all.mjs가 시나리오 전체를 통과하고 리뷰의 지적이 모두 처리되면 그때의 앱 코드 지문을 out/verify/passed.json에
//   남긴다(startPassMark).
// - pre-push: git pre-push 훅(.githooks/pre-push)이 부른다. push하는 커밋이 main과 견줘 앱 코드를 바꿨으면,
//   그 커밋의 앱 코드 지문이 통과 표시와 같아야 push된다. 커밋이 아니라 내용으로 견주므로 통과 뒤 문서만 고친 커밋도 된다.
// - check-hooks: pnpm check가 부른다. git이 훅 폴더를 쓰는지 본다. pnpm install(package.json의 prepare)이 켜지만,
//   pnpm은 의존성이 그대로면 설치를 건너뛰어 켜지지 않을 수 있다. 꺼져 있으면 push가 아무 말 없이 통과한다.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { reviewReport } from "./review/summary.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const HOOKS_DIR = ".githooks";
export const EMPTY_TREE = "4b825dc642cb6eb9a060e54bf8d69288fbee4904";
// out/은 git이 무시하고 빌드가 지우지 않는다. 이 맥에만 있다
const markFile = (root) => join(root, "out/verify/passed.json");

// 앱 코드의 범위. 폴더는 /로 끝나 그 아래 전부이고, 그 밖의 항목은 저장소 루트에서 센 파일이다. *는 / 말고 아무 글자다.
// 앱과 의존성에 더해, 시나리오를 돌리는 확인 도구와 검사, 이 장치도 넣는다. 검사만 느슨하게 바꾼 push도 리뷰를 거치게 한다.
const APP_PATHS = [
  "src/",
  "resources/",
  "package.json",
  "pnpm-lock.yaml",
  "pnpm-workspace.yaml",
  "patches/",
  "electron.vite.config.ts",
  "tsconfig.json",
  "vitest.config.*",
  "vite.config.*",
  ".claude/skills/verify-tasker/driver.mjs",
  ".claude/skills/verify-tasker/run-all.mjs",
  ".claude/skills/verify-tasker/features/",
  "scripts/capture/seed*.json",
  "scripts/verify-gate.mjs",
  "scripts/review/",
  "scripts/check-*.mjs",
  "scripts/lint/",
  ".oxlintrc.json",
  "knip.jsonc",
  `${HOOKS_DIR}/`,
  ".claude/hooks/",
  ".claude/settings.json",
  ".github/workflows/",
];

const matchers = APP_PATHS.map((entry) => {
  if (entry.endsWith("/")) return (file) => file.startsWith(entry);
  const pattern = new RegExp(`^${entry.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replaceAll("*", "[^/]*")}$`);
  return (file) => pattern.test(file);
});

/** @param {string} file 저장소 루트에서 센 경로 */
export const isAppFile = (file) => matchers.some((matches) => matches(file));

/**
 * 바꾼 파일 가운데 앱 코드가 있는가. 있으면 시나리오 전체와 리뷰가 필요하다.
 * @param {string[]} files 저장소 루트에서 센 경로
 */
export function appChanged(files) {
  return files.some(isAppFile);
}

/**
 * 앱 코드의 지문. 앱 코드 파일의 경로와 내용(git blob 해시)만으로 정해서, 앱 코드 밖의 파일이나 커밋이 달라도 같다.
 * @param {{ path: string, blob: string }[]} files
 */
export function fingerprint(files) {
  const entries = files
    .filter((file) => isAppFile(file.path))
    .map((file) => `${file.blob} ${file.path}`)
    .sort();
  return createHash("sha256").update(entries.join("\n")).digest("hex");
}

/**
 * push 하나를 막을 이유. 막지 않으면 null.
 * @param {{ changed: string[], pushedPrint: string, passedPrint: string | null }} push
 *   changed: main과 견줘 바뀐 파일, pushedPrint: push하는 커밋의 앱 코드 지문, passedPrint: 통과 표시의 지문(없으면 null)
 */
export function pushProblem({ changed, pushedPrint, passedPrint }) {
  if (!appChanged(changed)) return null;
  if (passedPrint === null) return "앱 코드를 바꿨는데 시나리오 전체와 리뷰의 통과 표시가 없다";
  if (pushedPrint !== passedPrint) return "앱 코드가 시나리오 전체와 리뷰를 마지막으로 통과한 때와 다르다";
  return null;
}

export const git = (root, args, input) =>
  execFileSync("git", args, { cwd: root, encoding: "utf8", input, maxBuffer: 64 * 1024 * 1024 });
const split = (text, separator = "\n") => text.split(separator).filter(Boolean);

/** 작업 트리의 앱 코드 지문. 커밋하지 않은 변경과 아직 git에 더하지 않은 파일도 센다(시나리오가 돈 그대로) */
export function workingTreeFingerprint(root = ROOT) {
  const paths = [...new Set(split(git(root, ["ls-files", "-z", "--cached", "--others", "--exclude-standard"]), "\0"))];
  const present = paths.filter((path) => isAppFile(path) && existsSync(join(root, path)));
  const blobs = present.length > 0 ? split(git(root, ["hash-object", "--stdin-paths"], `${present.join("\n")}\n`)) : [];
  return fingerprint(present.map((path, i) => ({ path, blob: blobs[i] })));
}

/** 커밋의 앱 코드 지문 */
export function commitFingerprint(commit, root = ROOT) {
  const files = split(git(root, ["ls-tree", "-r", "-z", "--full-tree", commit]), "\0").map((entry) => {
    const tab = entry.indexOf("\t");
    return { path: entry.slice(tab + 1), blob: entry.slice(0, tab).split(" ")[2] };
  });
  return fingerprint(files);
}

/**
 * 시나리오 전체를 돌기 전에 부른다. 돌기 전 앱 코드를 재 두고, finish가 다시 재어 그대로일 때만 통과 표시를 남긴다.
 * 표시에는 PR 설명에 적을 통과 수와 걸린 시간, 다시 돌려 통과한 시나리오, 리뷰 결과도 담는다.
 */
export function startPassMark(root = ROOT) {
  const before = workingTreeFingerprint(root);
  return {
    fingerprint: before,
    /**
     * @param {{ scenarios: number, seconds: number, retried?: string[], review?: object | null }} result
     *   retried: 다시 돌려 통과한 <기능>/<시나리오>, review: 리뷰 기록. main과 견줘 바뀐 앱 코드가 없어 리뷰하지 않았으면 null
     * @returns {string} 남겼는지 알리는 문장
     */
    finish({ scenarios, seconds, retried = [], review = null }) {
      if (workingTreeFingerprint(root) !== before) {
        return "시나리오와 리뷰를 도는 동안 앱 코드가 바뀌어 통과 표시를 남기지 않았다. 다시 돌려야 한다.";
      }
      const file = markFile(root);
      mkdirSync(dirname(file), { recursive: true });
      const mark = { fingerprint: before, scenarios, seconds, retried, review, at: new Date().toISOString() };
      writeFileSync(file, `${JSON.stringify(mark, null, 2)}\n`);
      return `통과 표시를 남겼다(out/verify/passed.json). 이 앱 코드는 push할 수 있고, PR 설명에 ${scenarios}개 통과(${seconds}초)를 적는다.${noticeOf(mark)}`;
    },
  };
}

/** push는 막지 않고 PR 설명에 적으라고 알릴 것. 다시 돌려 통과한 시나리오는 가끔만 나는 결함일 수 있다 */
function noticeOf({ retried = [], review }) {
  const reviewed = review ? `\n${reviewReport(review)}` : "";
  if (retried.length === 0) return reviewed;
  return `${reviewed}\n다시 돌려 통과한 ${retried.length}개(${retried.join(", ")})는 가끔만 나는 결함일 수 있다. 처음 증거(<시나리오>.first/)로 원인을 가려 PR 설명에 적는다.`;
}

function readMark(root) {
  try {
    return JSON.parse(readFileSync(markFile(root), "utf8"));
  } catch {
    return null;
  }
}

/** main과 견줘 바뀐 것이 없어 리뷰하지 않은 표시는, 그 뒤 main이 나아가면 리뷰 없는 변경을 보낼 수 있어 치지 않는다 */
function passedFingerprint(root) {
  const mark = readMark(root);
  return mark?.review ? mark.fingerprint : null;
}

/** 커밋 메시지에서 이슈 번호만 꺼낸다 */
export function issueNumbers(root, base, commit = "HEAD") {
  const range = base === EMPTY_TREE ? commit : `${base}..${commit}`;
  const messages = git(root, ["log", "--no-merges", "--format=%B", range]);
  return [...new Set([...messages.matchAll(/(?<![\w&/])#([1-9]\d*)\b/g)].map((match) => Number(match[1])))];
}

/** 커밋하기 전에 리뷰해 요구 사항과 견주지 못했는데, 이제 커밋에 이슈 번호가 있는가 */
function missedIssue(root, base, commit) {
  const { issues = [], numbers = [] } = readMark(root)?.review ?? {};
  return issues.length === 0 && issueNumbers(root, base, commit).some((number) => !numbers.includes(number));
}

/** 통과 표시에 남은, push할 때 알릴 글 */
export function pushNotice(root = ROOT) {
  return noticeOf(readMark(root) ?? {}).trim();
}

/** main과 갈라진 자리. 원격의 main이 없으면 로컬 main, 그것도 없으면 빈 트리(모든 파일이 바뀐 것으로 본다) */
export function baseOf(commit, remote, root) {
  for (const candidate of [`refs/remotes/${remote}/main`, "refs/heads/main"]) {
    try {
      return git(root, ["merge-base", commit, candidate]).trim();
    } catch {
      // 다음 후보
    }
  }
  return EMPTY_TREE;
}

/**
 * pre-push 훅의 판정. 표준 입력 한 줄이 push하는 ref 하나다: <로컬 ref> <로컬 커밋> <원격 ref> <원격 커밋>
 * @returns {{ ref: string, problem: string, files: string[] }[]} 막을 ref들. 비면 push한다
 */
export function prePushProblems(input, { remote = "origin", root = ROOT } = {}) {
  const passedPrint = passedFingerprint(root);
  const blocked = [];
  for (const line of split(input)) {
    const [ref, commit] = line.split(" ");
    if (/^0+$/.test(commit)) continue; // 원격 브랜치를 지우는 push
    // 이름을 바꾼 파일은 옛 경로와 새 경로를 모두 본다(앱 코드 밖으로 옮긴 것도 앱을 바꾼 것이다)
    const base = baseOf(commit, remote, root);
    const changed = changedPaths(root, base, commit);
    const problem =
      pushProblem({ changed, pushedPrint: commitFingerprint(commit, root), passedPrint }) ??
      (appChanged(changed) && missedIssue(root, base, commit)
        ? "커밋에 이슈 번호를 적기 전에 리뷰해 요구 사항과 견주지 못했다"
        : null);
    if (problem) blocked.push({ ref, problem, files: changed.filter(isAppFile) });
  }
  return blocked;
}

// -z가 없으면 git이 한글 경로를 따옴표와 숫자로 바꿔 앱 코드로 알아보지 못한다
const changedPaths = (root, ...range) =>
  split(git(root, ["diff", "--name-only", "-z", "--no-renames", ...range]), "\0");

/** 지금 코드로 통과했으면 비고, 아니면 main과 견줘 바뀐 앱 코드 전부 */
export function unverifiedAppFiles(root = ROOT) {
  const tracked = changedPaths(root, baseOf("HEAD", "origin", root));
  const untracked = split(git(root, ["ls-files", "-z", "--others", "--exclude-standard"]), "\0");
  const changed = [...tracked, ...untracked].filter(isAppFile);
  return changed.length === 0 || workingTreeFingerprint(root) === passedFingerprint(root) ? [] : changed;
}

export function pushesAppCode(input, { remote = "origin", root = ROOT } = {}) {
  return split(input)
    .map((line) => line.split(" ")[1])
    .filter((commit) => !/^0+$/.test(commit))
    .some((commit) => appChanged(changedPaths(root, baseOf(commit, remote, root), commit)));
}

function prePush(remote) {
  const input = readFileSync(0, "utf8");
  const blocked = prePushProblems(input, { remote });
  if (blocked.length === 0) {
    // 앱 코드를 바꾸지 않은 push라면 통과 표시가 다른 일의 것일 수 있다
    const notice = pushesAppCode(input, { remote }) ? pushNotice() : "";
    if (notice) process.stderr.write(`${notice}\n`);
    return 0;
  }
  for (const { ref, problem, files } of blocked) {
    const shown = files.slice(0, 10).map((file) => `  ${file}`);
    if (files.length > 10) shown.push(`  …외 ${files.length - 10}개`);
    process.stderr.write(`push를 막았습니다(${ref}): ${problem}.\n바뀐 앱 코드:\n${shown.join("\n")}\n`);
  }
  process.stderr.write(
    "`pnpm verify`(기능 이름 없이)로 시나리오 전체와 리뷰를 통과시킨 뒤 다시 push하세요. 통과하면 그 앱 코드가 통과 표시로 남습니다(#30, #96).\n",
  );
  return 1;
}

function checkHooks() {
  let hooksPath = "";
  try {
    hooksPath = git(ROOT, ["config", "--get", "core.hooksPath"]).trim();
  } catch {
    // 설정이 없다
  }
  if (hooksPath === HOOKS_DIR) return 0;
  process.stderr.write(
    `git이 ${HOOKS_DIR}의 훅을 쓰지 않아(core.hooksPath="${hooksPath}") 앱 코드를 바꾼 push를 막지 못합니다(#30).\n` +
      "`pnpm install --config.optimistic-repeat-install=false`로 설치 단계를 다시 돌려 켜세요.\n",
  );
  return 1;
}

function main([command, remote]) {
  if (command === "pre-push") return prePush(remote ?? "origin");
  if (command === "check-hooks") return checkHooks();
  console.error("사용: node scripts/verify-gate.mjs pre-push <원격 이름> | check-hooks");
  return 2;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
