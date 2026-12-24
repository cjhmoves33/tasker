import { execFile } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { afterAll, describe, expect, it } from "vitest";

/** 이 맥에 설치된 앱 대신 받은 앱을 본다 */
const RUN_WITH_APP = `
import { sinceInstall } from ${JSON.stringify(pathToFileURL(resolve(import.meta.dirname, "since-install.mjs")))};
const [app, ...picked] = process.argv.slice(1);
process.exitCode = sinceInstall(app, picked);
`;

/** 병합된 PR은 merged.json에 있다. GitHub처럼 물은 항목만 답하고, 자세한 것은 질의에 든 PR만 답하며, PR이 들지 않은 질의는 거절한다 */
const FAKE_GH = `
import { readFileSync } from "node:fs";
const [folder, ...args] = process.argv.slice(2);
const merged = JSON.parse(readFileSync(folder + "/merged.json", "utf8"));
const only = (pr, asks) => Object.fromEntries(Object.entries(pr).filter(([field]) => asks(field)));
if (args[0] === "pr") {
  const fields = args[args.indexOf("--json") + 1].split(",");
  console.log(JSON.stringify(merged.map((pr) => only(pr, (field) => fields.includes(field)))));
} else {
  const query = args.find((arg) => arg.startsWith("query="));
  const asked = [...query.matchAll(/(\\w+): pullRequest\\(number: (\\d+)\\)/g)];
  if (asked.length === 0) throw new Error("gh: 고른 항목이 없는 질의라 거절함");
  const answer = ([, alias, number]) => {
    const pr = merged.find((each) => each.number === Number(number));
    return [alias, only(pr, (field) => new RegExp("\\\\b" + field + "\\\\b").test(query))];
  };
  console.log(JSON.stringify({ data: { repository: Object.fromEntries(asked.map(answer)) } }));
}
`;

const run = promisify(execFile);
const folders = [];
afterAll(() => {
  for (const folder of folders) rmSync(folder, { recursive: true, force: true });
});

const time = (hour) => new Date(Date.UTC(2026, 0, 1, hour));

/** 0시에 첫 커밋을 한 저장소. 원격은 로컬의 bare 저장소다 */
async function repository() {
  const folder = realpathSync(mkdtempSync(join(tmpdir(), "since-install-")));
  folders.push(folder);
  const [root, bin, app, page] = ["work", "bin", "Tasker.app", "work/release/since-install.html"].map((path) =>
    join(folder, path),
  );
  for (const path of [root, bin]) mkdirSync(path);
  writeFileSync(join(bin, "gh.mjs"), FAKE_GH);
  writeFileSync(join(bin, "gh"), `#!/bin/sh\nexec "${process.execPath}" "${bin}/gh.mjs" "${folder}" "$@"\n`);
  chmodSync(join(bin, "gh"), 0o755);

  const gitAt = async (hour, ...args) => {
    const env = { ...process.env, GIT_COMMITTER_DATE: time(hour).toISOString() };
    return (await run("git", args, { cwd: root, env })).stdout.trim();
  };
  const git = (...args) => gitAt(0, ...args);
  const merged = [];

  await git("init", "-q", "--bare", "-b", "main", join(folder, "origin.git"));
  await git("init", "-q", "-b", "main");
  for (const [key, value] of Object.entries({
    "user.email": "test@example.com",
    "user.name": "test",
    "commit.gpgsign": "false",
  }))
    await git("config", key, value);
  await git("remote", "add", "origin", join(folder, "origin.git"));
  await git("commit", "-q", "--allow-empty", "-m", "첫 커밋");
  const first = await git("rev-parse", "HEAD");

  return {
    git,
    /** 첫 커밋에서 갈라져 committed시에 커밋한 PR을 hour시에 main에 병합하고, 병합 커밋을 돌려준다 */
    async merge(hour, { number, committed = hour, title = `변경 ${number}`, bodyHTML = "", issues = [] }) {
      await git("switch", "-q", "-c", `pr-${number}`, first);
      await gitAt(committed, "commit", "-q", "--allow-empty", "-m", title);
      await git("switch", "-q", "main");
      await gitAt(hour, "merge", "-q", "--no-ff", "-m", `Merge ${number}`, `pr-${number}`);
      await git("push", "-q", "origin", "main");
      const oid = await git("rev-parse", "HEAD");
      const nodes = issues.map((issue) => ({ url: `https://example.com/issues/${issue.number}`, ...issue }));
      const url = `https://example.com/pull/${number}`;
      merged.push({ number, title, url, bodyHTML, mergeCommit: { oid }, closingIssuesReferences: { nodes } });
      return oid;
    },
    /** builtAt시에 만든 앱을 설치한다. record: 앱에 적힌 커밋 */
    install({ builtAt = 0, record }) {
      const plist = join(app, "Contents/Info.plist");
      mkdirSync(join(app, "Contents"), { recursive: true });
      const entry = record ? `    <key>TaskerCommit</key>\n    <string>${record}</string>\n` : "";
      writeFileSync(
        plist,
        `<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0">\n  <dict>\n    <key>CFBundleName</key>\n    <string>Tasker</string>\n${entry}  </dict>\n</plist>\n`,
      );
      utimesSync(plist, time(builtAt), time(builtAt));
    },
    /** pnpm since-install을 돌린다. page: 만들어진 페이지의 HTML. 만들지 않았으면 null */
    async sinceInstall(...picked) {
      writeFileSync(join(folder, "merged.json"), JSON.stringify(merged));
      const env = { ...process.env, PATH: `${bin}${delimiter}${process.env.PATH}` };
      const args = ["--input-type=module", "-e", RUN_WITH_APP, app, ...picked];
      const {
        code = 0,
        stdout,
        stderr,
      } = await run(process.execPath, args, { cwd: root, env }).catch((error) => error);
      return { exitCode: code, stdout, stderr, page: existsSync(page) ? readFileSync(page, "utf8") : null };
    },
    pageUrl: pathToFileURL(page).href,
  };
}

const ISSUE = {
  number: 7,
  title: "태그 <b>고치기</b>",
  body: "## 완료 조건\r\n\r\n- [ ] `a < b`가 보인다\r\n- [x] 이미 본 것\r\n\r\n## 사람이 설치본에서 확인할 것\r\n\r\n- [ ] 메일 앱이 열린다\r\n",
};

describe.concurrent("pnpm since-install", { timeout: 60_000 }, () => {
  it("앱에 적힌 커밋 뒤에 병합된 PR만 이슈, 완료 조건과 함께 알리고, 끝에 페이지의 주소를 알린다", async () => {
    const repo = await repository();
    const record = await repo.merge(1, { number: 1 });
    await repo.merge(2, { number: 2, issues: [ISSUE] });
    const head = await repo.merge(3, { number: 3, title: "이슈 없는 PR" });
    repo.install({ record });
    const { exitCode, stdout, page } = await repo.sinceInstall();
    expect(exitCode).toBe(0);
    expect(stdout).toContain(record);
    expect(stdout).toContain(head);
    expect(stdout).not.toMatch(/짐작/);
    expect(stdout).not.toMatch(/PR #1 /);
    expect(stdout).toMatch(/PR #2 변경 2\n.*https:\/\/example\.com\/pull\/2\n/);
    expect(stdout).toMatch(/#7 태그 <b>고치기<\/b>\n.*https:\/\/example\.com\/issues\/7\n/);
    expect(stdout).toMatch(/7-1 `a < b`가 보인다\n.*7-2 메일 앱이 열린다\n/);
    expect(stdout).not.toMatch(/이미 본 것/);
    expect(stdout).toMatch(/PR #3 이슈 없는 PR\n/);
    expect(stdout.trim().split("\n").at(-1)).toContain(repo.pageUrl);
    expect(page).toContain("이슈 없는 PR");
    expect(page).not.toContain("변경 1");
    expect(page).not.toContain("메일 앱이 열린다");
  });

  it("고른 완료 조건만 페이지에 넣고, 제목과 완료 조건의 <는 글자로 보인다", async () => {
    const repo = await repository();
    repo.install({ record: await repo.git("rev-parse", "HEAD") });
    await repo.merge(1, { number: 1, title: "<img> 태그", issues: [ISSUE] });
    const one = await repo.sinceInstall("7-1");
    expect(one.page).toContain("&lt;img&gt; 태그");
    expect(one.page).toContain("태그 &lt;b&gt;고치기&lt;/b&gt;");
    expect(one.page).toContain("<code>a &lt; b</code>가 보인다");
    expect(one.page).not.toContain("메일 앱이 열린다");
    expect(one.stdout).toContain("메일 앱이 열린다");
    expect((await repo.sinceInstall("7-1", "7-2")).page).toContain("메일 앱이 열린다");
  });

  it("이번에 들어가는 이슈에 없는 완료 조건 번호를 주면 그 번호를 알리고 실패한다", async () => {
    const repo = await repository();
    repo.install({ record: await repo.git("rev-parse", "HEAD") });
    await repo.merge(1, { number: 1, issues: [ISSUE] });
    const { exitCode, stderr, page } = await repo.sinceInstall("7-1", "7-3");
    expect(exitCode).not.toBe(0);
    expect(stderr).toContain("7-3");
    expect(stderr).not.toContain("7-1");
    expect(page).toBeNull();
  });

  it("PR 본문에서 사진이 든 표는 표째로, 표 밖의 사진은 하나씩 페이지에 넣고 다른 글은 넣지 않는다", async () => {
    const repo = await repository();
    repo.install({ record: await repo.git("rev-parse", "HEAD") });
    const shots = `<table role="table">\n<tr><th>전</th><th>후</th></tr>\n<tr><td><img src="before.png"></td><td><img src="after.png"></td></tr>\n</table>`;
    const alone = `<img src="alone.png" style="max-width: 100%;">`;
    const numbers = "<table><tr><td>사진 없는 표</td></tr></table>";
    await repo.merge(1, { number: 1, bodyHTML: `<p>본문 글</p>${numbers}\n${shots}\n<p><a href="#">${alone}</a></p>` });
    await repo.merge(2, { number: 2, bodyHTML: numbers });
    const { stdout, page } = await repo.sinceInstall();
    expect(page).toContain(shots);
    expect(page).toContain(alone);
    expect(page.match(/<img/g)).toHaveLength(3);
    expect(page).not.toMatch(/본문 글|사진 없는 표/);
    expect(stdout).toMatch(/PR #1 .*\n.*\n +사진 있음/);
    expect(stdout).toMatch(/PR #2 .*\n.*\n +사진 없음/);
  });

  it.each([
    ["커밋이 적혀 있지 않은", undefined],
    ["이 저장소에 없는 커밋이 적힌", "0123456789".repeat(4)],
  ])("%s 앱은 만든 시각에 main이 있던 커밋으로 짐작하고, 짐작이라고 밝힌다", async (_, record) => {
    const repo = await repository();
    const guess = await repo.merge(1, { number: 1 });
    await repo.merge(4, { number: 2, committed: 2 });
    repo.install({ record, builtAt: 3 });
    const { exitCode, stdout, page } = await repo.sinceInstall();
    expect(exitCode).toBe(0);
    expect(stdout).toMatch(new RegExp(`${guess}.*짐작`));
    expect(page).toMatch(/짐작/);
    expect(stdout).toMatch(/PR #2 /);
    expect(stdout).not.toMatch(/PR #1 /);
  });

  it("커밋하지 않은 변경을 넣어 만든 앱도 적힌 커밋을 읽고 그렇다고 밝히며, 새로 들어가는 PR이 없어도 성공한다", async () => {
    const repo = await repository();
    const commit = await repo.merge(1, { number: 1 });
    repo.install({ record: `${commit}-dirty` });
    const { exitCode, stdout } = await repo.sinceInstall();
    expect(exitCode).toBe(0);
    expect(stdout).toMatch(new RegExp(`${commit} .*커밋하지 않은 변경`));
    expect(stdout).not.toMatch(/짐작|PR #1 /);
  });

  it("설치된 앱이 없거나 첫 커밋보다 먼저 만든 앱이면, 가릴 수 없다고 알리고 성공으로 끝난다", async () => {
    const repo = await repository();
    await repo.merge(1, { number: 1 });
    const none = await repo.sinceInstall();
    repo.install({ builtAt: -1 });
    const old = await repo.sinceInstall();
    for (const { exitCode, stdout } of [none, old]) {
      expect(exitCode).toBe(0);
      expect(stdout).toMatch(/가릴 수 없다/);
    }
  });

  it("main에 병합됐지만 지금 코드에 없는 PR은, 이 맥이 아는 main이 낡았어도 들어가는 PR과 나눠 알린다", async () => {
    const repo = await repository();
    repo.install({ record: await repo.git("rev-parse", "HEAD") });
    const head = await repo.merge(1, { number: 1 });
    await repo.merge(2, { number: 2 });
    await repo.git("reset", "-q", "--hard", head);
    await repo.git("update-ref", "refs/remotes/origin/main", head);
    const { stdout, page } = await repo.sinceInstall();
    const [entering, notHere] = stdout.split("지금 코드에 없는 병합된 PR");
    expect(entering).toMatch(/PR #1 /);
    expect(entering).not.toMatch(/PR #2 /);
    expect(notHere).toMatch(/PR #2 /);
    expect(page).not.toContain("변경 2");
  });
});
