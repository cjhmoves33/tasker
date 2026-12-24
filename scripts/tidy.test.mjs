import { execFile, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { afterAll, describe, expect, it } from "vitest";

const TIDY = resolve(import.meta.dirname, "tidy.mjs");
const run = promisify(execFile);
const folders = [];
const processes = [];
afterAll(() => {
  for (const each of processes) each.kill();
  for (const folder of folders) rmSync(folder, { recursive: true, force: true });
});

/** main 체크아웃이 있는 저장소. 원격은 로컬의 bare 저장소이고, 작업 폴더는 그 옆에 만든다 */
async function repository() {
  const folder = realpathSync(mkdtempSync(join(tmpdir(), "tidy-")));
  folders.push(folder);
  const root = join(folder, "main");
  mkdirSync(root);
  const gitIn = async (cwd, ...args) => (await run("git", args, { cwd })).stdout.trim();
  const git = (...args) => gitIn(root, ...args);

  await git("init", "-q", "--bare", "-b", "main", join(folder, "origin.git"));
  await git("init", "-q", "-b", "main");
  for (const [key, value] of Object.entries({
    "user.email": "test@example.com",
    "user.name": "test",
    "commit.gpgsign": "false",
  }))
    await git("config", key, value);
  await git("remote", "add", "origin", join(folder, "origin.git"));
  writeFileSync(join(root, ".gitignore"), "release/\n");
  writeFileSync(join(root, "a.txt"), "1\n");
  await git("add", "-A");
  await git("commit", "-q", "-m", "첫 커밋");
  await git("push", "-q", "origin", "main");

  const repo = {
    git,
    folderOf: (name) => join(folder, name),
    commitIn: (name) => gitIn(join(folder, name), "commit", "-q", "--allow-empty", "-m", "변경"),
    /** 새 브랜치를 연 작업 폴더. 이름은 브랜치와 같다 */
    open: (name) => git("worktree", "add", "-q", "-b", name, join(folder, name)),
    /** 커밋 하나를 더해 PR처럼 병합 커밋으로 원격의 main에 넣는다. 이 저장소가 아는 origin/main은 그대로다 */
    async merge(name) {
      const known = await git("rev-parse", "origin/main");
      await repo.commitIn(name);
      await git("merge", "-q", "--no-ff", "-m", `Merge ${name}`, name);
      await git("push", "-q", "origin", "main");
      await git("update-ref", "refs/remotes/origin/main", known);
    },
    branches: async () => (await git("for-each-ref", "--format=%(refname:short)", "refs/heads")).split("\n"),
    /** 그 폴더에서 도는 프로세스를 띄운다 */
    async use(name) {
      const child = spawn("sleep", ["60"], { cwd: join(folder, name), stdio: "ignore" });
      processes.push(child);
      await new Promise((started) => child.once("spawn", started));
    },
    async tidy({ args = [], cwd = root, sandbox = "" } = {}) {
      const env = { ...process.env, LC_ALL: "C", SANDBOX_RUNTIME: sandbox };
      const result = await run(process.execPath, [TIDY, ...args], { cwd, env }).catch((error) => error);
      return { exitCode: result.code ?? 0, stdout: result.stdout, stderr: result.stderr };
    },
  };
  return repo;
}

async function withMerged(name) {
  const repo = await repository();
  await repo.open(name);
  await repo.merge(name);
  return repo;
}

describe.concurrent("병합된 작업 폴더와 브랜치 정리", { timeout: 60_000 }, () => {
  it("병합된 작업 폴더와 그 브랜치를 지우고 알린다. 다시 돌리면 할 일도 알릴 것도 없다", async () => {
    const repo = await withMerged("issue-1");
    expect(await repo.tidy()).toEqual({
      exitCode: 0,
      stdout: "지운 폴더: issue-1\n지운 브랜치: issue-1\n",
      stderr: "",
    });
    expect(existsSync(repo.folderOf("issue-1"))).toBe(false);
    expect(await repo.branches()).toEqual(["main"]);
    expect(await repo.tidy()).toEqual({ exitCode: 0, stdout: "", stderr: "" });
  });

  it("병합된 커밋으로 옮겨 둔 채 남은 폴더도 지운다", async () => {
    const repo = await withMerged("issue-1");
    await repo.git("worktree", "add", "-q", "--detach", repo.folderOf("agent"), "issue-1");
    expect((await repo.tidy()).stdout).toContain("지운 폴더: agent, issue-1\n");
    expect(existsSync(repo.folderOf("agent"))).toBe(false);
  });

  it("폴더는 이미 없고 git의 기록만 남았으면 기록과 브랜치를 지운다", async () => {
    const repo = await withMerged("issue-1");
    rmSync(repo.folderOf("issue-1"), { recursive: true });
    expect((await repo.tidy()).stdout).toBe("지운 폴더: issue-1\n지운 브랜치: issue-1\n");
    expect(await repo.git("worktree", "list", "--porcelain")).not.toContain("issue-1");
  });

  it("폴더 없이 남은 브랜치는 main에 없는 커밋이 없을 때만 지운다", async () => {
    const repo = await withMerged("issue-1");
    await repo.git("branch", "agent-leftover");
    await repo.open("closed");
    await repo.commitIn("closed");
    await repo.git("worktree", "remove", repo.folderOf("closed"));
    expect((await repo.tidy()).stdout).toBe(
      "지운 폴더: issue-1\n지운 브랜치: agent-leftover, issue-1\n남긴 것: closed(main에 없는 커밋 1개)\n",
    );
    expect(await repo.branches()).toEqual(["closed", "main"]);
  });

  it("커밋을 아직 하지 않은 새 작업 폴더는 건드리지도 알리지도 않는다", async () => {
    const repo = await withMerged("issue-1");
    await repo.open("fresh");
    expect((await repo.tidy()).stdout).not.toContain("fresh");
    expect(existsSync(repo.folderOf("fresh"))).toBe(true);
    expect(await repo.branches()).toEqual(["fresh", "main"]);
  });

  it.each([
    ["병합한 뒤 더한 커밋", "main에 없는 커밋 1개", (repo) => repo.commitIn("한글 폴더")],
    ["고친 파일", "커밋하지 않은 변경", (repo) => writeFileSync(join(repo.folderOf("한글 폴더"), "a.txt"), "2\n")],
    ["새 파일", "커밋하지 않은 변경", (repo) => writeFileSync(join(repo.folderOf("한글 폴더"), "new.txt"), "1\n")],
    ["그 폴더에서 도는 프로세스", "열려 있음", (repo) => repo.use("한글 폴더")],
    ["잠금", "잠겨 있음", (repo) => repo.git("worktree", "lock", repo.folderOf("한글 폴더"))],
    [
      "설치본 사본",
      "설치본 사본이 있음",
      (repo) =>
        mkdirSync(join(repo.folderOf("한글 폴더"), "release/installed-backup/Tasker-1.app"), { recursive: true }),
    ],
  ])("병합된 폴더라도 브랜치와 함께 남기고 까닭을 알린다: %s", async (_, reason, arrange) => {
    const repo = await repository();
    await repo.git("worktree", "add", "-q", "-b", "issue-1", repo.folderOf("한글 폴더"));
    await repo.commitIn("한글 폴더");
    await repo.git("merge", "-q", "--no-ff", "-m", "Merge", "issue-1");
    await repo.git("push", "-q", "origin", "main");
    await arrange(repo);
    const { exitCode, stdout } = await repo.tidy();
    expect(exitCode).toBe(0);
    expect(stdout).toMatch(new RegExp(`^남긴 것: (issue-1|한글 폴더)\\(${reason}\\)\\n$`));
    expect(existsSync(repo.folderOf("한글 폴더"))).toBe(true);
    expect(await repo.branches()).toEqual(["issue-1", "main"]);
  });

  it("지금 세션이 열린 폴더는 병합됐어도 남긴다", async () => {
    const repo = await withMerged("issue-1");
    expect((await repo.tidy({ cwd: repo.folderOf("issue-1") })).stdout).toBe("남긴 것: issue-1(열려 있음)\n");
    expect(existsSync(repo.folderOf("issue-1"))).toBe(true);
  });

  it("main 체크아웃이 병합된 브랜치를 열고 있어도 그 폴더와 브랜치는 그대로다", async () => {
    const repo = await withMerged("issue-1");
    await repo.git("worktree", "remove", repo.folderOf("issue-1"));
    await repo.git("switch", "-q", "issue-1");
    expect((await repo.tidy()).stdout).toBe("");
    expect(await repo.branches()).toEqual(["issue-1", "main"]);
  });

  it("--dry-run은 지울 것을 보이기만 한다", async () => {
    const repo = await withMerged("issue-1");
    expect((await repo.tidy({ args: ["--dry-run"] })).stdout).toBe("지울 폴더: issue-1\n지울 브랜치: issue-1\n");
    expect(existsSync(repo.folderOf("issue-1"))).toBe(true);
    expect(await repo.branches()).toEqual(["issue-1", "main"]);
  });

  it("원격에 닿지 못하면 전에 받은 main에 병합된 것만 지운다", async () => {
    const repo = await withMerged("issue-1");
    await repo.git("fetch", "-q", "origin", "main");
    await repo.open("issue-2");
    await repo.merge("issue-2");
    await repo.git("remote", "set-url", "origin", repo.folderOf("없는 저장소"));
    expect((await repo.tidy()).stdout).toBe(
      "지운 폴더: issue-1\n지운 브랜치: issue-1\n남긴 것: issue-2(main에 없는 커밋 1개)\n",
    );
  });

  it("샌드박스 안에서는 다른 세션이 연 폴더가 보이지 않으므로, 아무것도 지우지 않고 실패로 끝난다", async () => {
    const repo = await withMerged("issue-1");
    const { exitCode, stdout, stderr } = await repo.tidy({ sandbox: "1" });
    expect({ exitCode, stdout }).toEqual({ exitCode: 1, stdout: "" });
    expect(stderr).toContain("샌드박스 밖에서");
    expect(existsSync(repo.folderOf("issue-1"))).toBe(true);
  });
});
