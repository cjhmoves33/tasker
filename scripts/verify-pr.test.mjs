import { execFile } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join, resolve } from "node:path";
import { promisify } from "node:util";
import { afterAll, describe, expect, it } from "vitest";

const HERE = import.meta.dirname;
const VERIFY_PR = resolve(HERE, "verify-pr.mjs");

/**
 * PR 7의 브랜치는 원격의 feat이다. 방금 push한 때처럼 마지막 커밋은 하나 늦게 답하고, 걸린 자동 병합과 받은 커밋 상태를
 * github.jsonl에 차례로 쌓는다. GH_REFUSES로 시작하는 명령은 거절한다
 */
const FAKE_GH = `
import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";
const [folder, ...args] = process.argv.slice(2);
const command = args.join(" ");
const accept = (event) => appendFileSync(folder + "/github.jsonl", JSON.stringify(event) + "\\n");
const refuse = () => {
  console.error("gh: 거절함");
  process.exit(1);
};
if (process.env.GH_REFUSES && command.startsWith(process.env.GH_REFUSES)) refuse();
if (command.startsWith("pr list")) {
  const git = ["--git-dir", folder + "/origin.git", "rev-parse", "refs/heads/feat~1"];
  const headRefOid = execFileSync("git", git, { encoding: "utf8" }).trim();
  console.log(JSON.stringify([{ number: 7, headRefName: "feat", headRefOid }]));
} else if (command === "pr merge 7 --auto --merge") {
  accept({ autoMerge: 7 });
} else {
  const [api, path, ...flags] = args;
  const commit = /^repos\\/\\{owner\\}\\/\\{repo\\}\\/statuses\\/([0-9a-f]{40})$/.exec(path)?.[1];
  if (api !== "api" || !commit) refuse();
  const fields = Object.fromEntries(flags.filter((flag) => flag !== "-f").map((field) => field.split("=")));
  accept({ commit, ...fields });
}
`;

/** 받은 명령을 commands.txt에 적고, PNPM_DOES에 적힌 대로 파일을 고치거나 커밋하거나 실패한다. 통과한 verify는 진짜 통과 표시를 남긴다 */
const FAKE_PNPM = `
import { execFileSync } from "node:child_process";
import { appendFileSync, writeFileSync } from "node:fs";
import { startPassMark } from ${JSON.stringify(resolve(HERE, "pass-mark.mjs"))};
const [folder, ...args] = process.argv.slice(2);
const command = args.join(" ");
appendFileSync(folder + "/commands.txt", command + "\\n");
const { fails, editsFirst = {}, edits = {}, commits, retried } = JSON.parse(process.env.PNPM_DOES)[command] ?? {};
const write = (files) => Object.entries(files).forEach(([path, text]) => writeFileSync(path, text));
const mark = command === "verify" ? startPassMark(process.cwd()) : null;
write(editsFirst);
mark?.measure();
write(edits);
if (commits) execFileSync("git", ["commit", "-qam", "도는 동안", "--no-gpg-sign"]);
if (fails) process.exit(1);
mark?.finish({ scenarios: 3, seconds: 2, retried });
`;

const run = promisify(execFile);
const folders = [];
afterAll(() => {
  for (const folder of folders) rmSync(folder, { recursive: true, force: true });
});

/** main에서 갈라진 feat 브랜치에 PR을 연 저장소. 원격은 로컬의 bare 저장소다 */
async function pullRequest() {
  const folder = realpathSync(mkdtempSync(join(tmpdir(), "verify-pr-")));
  folders.push(folder);
  const root = join(folder, "work");
  const bin = join(folder, "bin");
  mkdirSync(root);
  mkdirSync(bin);
  for (const [name, source] of Object.entries({ gh: FAKE_GH, pnpm: FAKE_PNPM })) {
    writeFileSync(join(bin, `${name}.mjs`), source);
    writeFileSync(join(bin, name), `#!/bin/sh\nexec "${process.execPath}" "${bin}/${name}.mjs" "${folder}" "$@"\n`);
    chmodSync(join(bin, name), 0o755);
  }

  const git = async (...args) => (await run("git", args, { cwd: root })).stdout.trim();
  const write = (path, text) => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  };
  const commit = async (path, text) => {
    write(path, text);
    await git("add", "-A");
    await git("commit", "-q", "--no-gpg-sign", "-m", path);
    return git("rev-parse", "HEAD");
  };
  const push = async (path, text) => {
    const sha = await commit(path, text);
    await git("push", "-q", "origin", "HEAD");
    return sha;
  };
  const linesOf = (name) => {
    const file = join(folder, name);
    return existsSync(file) ? readFileSync(file, "utf8").trim().split("\n") : [];
  };

  const github = () => linesOf("github.jsonl").map((line) => JSON.parse(line));

  await git("init", "-q", "--bare", "-b", "main", join(folder, "origin.git"));
  await git("init", "-q", "-b", "main");
  await git("config", "user.email", "test@example.com");
  await git("config", "user.name", "test");
  await git("remote", "add", "origin", join(folder, "origin.git"));
  write(".gitignore", "out/\n");
  write("src/a.ts", "export const a = 1;\n");
  await push("AGENTS.md", "안내\n");
  await git("switch", "-q", "-c", "feat");

  return {
    git,
    write,
    commit,
    push,
    /** pnpm verify:pr을 돌린다. pnpmDoes: 가짜 pnpm의 명령마다 할 일, ghRefuses: 거절할 gh 명령의 앞부분 */
    async verifyPr({ pnpmDoes = {}, ghRefuses = "" } = {}) {
      const env = {
        ...process.env,
        PATH: `${bin}${delimiter}${process.env.PATH}`,
        PNPM_DOES: JSON.stringify(pnpmDoes),
        GH_REFUSES: ghRefuses,
      };
      try {
        const { stderr } = await run(process.execPath, [VERIFY_PR], { cwd: root, env });
        return { exitCode: 0, stderr };
      } catch ({ code, stderr }) {
        return { exitCode: code, stderr };
      }
    },
    /** 돌아간 pnpm 명령. 돌아간 차례대로다 */
    commands: () => linesOf("commands.txt"),
    /** GitHub이 받은 자동 병합과 커밋 상태. 받은 차례대로다 */
    github,
    statuses: () => github().filter((event) => "state" in event),
  };
}

const APP = "src/a.ts";
const status = (commit, state) => expect.objectContaining({ commit, state, context: "시나리오" });

// 테스트마다 git과 node를 여러 번 띄운다. 차례로 돌면 pnpm test가 세 배 걸리고, 컴퓨터가 바쁘면 하나가 기본 5초를 넘는다
describe.concurrent("pnpm verify:pr", { timeout: 60_000 }, () => {
  it("pnpm check와 시나리오 전체를 차례로 통과하면 자동 병합을 건 뒤 PR의 마지막 커밋에 성공을 남긴다", async () => {
    const pr = await pullRequest();
    const head = await pr.push(APP, "export const a = 2;\n");
    expect((await pr.verifyPr()).exitCode).toBe(0);
    expect(pr.commands()).toEqual(["check", "verify"]);
    expect(pr.github()).toEqual([
      { autoMerge: 7 },
      { commit: head, state: "success", context: "시나리오", description: "3개 통과(2초)" },
    ]);
  });

  it.each([
    ["이름이 다른 브랜치", ["-c", "review"]],
    ["브랜치 없는 커밋", ["--detach"]],
  ])("%s에서 고쳐 PR 브랜치에 push했어도 PR의 마지막 커밋에 남긴다", async (_, where) => {
    const pr = await pullRequest();
    await pr.push(APP, "export const a = 2;\n");
    await pr.git("switch", "-q", ...where);
    const head = await pr.commit(APP, "export const a = 3;\n");
    await pr.git("push", "-q", "origin", "HEAD:feat");
    expect((await pr.verifyPr()).exitCode).toBe(0);
    expect(pr.statuses()).toEqual([status(head, "success")]);
  });

  it("다시 돌려 통과한 시나리오가 있으면 그 수를 설명에 적는다", async () => {
    const pr = await pullRequest();
    await pr.push(APP, "export const a = 2;\n");
    await pr.verifyPr({ pnpmDoes: { verify: { retried: ["기능/하나", "기능/둘"] } } });
    expect(pr.statuses()).toMatchObject([{ state: "success", description: expect.stringMatching(/2개는 다시 돌려/) }]);
  });

  it("pnpm check가 실패하면 시나리오를 돌리지 않고, 같은 커밋에 전에 남은 성공을 실패로 덮는다", async () => {
    const pr = await pullRequest();
    const head = await pr.push(APP, "export const a = 2;\n");
    await pr.verifyPr();
    expect((await pr.verifyPr({ pnpmDoes: { check: { fails: true } } })).exitCode).not.toBe(0);
    expect(pr.commands()).toEqual(["check", "verify", "check"]);
    expect(pr.statuses()).toEqual([status(head, "success"), status(head, "failure")]);
  });

  it("시나리오가 실패하면 자동 병합을 걸지 않고 실패를 남긴다", async () => {
    const pr = await pullRequest();
    const head = await pr.push(APP, "export const a = 2;\n");
    expect((await pr.verifyPr({ pnpmDoes: { verify: { fails: true } } })).exitCode).not.toBe(0);
    expect(pr.github()).toEqual([status(head, "failure")]);
  });

  it("통과한 뒤 문서만 고친 커밋에는 시나리오를 돌리지 않고 남기고, 앱 코드를 고친 커밋에는 다시 돌린다", async () => {
    const pr = await pullRequest();
    const passed = await pr.push(APP, "export const a = 2;\n");
    await pr.verifyPr();
    const docs = await pr.push("AGENTS.md", "고친 안내\n");
    expect((await pr.verifyPr()).exitCode).toBe(0);
    expect(pr.commands()).toEqual(["check", "verify", "check"]);
    const app = await pr.push(APP, "export const a = 3;\n");
    expect((await pr.verifyPr()).exitCode).toBe(0);
    expect(pr.commands()).toEqual(["check", "verify", "check", "check", "verify"]);
    expect(pr.statuses()).toEqual([status(passed, "success"), status(docs, "success"), status(app, "success")]);
  });

  it("앱 코드가 main과 같은 PR에는 시나리오를 돌리지 않고 남긴다. main이 앱 코드를 바꾸며 앞서 가 있어도 같다", async () => {
    const pr = await pullRequest();
    const head = await pr.push("AGENTS.md", "고친 안내\n");
    await pr.git("switch", "-q", "main");
    await pr.push(APP, "export const a = 2;\n");
    await pr.git("switch", "-q", "feat");
    expect((await pr.verifyPr()).exitCode).toBe(0);
    expect(pr.commands()).toEqual(["check"]);
    expect(pr.statuses()).toEqual([status(head, "success")]);
  });

  it("이 맥이 아는 main이 낡았어도, main의 앱 코드를 되돌리는 PR에는 시나리오를 돌린다", async () => {
    const pr = await pullRequest();
    await pr.git("switch", "-q", "main");
    const old = await pr.git("rev-parse", "HEAD");
    await pr.push(APP, "export const a = 2;\n");
    await pr.git("switch", "-q", "-C", "feat");
    await pr.push(APP, "export const a = 1;\n");
    await pr.git("update-ref", "refs/remotes/origin/main", old);
    expect((await pr.verifyPr()).exitCode).toBe(0);
    expect(pr.commands()).toEqual(["check", "verify"]);
  });

  it("main을 받아 오지 못하면 아무것도 돌리지 않고 남기지 않는다", async () => {
    const pr = await pullRequest();
    await pr.push("AGENTS.md", "고친 안내\n");
    await pr.git("--git-dir=../origin.git", "update-ref", "-d", "refs/heads/main");
    expect((await pr.verifyPr()).exitCode).not.toBe(0);
    expect(pr.commands()).toEqual([]);
    expect(pr.statuses()).toEqual([]);
  });

  it("지금 커밋이 PR의 마지막 커밋과 다르면 아무것도 돌리지 않고 남기지 않는다", async () => {
    const pr = await pullRequest();
    await pr.push(APP, "export const a = 2;\n");
    await pr.commit("AGENTS.md", "push하지 않은 안내\n");
    const { exitCode, stderr } = await pr.verifyPr();
    expect(exitCode).not.toBe(0);
    expect(stderr).toMatch(/push/);
    expect(pr.commands()).toEqual([]);
    expect(pr.statuses()).toEqual([]);
  });

  it("push했어도 열린 PR이 없는 브랜치면 아무것도 돌리지 않고 남기지 않는다", async () => {
    const pr = await pullRequest();
    await pr.push(APP, "export const a = 2;\n");
    await pr.git("switch", "-q", "-c", "other");
    await pr.push(APP, "export const a = 3;\n");
    expect((await pr.verifyPr()).exitCode).not.toBe(0);
    expect(pr.commands()).toEqual([]);
    expect(pr.statuses()).toEqual([]);
  });

  it.each([
    ["고친 파일", "AGENTS.md"],
    ["추적하지 않는 새 파일", "docs/new.md"],
  ])("커밋하지 않은 변경(%s)이 있으면 아무것도 돌리지 않고 남기지 않는다", async (_, path) => {
    const pr = await pullRequest();
    await pr.push(APP, "export const a = 2;\n");
    pr.write(path, "커밋하지 않은 글\n");
    const { exitCode, stderr } = await pr.verifyPr();
    expect(exitCode).not.toBe(0);
    expect(stderr).toMatch(/커밋하지 않은 변경/);
    expect(pr.commands()).toEqual([]);
    expect(pr.statuses()).toEqual([]);
  });

  it.each([
    ["check", "통과해도", {}],
    ["check", "실패해도", { fails: true }],
    ["check", "그 변경을 커밋해도", { commits: true }],
    ["verify", "통과해도", {}],
    ["verify", "실패해도", { fails: true }],
    ["verify", "그 변경을 커밋해도", { commits: true }],
  ])("pnpm %s가 도는 동안 파일이 바뀌면 %s 남기지 않는다", async (command, _, does) => {
    const pr = await pullRequest();
    await pr.push(APP, "export const a = 2;\n");
    const pnpmDoes = { [command]: { edits: { "AGENTS.md": "도는 동안 고친 안내\n" }, ...does } };
    expect((await pr.verifyPr({ pnpmDoes })).exitCode).not.toBe(0);
    expect(pr.commands().at(-1)).toBe(command);
    expect(pr.statuses()).toEqual([]);
  });

  it("앱을 빌드하는 동안 고친 앱 코드를 시나리오가 도는 동안 되돌리면, 시나리오가 통과해도 남기지 않는다", async () => {
    const pr = await pullRequest();
    const committed = "export const a = 2;\n";
    await pr.push(APP, committed);
    const verify = { editsFirst: { [APP]: "export const a = 3;\n" }, edits: { [APP]: committed } };
    expect((await pr.verifyPr({ pnpmDoes: { verify } })).exitCode).not.toBe(0);
    expect(pr.commands()).toEqual(["check", "verify"]);
    expect(pr.statuses()).toEqual([]);
  });

  it.each([
    ["자동 병합을", "pr merge"],
    ["커밋 상태를", "api"],
  ])("GitHub이 %s 받지 않으면 성공을 남기지 않고, 그 오류를 보이며 실패로 끝난다", async (_, ghRefuses) => {
    const pr = await pullRequest();
    await pr.push("AGENTS.md", "고친 안내\n");
    const { exitCode, stderr } = await pr.verifyPr({ ghRefuses });
    expect(exitCode).not.toBe(0);
    expect(stderr).toMatch(/gh: 거절함/);
    expect(pr.statuses()).toEqual([]);
  });
});
