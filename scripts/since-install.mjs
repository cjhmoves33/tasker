#!/usr/bin/env node
// 지난 설치 뒤 병합돼 이번 설치로 들어가는 PR을 보인다. 출력은 에이전트가, release/since-install.html은 사람이 읽는다.
// 사용: pnpm since-install [페이지에 넣을 완료 조건의 번호…]   예: pnpm since-install 119-6 121-4
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const RECORD = /<key>TaskerCommit<\/key>\s*<string>([0-9a-f]{40})(-dirty)?<\/string>/;
const OPEN_CONDITION = /^\s*- \[ \] (.+)$/gm;
const TABLE_OR_IMAGE = /<table[\s>][\s\S]*?<\/table>|<img\s[^>]*>/g;

const read = (command, args) =>
  execFileSync(command, args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
    maxBuffer: 64 * 1024 * 1024,
  }).trim();
const short = (commit) => commit.slice(0, 7);
const inThisRepo = (commit) => spawnSync("git", ["cat-file", "-e", `${commit}^{commit}`]).status === 0;

/** @returns {{ commit: string, note: string } | null} 설치본을 만든 커밋. 가릴 수 없으면 null */
function lastInstall(app) {
  const plist = join(app, "Contents/Info.plist");
  if (!existsSync(plist)) return null;
  const [, commit, dirty] = RECORD.exec(readFileSync(plist, "utf8")) ?? [];
  if (commit && inThisRepo(commit)) return { commit, note: dirty ? "커밋하지 않은 변경도 들어 있음" : "" };
  const builtAt = statSync(plist).mtime;
  const guess = read("git", ["rev-list", "-1", "--first-parent", `--before=${builtAt.toISOString()}`, "HEAD"]);
  if (guess === "") return null;
  const why = commit ? "앱에 적힌 커밋이 이 저장소에 없어" : "앱에 커밋이 적혀 있지 않아";
  return { commit: guess, note: `짐작: ${why} 앱을 만든 시각(${builtAt.toLocaleString("ko-KR")})으로 고름` };
}

function pullRequests(numbers) {
  if (numbers.length === 0) return [];
  const fields = "number title url bodyHTML closingIssuesReferences(first: 20) { nodes { number title url body } }";
  const each = numbers.map((number) => `pr${number}: pullRequest(number: ${number}) { ${fields} }`).join(" ");
  const query = `query($owner: String!, $repo: String!) { repository(owner: $owner, name: $repo) { ${each} } }`;
  const flags = ["-F", "owner={owner}", "-F", "repo={repo}", "-f", `query=${query}`];
  const { data } = JSON.parse(read("gh", ["api", "graphql", ...flags]));
  return Object.values(data.repository).map(({ bodyHTML, closingIssuesReferences, ...pr }) => ({
    ...pr,
    pictures: picturesIn(bodyHTML),
    issues: closingIssuesReferences.nodes.map(({ body, ...issue }) => ({
      ...issue,
      conditions: conditionsIn(issue.number, body),
    })),
  }));
}

const picturesIn = (html) => (html.match(TABLE_OR_IMAGE) ?? []).filter((part) => part.includes("<img"));
const conditionsIn = (issue, body) =>
  Array.from(body.matchAll(OPEN_CONDITION), ([, text], index) => ({ id: `${issue}-${index + 1}`, text }));

function reportOf({ last, head, prs, notHere }) {
  const issueLines = (issue) => [
    `  이슈 #${issue.number} ${issue.title}`,
    `    ${issue.url}`,
    ...issue.conditions.map(({ id, text }) => `    ${id} ${text}`),
  ];
  const prLines = (pr) => [
    "",
    `PR #${pr.number} ${pr.title}`,
    `  ${pr.url}`,
    `  사진 ${pr.pictures.length > 0 ? "있음" : "없음"}`,
    ...pr.issues.flatMap(issueLines),
  ];
  const notHereLines = [
    "",
    `지금 코드에 없는 병합된 PR ${notHere.length}개. 넣으려면 main을 받아 온 뒤 다시 돌린다`,
    ...notHere.map((pr) => `  PR #${pr.number} ${pr.title}`),
  ];
  return [
    `지난 설치 커밋: ${last.commit}${last.note && ` (${last.note})`}`,
    `이번 커밋: ${head}`,
    `이번에 들어가는 PR ${prs.length}개`,
    ...prs.flatMap(prLines),
    ...(notHere.length > 0 ? notHereLines : []),
    "",
  ].join("\n");
}

const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };
const inline = (text) => text.replace(/[&<>"]/g, (char) => ESCAPES[char]).replace(/`([^`]+)`/g, "<code>$1</code>");
const link = ({ number, title, url }) => `<a href="${url}">#${number} ${inline(title)}</a>`;

function pageOf({ last, head, prs }, picked) {
  const issueHtml = (issue) => {
    const conditions = issue.conditions.filter(({ id }) => picked.includes(id));
    const list = conditions.map(({ text }) => `<li>${inline(text)}</li>`).join("\n");
    return `<h3>${link(issue)}</h3>\n${list && `<ul>\n${list}\n</ul>`}`;
  };
  const prHtml = (pr) => `<section>
<h2>${link(pr)}</h2>
${[...pr.issues.map(issueHtml), ...pr.pictures].join("\n")}
</section>`;
  return `<!doctype html>
<html lang="ko">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<title>이번 설치로 바뀌는 것</title>
<style>
:root { color-scheme: light dark; font: 16px/1.6 system-ui, sans-serif; word-break: keep-all; }
body { max-width: 80rem; margin: 2rem auto; padding: 0 1rem; }
section { margin-top: 2rem; border-top: 1px solid GrayText; }
h2 { font-size: 1.25rem; }
h3 { font-size: 1rem; }
table { width: 100%; margin: 1rem 0; border-collapse: collapse; }
th, td { padding: 0.5rem; text-align: left; vertical-align: top; }
img { max-width: 100%; height: auto; }
</style>
<h1>이번 설치로 바뀌는 것</h1>
<p>지난 설치 <code>${short(last.commit)}</code>${last.note && ` (${last.note})`} → 이번 <code>${short(head)}</code>, PR ${prs.length}개</p>
${prs.map(prHtml).join("\n")}
</html>
`;
}

export function sinceInstall(app, picked) {
  const last = lastInstall(app);
  if (last === null) {
    console.log(
      "설치된 앱이 없거나 이 저장소의 첫 커밋보다 먼저 만든 것이라, 지난 설치 뒤 무엇이 바뀌었는지 가릴 수 없다",
    );
    return 0;
  }
  read("git", ["fetch", "-q", "origin", "main"]);
  const merged = JSON.parse(
    read("gh", ["pr", "list", "--state", "merged", "--limit", "1000", "--json", "number,title,mergeCommit"]),
  );
  const mergedIn = (range) => {
    const commits = new Set(read("git", ["rev-list", range]).split("\n"));
    return merged.filter((pr) => commits.has(pr.mergeCommit.oid));
  };
  const changes = {
    last,
    head: read("git", ["rev-parse", "HEAD"]),
    prs: pullRequests(mergedIn(`${last.commit}..HEAD`).map((pr) => pr.number)),
    notHere: mergedIn("HEAD..origin/main"),
  };

  const known = changes.prs.flatMap((pr) => pr.issues.flatMap((issue) => issue.conditions.map(({ id }) => id)));
  const unknown = picked.filter((id) => !known.includes(id));
  if (unknown.length > 0) {
    console.error(`이번에 들어가는 이슈에 없는 완료 조건 번호: ${unknown.join(", ")}. 번호 없이 돌리면 모두 나온다`);
    return 1;
  }

  const page = resolve("release/since-install.html");
  mkdirSync(dirname(page), { recursive: true });
  writeFileSync(page, pageOf(changes, picked));
  console.log(reportOf(changes));
  console.log(`페이지: ${pathToFileURL(page).href}`);
  return 0;
}

if (import.meta.main) process.exitCode = sinceInstall("/Applications/Tasker.app", process.argv.slice(2));
