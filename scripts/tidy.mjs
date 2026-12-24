#!/usr/bin/env node
// 병합된 작업 폴더(git worktree)와 로컬 브랜치를 지운다. 세션을 열 때마다 .claude/settings.json의 SessionStart hook이 돌린다.
// 사용: pnpm tidy [--dry-run]   --dry-run은 지우지 않고 지울 것을 보이기만 한다
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { basename, join } from "node:path";

const MAIN = "origin/main";
const git = (...args) => execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const lines = (text) => text.split("\n").filter(Boolean);

const missingFromMain = (commit) => Number(git("rev-list", "--count", `${MAIN}..${commit}`));

/** main 체크아웃을 뺀 작업 폴더 */
function workFolders() {
  const records = git("worktree", "list", "--porcelain", "-z").split("\0\0").filter(Boolean).slice(1);
  return records.map((record) => {
    const fields = new Map(
      record.split("\0").map((line) => {
        const [name, ...value] = line.split(" ");
        return [name, value.join(" ")];
      }),
    );
    return {
      path: fields.get("worktree"),
      commit: fields.get("HEAD"),
      detached: fields.has("detached"),
      locked: fields.has("locked"),
    };
  });
}

function branches() {
  const format = "--format=%(refname:short)%09%(objectname)%09%(worktreepath)";
  return lines(git("for-each-ref", format, "refs/heads")).map((line) => {
    const [name, commit, folder] = line.split("\t");
    return { name, commit, folder };
  });
}

/** 이 맥에서 도는 프로세스들의 현재 폴더. 로캘이 UTF-8이 아니면 lsof가 한글 경로를 \x로 바꿔 적는다 */
function openFolders() {
  const env = { ...process.env, LC_ALL: "C.UTF-8" };
  const { stdout } = spawnSync("lsof", ["-w", "-d", "cwd", "-Fn"], { encoding: "utf8", env });
  const open = lines(stdout ?? "").flatMap((line) => (line.startsWith("n") ? [line.slice(1)] : []));
  if (!open.includes(process.cwd()))
    throw new Error("lsof로 열려 있는 폴더를 알아내지 못해 아무것도 지우지 않았습니다.");
  return open;
}

/** 병합된 폴더를 지우지 않을 까닭. 없으면 null */
function reasonToKeep({ path, locked }, open) {
  if (locked) return "잠겨 있음";
  if (open.some((folder) => folder === path || folder.startsWith(`${path}/`))) return "열려 있음";
  if (!existsSync(path)) return null;
  if (git("-C", path, "status", "--porcelain") !== "") return "커밋하지 않은 변경";
  const backups = join(path, "release/installed-backup");
  return existsSync(backups) && readdirSync(backups).length > 0 ? "설치본 사본이 있음" : null;
}

function tidy(dryRun) {
  try {
    git("fetch", "--quiet", "origin", "main");
  } catch {
    // 전에 받은 main으로 본다. 덜 지울 뿐 더 지우지는 않는다
  }
  const open = openFolders();
  // PR은 병합 커밋으로 들어온다. 그래서 main의 첫 부모 줄에 있는 커밋을 연 폴더는 병합된 것이 아니라 아직 커밋이 없는 새 폴더다
  const mainLine = new Set(lines(git("rev-list", "--first-parent", MAIN)));
  const gone = { folders: [], branches: [] };
  const kept = [];
  const remove = (...command) => {
    if (dryRun) return null;
    try {
      git(...command);
      return null;
    } catch (error) {
      return `지우지 못함: ${error.stderr.trim()}`;
    }
  };

  const removed = new Set();
  for (const folder of workFolders()) {
    const name = basename(folder.path);
    const missing = missingFromMain(folder.commit);
    if (missing > 0 && folder.detached) kept.push(`${name}(main에 없는 커밋 ${missing}개)`);
    if (missing > 0 || mainLine.has(folder.commit)) continue;
    const reason = reasonToKeep(folder, open) ?? remove("worktree", "remove", folder.path);
    if (reason) {
      kept.push(`${name}(${reason})`);
      continue;
    }
    removed.add(folder.path);
    gone.folders.push(name);
  }

  for (const { name, commit, folder } of branches()) {
    if (name === "main") continue;
    const missing = missingFromMain(commit);
    if (missing > 0) kept.push(`${name}(main에 없는 커밋 ${missing}개)`);
    if (missing > 0 || (folder && !removed.has(folder))) continue;
    const reason = remove("branch", "-D", name);
    if (reason) kept.push(`${name}(${reason})`);
    else gone.branches.push(name);
  }
  return { gone, kept };
}

function main(args) {
  // 샌드박스 안의 lsof는 다른 세션을 빼고 답하면서 오류도 내지 않아, 열려 있는 폴더를 지울 수 있다
  if (process.env.SANDBOX_RUNTIME === "1") throw new Error("샌드박스 밖에서 돌리세요.");
  const dryRun = args.includes("--dry-run");
  const { gone, kept } = tidy(dryRun);
  const [removing, keeping] = dryRun ? ["지울", "남길"] : ["지운", "남긴"];
  const report = {
    [`${removing} 폴더`]: gone.folders,
    [`${removing} 브랜치`]: gone.branches,
    [`${keeping} 것`]: kept,
  };
  for (const [title, names] of Object.entries(report)) {
    if (names.length > 0) console.log(`${title}: ${names.join(", ")}`);
  }
}

try {
  main(process.argv.slice(2));
} catch (error) {
  console.error(`정리하지 못했습니다: ${error.message}`);
  process.exitCode = 1;
}
