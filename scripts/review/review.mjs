import { execFileSync } from "node:child_process";
import { z } from "zod";
import { appChanged, git } from "../verify-gate.mjs";
import { changedChecks } from "./changedChecks.mjs";
import { chooseMore, requiredReviews } from "./choose.mjs";
import { askClaude, EFFORT, ReviewStopped } from "./claude.mjs";
import {
  changedFiles,
  diffText,
  issueNumbers,
  issuesOf,
  pathsOf,
  readGithubIssue,
  splitByFolder,
  takeSnapshot,
} from "./materials.mjs";
import { KINDS, reviewPrompt } from "./prompts.mjs";
import { isHandedOver, MAX_ROUNDS, newState, openFindings, readAllStates, readState, writeState } from "./state.mjs";
import { summaryOf } from "./summary.mjs";

const MAX_AT_ONCE = 8;
const ATTEMPTS = 2;
const LEVEL = { high: "높음", medium: "보통", low: "낮음" };

const level = z.enum(["high", "medium", "low"]);
const FINDINGS = z.array(
  z.object({
    file: z.string(),
    line: z.number().int().nullable(),
    title: z.string(),
    detail: z.string(),
    severity: level,
    confidence: level,
  }),
);
const CHECKS = z.array(
  z.object({
    id: z.number().int(),
    verdict: z.enum(["requirement", "equivalent", "unjustified", "unclear"]),
    quote: z.string(),
    reason: z.string(),
  }),
);
const PRIOR = z.array(z.object({ id: z.number().int(), verdict: z.enum(["fixed", "remains"]), reason: z.string() }));

const answerSchema = ({ checks, prior }) =>
  z.object({
    findings: FINDINGS,
    ...(checks.length > 0 && { checks: CHECKS }),
    ...(prior.length > 0 && { prior: PRIOR }),
  });

const unanswered = (asked, answers = []) =>
  asked.filter(({ id }) => !answers.some((answer) => answer.id === id && answer.reason.trim() !== ""));

/** 묻지 않은 번호를 적은 답은 버린다. 남이 맡은 지적을 닫거나 없는 지적을 가리킬 수 있다 */
const answersTo = (asked, answers = []) =>
  asked.map(({ id }) => answers.find((answer) => answer.id === id && answer.reason.trim() !== ""));

function canRun(root, args) {
  try {
    execFileSync("git", args, { cwd: root, stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}
const isAncestor = (root, commit, of) => canRun(root, ["merge-base", "--is-ancestor", commit, of]);

/** 지난 리뷰의 변경이 이미 main에 들어갔는가. 같은 이름의 브랜치로 새 일을 시작한 것이다 */
function alreadyMerged(root, { base, tree }, newBase) {
  if (base === newBase) return false;
  const paths = pathsOf(changedFiles(root, base, tree));
  return git(root, ["diff", "--name-only", tree, newBase, "--", ...paths]) === "";
}

/** 리뷰하던 브랜치의 이름을 바꾸거나 그 위에 새 브랜치를 만들었으면 그 기록을 이어받는다. 이름만 바꿔 남은 지적을 버리지 못하게 한다 */
function inheritedState(root, { branch, base }) {
  const found = readAllStates(root).find(
    ({ reviewed }) => reviewed && isAncestor(root, reviewed.head, "HEAD") && !isAncestor(root, reviewed.head, base),
  );
  return found && { ...found, branch };
}

function stateFor(root, snapshot) {
  const state = readState(root, snapshot.branch) ?? inheritedState(root, snapshot) ?? newState(snapshot.branch);
  if (state.reviewed === null) return state;
  // 사본은 어느 커밋에도 없을 수 있어 git이 몇 주 뒤 지운다. 견줄 수 없으니 처음부터 리뷰한다
  if (!canRun(root, ["cat-file", "-e", state.reviewed.tree])) return startOver(state);
  return alreadyMerged(root, state.reviewed, snapshot.base) ? newState(snapshot.branch) : state;
}

const startOver = (state) => ({ ...state, reviewed: null, pending: null, fixing: false });

/** 리뷰가 도는 동안 다른 프로세스(pnpm review rebut)가 남긴 반박을 덮어쓰지 않는다 */
function save(root, state) {
  for (const { id, status, reason } of readState(root, state.branch)?.findings ?? []) {
    const finding = state.findings.find((known) => known.id === id);
    if (status === "rebutted" && finding?.status === "open") Object.assign(finding, { status, reason });
  }
  writeState(root, state);
}

/** 지난 리뷰 뒤 바뀐 파일. 그 사이 합친 main의 변경은 이 브랜치가 건드린 파일의 것만 남는다 */
function filesSince(root, { reviewed }, { base, tree }) {
  const ours = new Set([
    ...pathsOf(changedFiles(root, base, tree)),
    ...pathsOf(changedFiles(root, reviewed.base, reviewed.tree)),
  ]);
  return changedFiles(root, reviewed.tree, tree).filter((file) => pathsOf([file]).some((path) => ours.has(path)));
}

const checksBetween = (root, from, to) => changedChecks(root, from, to, changedFiles(root, from, to));

/** 바뀐 기존 검사 가운데 지난 리뷰 때와 달라진 것 */
function checksSince(root, { reviewed }, checks) {
  if (reviewed === null) return checks;
  const before = new Set(checksBetween(root, reviewed.base, reviewed.tree).map((check) => JSON.stringify(check)));
  return checks.filter((check) => !before.has(JSON.stringify(check)));
}

async function planRound({ root, snapshot, state, ask }) {
  const from = state.reviewed?.tree ?? snapshot.base;
  const files = state.reviewed ? filesSince(root, state, snapshot) : changedFiles(root, snapshot.base, snapshot.tree);
  const allChecks = checksBetween(root, snapshot.base, snapshot.tree);
  const checks = checksSince(root, state, allChecks).map((check, i) => ({ id: i + 1, ...check }));
  const stillChanged = ({ file, name }) => allChecks.some((check) => check.file === file && check.name === name);
  state.unclear = state.unclear.filter(stillChanged);
  if (files.length === 0 && checks.length === 0) return null;

  const groups = splitByFolder(files);
  const required = requiredReviews(root, from, snapshot.tree, files, { split: groups.length > 1 });
  const reviews = required.map((review) => ({ ...review, by: "규칙" }));
  const add = (kind, by, why) => reviews.some((review) => review.kind === kind) || reviews.push({ kind, by, why });
  for (const { kind } of state.fixing ? state.findings : openFindings(state))
    add(kind, "규칙", "지난 리뷰에서 지적이 나왔다");
  if (!state.fixing) {
    const materials = { files, diff: diffText(root, from, snapshot.tree, files), issues: state.issues };
    const choice = await chooseMore({ ask, cwd: root, required, materials });
    for (const { kind, why } of choice.added) add(kind, "Claude", why);
    state.chooserFailed = choice.failed ?? state.chooserFailed;
    state.asks.push({ kind: "고르기", models: choice.models, costUsd: choice.costUsd });
  }

  const groupOf = (path) =>
    Math.max(
      0,
      groups.findIndex((group) => pathsOf(group).includes(path)),
    );
  const jobs = reviews.flatMap((review) => {
    const prior = openFindings(state).filter(({ kind }) => kind === review.kind);
    if (review.kind !== "basic") return [{ ...review, paths: files.map(({ path }) => path), checks: [], prior }];
    return groups.map((group, index) => ({
      ...review,
      part: { index, count: groups.length },
      paths: group.map(({ path }) => path),
      checks: state.issues.length === 0 ? [] : checks.filter(({ file }) => groupOf(file) === index),
      prior: prior.filter(({ file }) => groupOf(file) === index),
    }));
  });
  return { tree: snapshot.tree, from, checks, jobs: jobs.map((job) => ({ ...job, result: null })) };
}

async function runJob(job, { root, snapshot, state, plan, ask }) {
  const mine = changedFiles(root, plan.from, snapshot.tree).filter(({ path }) => job.paths.includes(path));
  const prompt = reviewPrompt({
    kind: job.kind,
    part: job.part,
    isSinceLast: plan.from !== snapshot.base,
    files: changedFiles(root, snapshot.base, snapshot.tree),
    diff: diffText(root, plan.from, snapshot.tree, mine),
    issues: state.issues,
    checks: job.checks,
    prior: job.prior.map(({ id, file, line, title, detail }) => ({ id, file, line, title, detail })),
  });
  let missing = [];
  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    const { answer, models, costUsd } = await ask({
      prompt,
      schema: answerSchema(job),
      effort: EFFORT.review,
      cwd: root,
    });
    state.asks.push({ kind: job.kind, models, costUsd });
    missing = [...unanswered(job.checks, answer.checks), ...unanswered(job.prior, answer.prior)];
    if (missing.length === 0)
      return {
        findings: answer.findings,
        checks: answersTo(job.checks, answer.checks),
        prior: answersTo(job.prior, answer.prior),
      };
  }
  throw new ReviewStopped(`답해야 할 것 가운데 ${missing.length}개의 답이 빠졌다`);
}

async function runJobs(jobs, run) {
  const waiting = [...jobs];
  const worker = async () => {
    for (let job = waiting.shift(); job; job = waiting.shift()) await run(job);
  };
  await Promise.all(Array.from({ length: MAX_AT_ONCE }, worker));
}

const jobName = ({ kind, part }) =>
  part && part.count > 1 ? `${KINDS[kind].name} ${part.index + 1}/${part.count}` : KINDS[kind].name;

// 마크다운 표시와 띄어쓰기는 옮기며 달라지기 쉬워 글자와 숫자만 견준다
const lettersOf = (text) => text.replace(/[^\p{L}\p{N}]/gu, "");
// 이보다 짧으면 긴 이슈에 우연히 들어 있을 수 있다
const SHORTEST_QUOTE = 8;

function quotesIssue(quote, issues) {
  const letters = lettersOf(quote);
  return (
    letters.length >= SHORTEST_QUOTE &&
    issues.some(({ title, body }) => lettersOf(`${title} ${body}`).includes(letters))
  );
}

const NOTHING_WRONG = {};

function outcomeOf({ file, name }, answer, issues) {
  if (issues.length === 0) return { unclear: { file, name, reason: "이슈가 없어 견줄 요구 사항이 없다" } };
  if (answer.verdict === "unclear") return { unclear: { file, name, reason: answer.reason } };
  if (answer.verdict === "equivalent") return NOTHING_WRONG;
  if (answer.verdict === "requirement" && quotesIssue(answer.quote, issues)) return NOTHING_WRONG;
  const madeUp = `\n근거로 든 문장이 이슈에 없거나 너무 짧다: ${answer.quote || "빈 글"}`;
  const detail = answer.verdict === "requirement" ? answer.reason + madeUp : answer.reason;
  const title = `기존 검사를 바꿀 근거가 요구 사항에 없다: ${name}`;
  return { finding: { file, line: null, title, detail, severity: "high", confidence: "medium" } };
}

function applyRound(state, plan) {
  const addFinding = (kind, finding) =>
    state.findings.push({ id: state.findings.length + 1, kind, ...finding, status: "open" });
  const answers = plan.jobs.flatMap((job) => job.result.checks);
  state.unclear = state.unclear.filter(
    ({ file, name }) => !plan.checks.some((check) => check.file === file && check.name === name),
  );
  for (const check of plan.checks) {
    const answer = answers.find(({ id }) => id === check.id);
    const { finding, unclear } = outcomeOf(check, answer, state.issues);
    if (unclear) state.unclear.push(unclear);
    if (finding) addFinding("basic", finding);
  }
  for (const job of plan.jobs) {
    for (const { id, verdict, reason } of job.result.prior) {
      const finding = openFindings(state).find((open) => open.id === id);
      if (finding === undefined) continue;
      if (verdict === "fixed") finding.status = "fixed";
      else finding.detail += `\n다시 본 결과: ${reason}`;
    }
    for (const finding of job.result.findings) addFinding(job.kind, finding);
    state.runs.push({ kind: job.kind, by: job.by, why: job.why });
  }
}

async function reviewRound(context) {
  const { root, snapshot, state, log } = context;
  if (state.pending?.tree !== snapshot.tree) {
    if (!state.fixing) state.rounds = 0;
    state.passed = false;
    state.pending = await planRound(context);
    save(root, state);
  }
  const plan = state.pending;
  if (plan === null) return log("지난 리뷰 뒤 이 브랜치가 바꾼 것이 없어 다시 리뷰하지 않는다.");
  if (state.issues.length === 0) log("커밋에 이슈 번호가 없어 요구 사항과 견주지 못한다.");
  log(`\n리뷰 ${state.rounds + 1}번째: ${plan.jobs.map(jobName).join(", ")}`);
  const failures = [];
  await runJobs(
    plan.jobs.filter((job) => job.result === null),
    async (job) => {
      const started = Date.now();
      try {
        job.result = await runJob(job, { ...context, plan });
        const seconds = Math.round((Date.now() - started) / 1000);
        log(`  ${jobName(job)}: 지적 ${job.result.findings.length}개 (${seconds}초)`);
      } catch (error) {
        if (!(error instanceof ReviewStopped)) throw error;
        state.asks.push({ kind: job.kind, ...error.spent });
        failures.push(`${jobName(job)}: ${error.message}`);
      }
      save(root, state);
    },
  );
  if (failures.length > 0) throw new ReviewStopped(failures.join("\n"));
  applyRound(state, plan);
  state.rounds += 1;
  state.fixing = true;
  state.pending = null;
}

/** 커밋에 새로 적은 번호가 이슈이면, 그 요구 사항으로 처음부터 다시 리뷰해야 한다 */
function readNewIssues(state, { root, snapshot, readIssue }) {
  const numbers = issueNumbers(root, snapshot.base);
  if (state.reviewed !== null && numbers.every((number) => state.numbers.includes(number))) return;
  const issues = issuesOf(root, numbers, readIssue);
  const isNew = issues.some(({ number }) => !state.issues.some((known) => known.number === number));
  if (isNew) Object.assign(state, startOver(state));
  Object.assign(state, { numbers, issues });
}

/** 앱 코드가 그대로면 다시 보지 않는다. 다만 지적이 남았으면 문서만 고친 것도 다시 본다. 지적은 문서에도 나온다 */
function needsRound({ reviewed, findings }, { fingerprint, tree }) {
  if (reviewed === null) return true;
  const isOpen = findings.some((finding) => finding.status === "open");
  return isOpen ? reviewed.tree !== tree : reviewed.fingerprint !== fingerprint;
}

function findingText({ id, kind, file, line, title, detail, severity, confidence }) {
  const place = line === null ? file : `${file}:${line}`;
  const head = `[${id}] ${KINDS[kind].name} · 심각 ${LEVEL[severity]} · 확신 ${LEVEL[confidence]} · ${place}`;
  return [head, `    ${title}`, ...detail.split("\n").map((text) => `    ${text}`)].join("\n");
}

const HAND_OVER = `리뷰를 ${MAX_ROUNDS}번 돌고도 지적이 남았다. 여기서 멈추고 남은 지적을 사용자에게 보여 어떻게 할지 묻는다. 사용자가 이어 가라고 하면 \`pnpm review resume\` 뒤에 고치거나 반박한다.`;
const HANDLE = `지적마다 먼저 재현해 본다. 맞으면 고치고 pnpm verify를 다시 돌린다. 틀렸으면 \`pnpm review rebut <번호> "<재현해 본 결과와 틀린 이유>"\`로 남긴다(같은 지적 여럿은 1,3,7처럼 한 번에). 모두 처리하면 pnpm verify를 다시 돌린다(코드가 그대로면 시나리오는 건너뛴다).`;

/** 여러 리뷰어가 같은 문제를 따로 적는 일이 많아 같은 자리의 지적을 붙여 보인다 */
const byPlace = (a, b) => a.file.localeCompare(b.file) || (a.line ?? 0) - (b.line ?? 0) || a.id - b.id;

export function openReport(state) {
  const open = openFindings(state).sort(byPlace);
  const notice = isHandedOver(state) ? HAND_OVER : HANDLE;
  return [
    `처리하지 않은 리뷰 지적 ${open.length}개. 통과 표시를 남기지 않았다.`,
    ...open.map(findingText),
    notice,
  ].join("\n\n");
}

/**
 * 시나리오를 돌기 전에 묻는다. 지금 코드로 시나리오를 이미 통과했고 리뷰만 남았으면 그 결과를, 사용자가 정해야 하면 알릴 글을 준다.
 */
export function beforeScenarios(root) {
  const snapshot = takeSnapshot(root);
  const state = stateFor(root, snapshot);
  if (isHandedOver(state)) return { stop: openReport(state), scenarios: null };
  const { fingerprint, ...scenarios } = state.scenarios ?? {};
  return { stop: null, scenarios: !state.passed && fingerprint === snapshot.fingerprint ? scenarios : null };
}

/**
 * 시나리오 전체를 통과한 코드를 리뷰한다. 처리하지 않은 지적이 없을 때만 통과다.
 * @param {{ root: string, fingerprint: string, scenarios: object, ask?: typeof askClaude,
 *   readIssue?: typeof readGithubIssue, log?: (text: string) => void }} options fingerprint: 시나리오가 돈 앱 코드의 지문
 * @returns {Promise<{ passed: true, review: object | null } | { passed: false, message: string }>} review: 통과 표시에 담을 기록. 리뷰할 것이 없으면 null
 */
export async function runReview({
  root,
  fingerprint,
  scenarios,
  ask = askClaude,
  readIssue = readGithubIssue,
  log = console.log,
}) {
  const snapshot = takeSnapshot(root);
  if (snapshot.fingerprint !== fingerprint)
    return { passed: false, message: "시나리오를 도는 동안 앱 코드가 바뀌어 리뷰하지 않았다. 다시 돌려야 한다." };
  if (!appChanged(pathsOf(changedFiles(root, snapshot.base, snapshot.tree)))) return { passed: true, review: null };
  const state = stateFor(root, snapshot);
  if (isHandedOver(state)) return { passed: false, message: openReport(state) };
  state.scenarios = { fingerprint, ...scenarios };
  save(root, state);
  const context = { root, snapshot, state, ask, readIssue, log };
  try {
    readNewIssues(state, context);
    if (needsRound(state, snapshot)) {
      await reviewRound(context);
      const { head, base, tree } = snapshot;
      state.reviewed = { head, base, tree, fingerprint };
    }
  } catch (error) {
    if (!(error instanceof ReviewStopped)) throw error;
    const message = `리뷰를 끝내지 못해 통과 표시를 남기지 않았다.\n${error.message}\n까닭을 없앤 뒤 pnpm verify를 다시 돌리면 끝나지 않은 리뷰부터 이어 간다.`;
    return { passed: false, message };
  }
  save(root, state);
  if (openFindings(state).length > 0) return { passed: false, message: openReport(state) };
  Object.assign(state, { passed: true, fixing: false, pending: null });
  save(root, state);
  return { passed: true, review: summaryOf(state) };
}

/** @param {{ fingerprint: string, finish: (result: object) => string }} passMark startPassMark가 준 것 */
export async function reviewThenMark(passMark, { scenarios, ...options }) {
  const result = await runReview({ ...options, scenarios, fingerprint: passMark.fingerprint });
  if (!result.passed) return result;
  return { passed: true, message: passMark.finish({ ...scenarios, review: result.review }) };
}
