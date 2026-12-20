import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { baseOf, commitFingerprint, git, isAppFile } from "../verify-gate.mjs";
import { pathOutside, ReviewStopped } from "./claude.mjs";
import { LOCK_FILE } from "./prompts.mjs";
import { branchOf } from "./state.mjs";

const ASTRYX_GENERATED = /^src\/(?:astryx-themes\.ts|themes\/([^/]+)\/(?:\1\.(?:js|css)|[^/]+\.d\.ts))$/;
// 만든 파일은 다시 만들면 길게 바뀐다. 짧게 바뀐 것은 손으로 고친 것일 수 있어 보인다
const SHORT_LINES = 100;
const TEXT_FILE = /\.(?:[cm]?[jt]sx?|css|jsonc?|md|html|ya?ml|sh|svg|patch)$|^\.githooks\/|^\.git\w+$/;
const LOCKED_PACKAGE = /^[ +-]\s+(?:'?@?[^\s:']+@[^\s:']+'?:$|resolution:|tarball:|hasBin:|requiresBuild:)/;
const CONTEXT_LINES = 8;
const SPLIT_LINES = 300;

/**
 * 커밋하지 않은 변경까지 담은 작업 트리의 사본. 쓰는 사람의 스테이징을 건드리지 않게 인덱스를 복사해 담는다.
 * git에 더하지 않은 파일은 앱 코드만 담고, 뺀 것은 알린다. 잠시 둔 메모나 PR 설명 초안이 바뀐 내용에 섞이지 않게 한다.
 */
export function takeSnapshot(root) {
  const dir = mkdtempSync(join(tmpdir(), "tasker-review-"));
  try {
    const index = join(dir, "index");
    // git은 인덱스의 수정 시각으로 방금 바뀐 파일을 가린다. 시각이 새로 찍히면 바뀐 파일을 놓친다
    const original = resolve(root, git(root, ["rev-parse", "--git-path", "index"]).trim());
    cpSync(original, index, { preserveTimestamps: true });
    const env = { ...process.env, GIT_INDEX_FILE: index };
    const withIndex = (args, input) => execFileSync("git", args, { cwd: root, encoding: "utf8", env, input }).trim();
    withIndex(["add", "--update"]);
    const untracked = withIndex(["ls-files", "-z", "--others", "--exclude-standard"]).split("\0").filter(Boolean);
    const added = untracked.filter(isAppFile);
    if (added.length > 0) withIndex(["add", "--pathspec-from-file=-", "--pathspec-file-nul"], added.join("\0"));
    const tree = withIndex(["write-tree"]);
    return {
      branch: branchOf(root),
      head: git(root, ["rev-parse", "HEAD"]).trim(),
      base: baseOf("HEAD", "origin", root),
      tree,
      fingerprint: commitFingerprint(tree, root),
      leftOut: untracked.filter((path) => !isAppFile(path)),
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** 그 트리에 없으면 null */
export function readAt(root, tree, path) {
  if (git(root, ["ls-tree", "--name-only", "-z", "--full-tree", tree, "--", path]) === "") return null;
  return git(root, ["show", `${tree}:${path}`]);
}

/**
 * @typedef {{ path: string, oldPath: string, lines: number, generated: boolean, binary: boolean }} ChangedFile
 *   oldPath: 이름을 바꾸지 않았으면 path와 같다. lines: 더한 줄과 지운 줄의 합
 * @returns {ChangedFile[]}
 */
export function changedFiles(root, from, to) {
  const fields = git(root, ["diff", "--numstat", "-z", "--find-renames", from, to]).split("\0");
  const files = [];
  for (let i = 0; i < fields.length - 1; i++) {
    const [added, deleted, name] = fields[i].split("\t");
    const [oldPath, path] = name === "" ? [fields[++i], fields[++i]] : [name, name];
    const file = { path, oldPath };
    // .gitattributes 한 줄이나 NUL 글자 하나로 코드를 글자가 아닌 파일로 바꿔 리뷰에서 빼지 못하게 한다
    const isHiddenByGit = added === "-";
    const binary = isHiddenByGit && !TEXT_FILE.test(path) && hasNul(root, from, to, file);
    const lines = binary ? 0 : isHiddenByGit ? linesInDiff(root, from, to, file) : Number(added) + Number(deleted);
    const generated = path === LOCK_FILE || (ASTRYX_GENERATED.test(path) && lines > SHORT_LINES);
    files.push({ ...file, lines, generated, binary });
  }
  return files;
}

function hasNul(root, from, to, { path, oldPath }) {
  try {
    return (readAt(root, to, path) ?? readAt(root, from, oldPath)).includes("\0");
  } catch {
    return true; // 한 번에 읽지 못할 만큼 큰 파일이다
  }
}

const linesInDiff = (root, from, to, file) =>
  hunksOf(root, from, to, file).reduce((sum, { removed, added }) => sum + removed.length + added.length, 0);

export const pathsOf = (files) => files.flatMap(({ path, oldPath }) => [path, oldPath]);

function diffOf(root, from, to, { path, oldPath }, context) {
  const paths = [...new Set([oldPath, path])];
  const options = ["--no-color", "--no-ext-diff", "--text", "--find-renames", `--unified=${context}`];
  return git(root, ["diff", ...options, from, to, "--", ...paths]);
}

/** 잠금 파일은 길어, 무엇을 어디서 받고 설치 때 무엇을 돌리는지만 남긴다 */
function lockedPackages(root, from, to, file) {
  const lines = diffOf(root, from, to, file, 1).split("\n");
  return [`${LOCK_FILE}에서 바뀐 패키지`, ...lines.filter((line) => LOCKED_PACKAGE.test(line))].join("\n");
}

export function diffText(root, from, to, files) {
  return files
    .filter(({ path, generated, binary }) => path === LOCK_FILE || (!generated && !binary))
    .map((file) =>
      file.path === LOCK_FILE ? lockedPackages(root, from, to, file) : diffOf(root, from, to, file, CONTEXT_LINES),
    )
    .join("\n");
}

/** 앞뒤 줄 없이 바뀐 줄만 묶음마다 모은다 */
export function hunksOf(root, from, to, file) {
  const hunks = [];
  for (const line of diffOf(root, from, to, file, 0).split("\n")) {
    if (line.startsWith("@@")) hunks.push({ removed: [], added: [] });
    else if (hunks.length === 0) continue;
    else if (line.startsWith("-")) hunks.at(-1).removed.push(line.slice(1));
    else if (line.startsWith("+")) hunks.at(-1).added.push(line.slice(1));
  }
  return hunks;
}

const linesOf = (files) => files.reduce((sum, file) => sum + (file.generated ? 0 : file.lines), 0);

/**
 * 바뀐 줄이 limit을 넘으면 폴더가 가까운 것끼리 묶어 나눈다. 폴더 하나가 limit을 넘을 때만 그 폴더를 파일 단위로 나눈다.
 * @param {ChangedFile[]} files
 */
export function splitByFolder(files, limit = SPLIT_LINES) {
  if (linesOf(files) <= limit) return [files];
  const sorted = [...files].sort((a, b) => (a.path < b.path ? -1 : 1));
  const units = [...Map.groupBy(sorted, (file) => dirname(file.path)).values()].flatMap((folder) =>
    linesOf(folder) > limit ? folder.map((file) => [file]) : [folder],
  );
  const groups = [[]];
  for (const unit of units) {
    const [filled, more] = [linesOf(groups.at(-1)), linesOf(unit)];
    if (filled > 0 && more > 0 && filled + more > limit) groups.push([]);
    groups.at(-1).push(...unit);
  }
  return groups;
}

/** 없는 번호면 null */
export function readGithubIssue(root, number, command = "gh") {
  try {
    const args = ["issue", "view", String(number), "--json", "number,title,body,url"];
    const env = { ...process.env, PATH: pathOutside(root) };
    const options = { cwd: root, env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] };
    return JSON.parse(execFileSync(command, args, options));
  } catch (error) {
    const reason = String(error.stderr ?? "").trim() || error.message;
    if (/Could not resolve to an? (?:issue|PullRequest)/i.test(reason)) return null;
    throw new ReviewStopped(`이슈 ${number}번을 GitHub에서 읽지 못했다: ${reason}`);
  }
}

/** PR 번호면 뺀다. gh는 PR도 이슈처럼 읽어 주는데, PR 설명은 작성자의 설명이다 */
export function issuesOf(root, numbers, readIssue = readGithubIssue) {
  return numbers
    .map((number) => readIssue(root, number))
    .filter((issue) => issue !== null && !issue.url.includes("/pull/"))
    .map(({ number, title, body }) => ({ number, title, body }));
}
