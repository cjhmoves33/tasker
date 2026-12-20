import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { baseOf, commitFingerprint, EMPTY_TREE, git } from "../verify-gate.mjs";
import { ReviewStopped } from "./claude.mjs";

// 길기만 하고 사람이 쓰지 않은 파일. 바뀐 줄 대신 바뀌었다는 것만 알린다
const GENERATED = [/^pnpm-lock\.yaml$/, /^src\/astryx-themes\.ts$/, /^src\/themes\/.+(?<!Theme)\.(?:js|css|d\.ts)$/];
const CONTEXT_LINES = 8;
const SPLIT_LINES = 300;

/**
 * 커밋하지 않은 변경과 아직 git에 더하지 않은 파일까지 담은 작업 트리의 사본. 시나리오가 돈 그 코드다.
 * 쓰는 사람의 스테이징을 건드리지 않게 임시 인덱스에 담는다.
 */
export function takeSnapshot(root) {
  const dir = mkdtempSync(join(tmpdir(), "tasker-review-"));
  try {
    const env = { ...process.env, GIT_INDEX_FILE: join(dir, "index") };
    const withIndex = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8", env }).trim();
    withIndex("read-tree", "HEAD");
    withIndex("add", "--all");
    const tree = withIndex("write-tree");
    const base = baseOf("HEAD", "origin", root);
    const branch = git(root, ["branch", "--show-current"]).trim() || `detached@${base}`;
    return { branch, base, tree, fingerprint: commitFingerprint(tree, root) };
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
    const binary = added === "-";
    files.push({
      path,
      oldPath,
      lines: binary ? 0 : Number(added) + Number(deleted),
      generated: GENERATED.some((pattern) => pattern.test(path)),
      binary,
    });
  }
  return files;
}

export function diffOf(root, from, to, { path, oldPath }, context = CONTEXT_LINES) {
  const paths = [...new Set([oldPath, path])];
  const options = ["--no-color", "--no-ext-diff", "--find-renames", `--unified=${context}`];
  return git(root, ["diff", ...options, from, to, "--", ...paths]);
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
    if (groups.at(-1).length > 0 && linesOf([...groups.at(-1), ...unit]) > limit) groups.push([]);
    groups.at(-1).push(...unit);
  }
  return groups;
}

/** 커밋 메시지에서는 이슈 번호만 꺼낸다. 메시지 자체는 작성자의 설명이라 리뷰어에게 주지 않는다 */
function issueNumbers(root, base) {
  const range = base === EMPTY_TREE ? "HEAD" : `${base}..HEAD`;
  const messages = git(root, ["log", "--no-merges", "--format=%B", range]);
  return [...new Set([...messages.matchAll(/(?<![\w&/])#([1-9]\d*)\b/g)].map((match) => Number(match[1])))];
}

/** 없는 번호면 null */
export function readGithubIssue(root, number) {
  try {
    const args = ["issue", "view", String(number), "--json", "number,title,body,url"];
    return JSON.parse(execFileSync("gh", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }));
  } catch (error) {
    const reason = String(error.stderr ?? "").trim() || error.message;
    if (/Could not resolve to an? (?:issue|PullRequest)/i.test(reason)) return null;
    throw new ReviewStopped(`이슈 ${number}번을 GitHub에서 읽지 못했다: ${reason}`);
  }
}

/** PR 번호면 뺀다. gh는 PR도 이슈처럼 읽어 주는데, PR 설명은 작성자의 설명이다 */
export function issuesOf(root, base, readIssue = readGithubIssue) {
  return issueNumbers(root, base)
    .map((number) => readIssue(root, number))
    .filter((issue) => issue !== null && !issue.url.includes("/pull/"))
    .map(({ number, title, body }) => ({ number, title, body }));
}
