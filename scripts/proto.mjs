#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const PREFIX = "proto/";
const NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;
const MENTION = /proto\/[a-z0-9]+(?:-[a-z0-9]+)*/gu;
const IMAGE = /!\[[^\]]*\]\([^)\s]+\)|<img\s/u;
const CHECK_ITEM = /^\s*[-*] \[([ xX])\]\s+(.+)$/gmu;
const SECTIONS = { shots: "스크린샷", decided: "정한 것", faked: "가짜로 한 것" };
const KEPT_DOCS = ["GLOSSARY.md", "docs/adr"];

const USAGE = `사용:
  pnpm proto                             진짜 화면을 표본 데이터로 브라우저에 띄운다
  pnpm proto start <이름> "<궁금한 것>"  최신 main에서 ${PREFIX}<이름> 브랜치를 만든다
  pnpm proto done <이슈 번호>            이슈에 남길 것이 다 있으면 그 브랜치를 지운다`;

const git = (root, ...args) => execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
const lines = (text) => text.split("\n").filter(Boolean);

function prototypes(root) {
  const format = "--format=%(refname:short)%09%(worktreepath)";
  return lines(git(root, "for-each-ref", format, `refs/heads/${PREFIX}`)).map((line) => {
    const [branch, checkedOutAt] = line.split("\t");
    return { branch, checkedOutAt };
  });
}

function sectionsOf(body) {
  const [, ...parts] = body.replaceAll("\r\n", "\n").split(/^## +(.+?) *$/mu);
  return new Map(parts.flatMap((title, i) => (i % 2 === 0 ? [[title, parts[i + 1].trim()]] : [])));
}

export function issueProblems(body) {
  const sections = sectionsOf(body);
  const problems = Object.values(SECTIONS)
    .filter((title) => !sections.get(title))
    .map((title) => `이슈에 "## ${title}"이 없거나 비어 있습니다.`);

  const shots = sections.get(SECTIONS.shots);
  if (shots && !IMAGE.test(shots)) problems.push(`"## ${SECTIONS.shots}"에 그림이 없습니다.`);

  const faked = sections.get(SECTIONS.faked);
  if (faked) {
    const items = [...faked.matchAll(CHECK_ITEM)];
    if (items.length === 0) problems.push(`"## ${SECTIONS.faked}"을 체크리스트(- [ ])로 적으세요.`);
    const unanswered = items.filter(([, mark, text]) => mark === " " || text.trim().endsWith(":"));
    problems.push(...unanswered.map(([, , text]) => `답을 정하지 않았습니다: ${text.trim()}`));
  }
  return problems;
}

function branchProblems(root, { branch, checkedOutAt }) {
  const problems = [];
  if (checkedOutAt) {
    problems.push(
      `${branch}를 아직 쓰고 있습니다(${checkedOutAt}). 거기서 main에서 만든 다른 브랜치로 옮긴 뒤 다시 하세요.`,
    );
  }
  if (git(root, "status", "--porcelain", "--", "src")) {
    problems.push("src에 커밋하지 않은 변경이 있습니다. 프로토타입에서 따라온 것이면 그 브랜치에 커밋하세요.");
  }
  const base = git(root, "merge-base", "origin/main", branch);
  const docs = lines(git(root, "diff", "--name-only", base, branch, "--", ...KEPT_DOCS));
  if (docs.length > 0) {
    problems.push(`브랜치와 함께 사라질 문서가 있으니 main에서 만든 브랜치로 옮기세요: ${docs.join(", ")}`);
  }
  return problems;
}

export function start([name = "", ...words], { root = ROOT, install = installPackages } = {}) {
  const question = words.join(" ").trim();
  if (!NAME.test(name)) return [`이름은 영어 소문자, 숫자, 붙임표로 적으세요(예: time-block).\n${USAGE}`];
  if (!question) return [`써 보고 답을 얻을 궁금한 것을 적으세요.\n${USAGE}`];
  if (git(root, "status", "--porcelain")) return ["커밋하지 않은 변경이 있습니다. 먼저 커밋하세요."];

  const branch = PREFIX + name;
  if (prototypes(root).some((prototype) => prototype.branch === branch)) return [`${branch}가 이미 있습니다.`];
  git(root, "fetch", "-q", "origin", "main");
  git(root, "switch", "-q", "--no-track", "-c", branch, "origin/main");
  git(root, "commit", "-q", "--allow-empty", "-m", `궁금한 것: ${question}`);
  install(root);
  console.log(`${branch}를 만들었습니다. \`pnpm proto\`로 띄우세요.`);
  return [];
}

export function done([issue = ""], { root = ROOT, readIssue = readIssueBody } = {}) {
  if (!/^\d+$/u.test(issue)) return [`이슈 번호를 적으세요.\n${USAGE}`];
  const body = readIssue(issue);
  const mentioned = new Set(body.match(MENTION));
  const found = prototypes(root).filter(({ branch }) => mentioned.has(branch));
  if (found.length !== 1) {
    return [`이슈 #${issue} 본문에 지울 ${PREFIX} 브랜치 이름을 하나만 적으세요(지금 ${found.length}개).`];
  }
  const problems = [...issueProblems(body), ...branchProblems(root, found[0])];
  if (problems.length === 0) console.log(git(root, "branch", "-D", found[0].branch));
  return problems;
}

const installPackages = (root) =>
  execFileSync("pnpm", ["install", "--frozen-lockfile"], { cwd: root, stdio: "inherit" });

const readIssueBody = (issue) =>
  execFileSync("gh", ["issue", "view", issue, "--json", "body", "--jq", ".body"], { cwd: ROOT, encoding: "utf8" });

async function serve() {
  const [{ createServer }, { default: react }] = await Promise.all([import("vite"), import("@vitejs/plugin-react")]);
  const server = await createServer({
    configFile: false,
    root: join(ROOT, "scripts/proto"),
    plugins: [react()],
    server: { open: true },
  });
  await server.listen();
  server.printUrls();
  return [];
}

async function main([command, ...args]) {
  if (command === undefined) return serve();
  if (command === "start") return start(args);
  if (command === "done") return done(args);
  return [USAGE];
}

if (import.meta.main) {
  const problems = await main(process.argv.slice(2));
  for (const problem of problems) console.error(problem);
  if (problems.length > 0) process.exitCode = 1;
}
