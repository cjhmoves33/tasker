import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { baseOf, commitFingerprint, EMPTY_TREE, git, isAppFile } from "../verify-gate.mjs";
import { ReviewStopped } from "./claude.mjs";
import { branchOf } from "./state.mjs";

const LOCK_FILE = "pnpm-lock.yaml";
// .prettierignore에 적힌, astryx가 만드는 파일
const GENERATED = [
  /^pnpm-lock\.yaml$/,
  /^src\/astryx-themes\.ts$/,
  /^src\/themes\/([^/]+)\/(?:\1\.(?:js|css)|[^/]+\.d\.ts)$/,
];
const BINARY = /\.(?:png|jpe?g|gif|webp|ico|icns|woff2?|ttf|otf|pdf|zip)$/i;
const LOCKED_PACKAGE = /^[ +-]\s+(?:'?@?[^\s:']+@[^\s:']+'?:$|resolution:|tarball:|hasBin:|requiresBuild:)/;
const CONTEXT_LINES = 8;
const SPLIT_LINES = 300;

/**
 * 커밋하지 않은 변경까지 담은 작업 트리의 사본. 쓰는 사람의 스테이징을 건드리지 않게 임시 인덱스에 담는다.
 * git에 더하지 않은 파일은 앱 코드만 담는다. 잠시 둔 메모나 PR 설명 초안이 리뷰어에게 가지 않게 한다.
 */
export function takeSnapshot(root) {
  const dir = mkdtempSync(join(tmpdir(), "tasker-review-"));
  try {
    const env = { ...process.env, GIT_INDEX_FILE: join(dir, "index") };
    const withIndex = (args, input) => execFileSync("git", args, { cwd: root, encoding: "utf8", env, input }).trim();
    withIndex(["read-tree", "HEAD"]);
    withIndex(["add", "--update"]);
    const untracked = withIndex(["ls-files", "-z", "--others", "--exclude-standard"]).split("\0").filter(isAppFile);
    if (untracked.length > 0) withIndex(["add", "--pathspec-from-file=-", "--pathspec-file-nul"], untracked.join("\0"));
    const tree = withIndex(["write-tree"]);
    const head = git(root, ["rev-parse", "HEAD"]).trim();
    const base = baseOf("HEAD", "origin", root);
    return { branch: branchOf(root), head, base, tree, fingerprint: commitFingerprint(tree, root) };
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
  // --text가 없으면 .gitattributes 한 줄로 코드를 글자가 아닌 파일로 바꿔 리뷰에서 뺄 수 있다
  const fields = git(root, ["diff", "--numstat", "-z", "--text", "--find-renames", from, to]).split("\0");
  const files = [];
  for (let i = 0; i < fields.length - 1; i++) {
    const [added, deleted, name] = fields[i].split("\t");
    const [oldPath, path] = name === "" ? [fields[++i], fields[++i]] : [name, name];
    const binary = BINARY.test(path);
    const generated = GENERATED.some((pattern) => pattern.test(path));
    files.push({ path, oldPath, lines: binary ? 0 : Number(added) + Number(deleted), generated, binary });
  }
  return files;
}

export const pathsOf = (files) => files.flatMap(({ path, oldPath }) => [path, oldPath]);

function diffOf(root, from, to, { path, oldPath }, context) {
  const paths = [...new Set([oldPath, path])];
  const options = ["--no-color", "--no-ext-diff", "--text", "--find-renames", `--unified=${context}`];
  return git(root, ["diff", ...options, from, to, "--", ...paths]);
}

/** 잠금 파일에서는 더하거나 뺀 패키지의 이름과 판, 받는 곳만 보인다 */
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
    const isFull = groups.at(-1).length > 0 && linesOf([...groups.at(-1), ...unit]) > limit;
    if (isFull && linesOf(unit) > 0) groups.push([]);
    groups.at(-1).push(...unit);
  }
  return groups;
}

/**
 * 커밋 메시지에서는 이슈 번호만 꺼낸다. 메시지 자체는 작성자의 설명이라 리뷰어에게 주지 않는다.
 * 본문에 참고로 적은 번호가 요구 사항이 되지 않게, 제목의 번호와 본문의 Closes만 본다.
 */
export function issueNumbers(root, base) {
  const range = base === EMPTY_TREE ? "HEAD" : `${base}..HEAD`;
  const read = (format) => git(root, ["log", "--no-merges", `--format=${format}`, range]);
  const found = [
    ...read("%s").matchAll(/(?<![\w&/])#([1-9]\d*)\b/g),
    ...read("%b").matchAll(/\b(?:close|fix|resolve)(?:s|d|es|ed)?:? #([1-9]\d*)\b/gi),
  ];
  return [...new Set(found.map((match) => Number(match[1])))];
}

/** 없는 번호면 null */
export function readGithubIssue(root, number, command = "gh") {
  try {
    const args = ["issue", "view", String(number), "--json", "number,title,body,url"];
    return JSON.parse(execFileSync(command, args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }));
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
