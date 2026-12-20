#!/usr/bin/env node
// 사용: pnpm verify [--jobs=동시 개수] [기능 | 기능/시나리오 ...] | pnpm verify --list   (빌드는 pnpm verify가 먼저 한다)
// 시나리오는 features/<기능>.mjs에 있다. 기능을 고르지 않고 전체가 통과하면 이어서 독립 리뷰(scripts/review/)를 돌리고,
// 지적이 모두 처리되면 그 앱 코드를 통과 표시로 남긴다. pre-push 훅이 이것과 견준다.
import { spawn } from "node:child_process";
import { existsSync, readdirSync, renameSync, rmSync } from "node:fs";
import { availableParallelism } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { beforeScenarios, runReview } from "../../../scripts/review/review.mjs";
import { startPassMark } from "../../../scripts/verify-gate.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "../../..");
const FEATURES = join(HERE, "features");
const DRIVER = join(HERE, "driver.mjs");
const SCENARIO_FIELDS = new Set(["name", "title", "steps", "look", "fixes"]);

// 코어 수만큼 다 돌려도 거의 빨라지지 않는다(8코어에서 6개 88초, 8개 85초). 둘은 쓰는 사람의 다른 일에 남긴다
const DEFAULT_JOBS = Math.max(1, availableParallelism() - 2);
// 이보다 많이 실패하면 컴퓨터가 바쁜 탓이 아니라 앱이 망가진 것이니 다시 돌리지 않는다
const MAX_RETRIES = 10;

const features = await loadFeatures();
const args = process.argv.slice(2);
if (args.includes("--list")) {
  printList();
  process.exit(0);
}
const jobs = jobsFrom(args);
const names = args.filter((arg) => !arg.startsWith("--"));
const chosen =
  names.length > 0 ? names.map(choose) : features.map((feature) => ({ feature, scenarios: feature.scenarios }));
const passMark = names.length === 0 ? startPassMarkOrNull() : null;

const running = new Set();
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) process.once(signal, stopAll);

if (passMark) {
  const before = beforeScenarios(ROOT);
  if (before.stop !== null) {
    console.log(before.stop);
    process.exit(1);
  }
  if (before.scenarios !== null) {
    console.log("이 코드는 시나리오 전체를 이미 통과했다. 리뷰부터 이어 간다.");
    await reviewThenMark(before.scenarios);
    process.exit();
  }
}

const started = Date.now();
const runs = runsOf(chosen);
const printDone = featurePrinter(runs);
await Promise.all(Array.from({ length: jobs }, attemptWaiting));

const failedOnce = runs.filter((run) => run.state === "failed");
const wereAlone = jobs === 1 || runs.length === 1;
if (failedOnce.length > MAX_RETRIES)
  console.log(
    `\n${failedOnce.length}개가 실패해 다시 돌리지 않는다(${MAX_RETRIES}개보다 많으면 앱이 망가진 것으로 본다)`,
  );
else if (failedOnce.length > 0 && !wereAlone) {
  console.log("\n실패한 것을 하나씩 다시 돌린다");
  for (const run of failedOnce) {
    run.firstReason = run.reason;
    keepFirstEvidence(run);
    await attempt(run);
    printRun(run, `${run.feature.name}/`);
  }
}

const seconds = Math.round((Date.now() - started) / 1000);
const passed = runs.filter((run) => run.state === "passed");
const failed = runs.length - passed.length;
console.log(
  `\n${passed.length}개 통과, ${failed}개 실패 (${seconds}초, ${jobs}개씩). 증거: out/verify/<기능>/<시나리오>/`,
);
const passedOnRetry = passed.filter((run) => run.firstReason !== undefined);
if (passedOnRetry.length > 0) {
  console.log(`그중 ${passedOnRetry.length}개는 다시 돌려 통과했다.`);
  for (const run of passedOnRetry) {
    const evidence = existsSync(join(ROOT, firstEvidenceOf(run)))
      ? `처음 증거: ${firstEvidenceOf(run)}/`
      : "처음 증거 없음";
    console.log(`  ${run.feature.name}/${run.scenario.name}: ${run.firstReason} (${evidence})`);
  }
}
if (failed > 0) {
  console.log("실패한 시나리오는 증거 폴더의 실패.png와 run.log를 본다.");
  process.exit(1);
}
const retried = passedOnRetry.map((run) => `${run.feature.name}/${run.scenario.name}`);
if (passMark) await reviewThenMark({ scenarios: passed.length, seconds, retried });
else if (retried.length > 0)
  console.log(
    "가끔만 나는 결함일 수 있으니 처음 증거로 원인을 가린다. 전체를 돌렸다면 PR 설명에 이름과 이유를 적는다.",
  );

function jobsFrom(args) {
  const options = args.filter((arg) => arg.startsWith("--"));
  const unknown = options.filter((option) => !/^--jobs=[1-9]\d*$/.test(option));
  if (unknown.length > 0) {
    console.error(`모르는 설정: ${unknown.join(", ")}. 쓸 수 있는 것은 --jobs=<동시 개수>와 --list다.`);
    process.exit(2);
  }
  return Number(options.at(-1)?.split("=")[1] ?? DEFAULT_JOBS);
}

/** 같은 시나리오를 두 번 고르면 한 번만 돈다. 증거 폴더가 하나라 동시에 돌면 서로 지운다 */
function runsOf(chosen) {
  const byEvidence = new Map();
  for (const { feature, scenarios } of chosen)
    for (const scenario of scenarios) {
      const evidence = `out/verify/${feature.name}/${scenario.name}`;
      byEvidence.set(evidence, { feature, scenario, evidence, state: "waiting" });
    }
  return [...byEvidence.values()];
}

async function attemptWaiting() {
  const next = () => runs.find((run) => run.state === "waiting");
  for (let run = next(); run; run = next()) {
    await attempt(run);
    printDone();
  }
}

async function attempt(run) {
  run.state = "running";
  // 드라이버는 빌드를 확인한 뒤에야 증거 폴더를 비운다. 그 전에 실패하면 지난 실행의 증거가 이번 것처럼 남는다
  rmSync(join(ROOT, run.evidence), { recursive: true, force: true });
  // 앱까지 한 무리로 묶어, 중간에 멈추거나 드라이버가 죽어도 무리째 끈다
  const driver = spawn(process.execPath, [DRIVER, run.evidence, ...run.scenario.steps], {
    cwd: ROOT,
    detached: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
  running.add(driver);
  let output = "";
  for (const stream of [driver.stdout, driver.stderr])
    stream.setEncoding("utf8").on("data", (text) => (output += text));
  const code = await new Promise((done) => driver.once("close", done));
  running.delete(driver);
  stopGroup(driver);
  run.state = code === 0 ? "passed" : "failed";
  run.reason = code === 0 ? null : failureReason(output);
}

function failureReason(output) {
  return (
    /실패: (.*)/.exec(output)?.[1] ?? /^\w*Error: .*$/m.exec(output)?.[0] ?? output.trim().split("\n").at(-1) ?? ""
  );
}

function stopGroup(driver) {
  try {
    process.kill(-driver.pid, "SIGKILL");
  } catch {
    // 무리가 이미 모두 끝났다
  }
}

function stopAll() {
  for (const driver of running) stopGroup(driver);
  process.exit(130);
}

function firstEvidenceOf(run) {
  return `${run.evidence}.first`;
}

function keepFirstEvidence(run) {
  rmSync(join(ROOT, firstEvidenceOf(run)), { recursive: true, force: true });
  if (existsSync(join(ROOT, run.evidence))) renameSync(join(ROOT, run.evidence), join(ROOT, firstEvidenceOf(run)));
}

/** 기능 하나의 시나리오가 모두 끝나면 고른 차례대로 한꺼번에 찍는다 */
function featurePrinter(runs) {
  const waiting = [...Map.groupBy(runs, (run) => run.feature)];
  return () => {
    while (waiting[0]?.[1].every((run) => run.state === "passed" || run.state === "failed")) {
      const [feature, done] = waiting.shift();
      console.log(`\n${feature.name}`);
      for (const run of done) printRun(run);
    }
  };
}

function printRun({ state, scenario, reason }, prefix = "") {
  if (state === "failed") return console.log(`  실패  ${prefix}${scenario.name}: ${reason}`);
  console.log(`  통과  ${prefix}${scenario.name}`);
  if (scenario.look) console.log(`        볼 것: ${scenario.look}`);
}

async function loadFeatures() {
  const loaded = [];
  const problems = [];
  for (const file of readdirSync(FEATURES)
    .filter((f) => f.endsWith(".mjs"))
    .sort()) {
    const { default: feature } = await import(pathToFileURL(join(FEATURES, file)).href);
    problems.push(...featureProblems(feature).map((problem) => `features/${file}: ${problem}`));
    loaded.push({ name: file.slice(0, -".mjs".length), ...feature });
  }
  if (problems.length > 0) {
    console.error(problems.join("\n"));
    process.exit(2);
  }
  return loaded;
}

/** 잘못 쓴 시나리오는 돌지 않고 멈춘다. 칸 이름을 틀려 steps가 비면 드라이버는 첫 화면만 찍고 통과하기 때문이다 */
function featureProblems({ title, code, scenarios }) {
  const problems = [];
  if (typeof title !== "string") problems.push("title(기능 이름)이 없다");
  if (!Array.isArray(code)) problems.push("code(닿는 코드의 저장소 경로)가 없다");
  else problems.push(...code.filter((path) => !existsSync(join(ROOT, path))).map((path) => `code의 ${path}가 없다`));
  if (!Array.isArray(scenarios) || scenarios.length === 0) return [...problems, "scenarios가 비었다"];
  const names = new Set();
  for (const scenario of scenarios) {
    const at = `시나리오 ${scenario.name}`;
    if (!/^[a-z0-9-]+$/.test(scenario.name ?? ""))
      problems.push(`${at}: name은 영문 소문자·숫자·-로 쓴다(증거 폴더 이름)`);
    if (names.has(scenario.name)) problems.push(`${at}: name이 겹친다`);
    names.add(scenario.name);
    if (typeof scenario.title !== "string") problems.push(`${at}: title이 없다`);
    const { steps, look, fixes } = scenario;
    if (!Array.isArray(steps) || steps.length === 0 || steps.some((step) => typeof step !== "string"))
      problems.push(`${at}: steps는 드라이버 인자(문자열)의 배열이다`);
    if (look !== undefined && typeof look !== "string") problems.push(`${at}: look은 문자열이다`);
    if (fixes !== undefined && !(Array.isArray(fixes) && fixes.every((fix) => typeof fix === "string")))
      problems.push(`${at}: fixes는 커밋이나 이슈 번호(문자열)의 배열이다`);
    const unknown = Object.keys(scenario).filter((field) => !SCENARIO_FIELDS.has(field));
    if (unknown.length > 0)
      problems.push(`${at}: 모르는 칸 ${unknown.join(", ")} (쓸 수 있는 칸: ${[...SCENARIO_FIELDS].join(", ")})`);
  }
  return problems;
}

function choose(arg) {
  const [featureName, scenarioName] = arg.split("/");
  const feature = features.find((f) => f.name === featureName);
  const scenarios = feature?.scenarios.filter((s) => scenarioName === undefined || s.name === scenarioName) ?? [];
  if (scenarios.length === 0) {
    console.error(`모르는 기능이나 시나리오: ${arg}. 있는 것은 pnpm verify --list로 본다.`);
    process.exit(2);
  }
  return { feature, scenarios };
}

function printList() {
  for (const feature of features) {
    console.log(`\n${feature.name}  ${feature.title}`);
    console.log(`  닿는 코드: ${feature.code.join(", ")}`);
    for (const scenario of feature.scenarios) {
      const fixes = scenario.fixes ? ` (고친 결함 ${scenario.fixes.join(", ")})` : "";
      console.log(`  ${feature.name}/${scenario.name}  ${scenario.title}${fixes}`);
    }
  }
  const count = features.reduce((sum, feature) => sum + feature.scenarios.length, 0);
  console.log(
    `\n기능 ${features.length}개, 시나리오 ${count}개. 돌리기: pnpm verify <기능> 또는 pnpm verify <기능>/<시나리오>`,
  );
}

/** 리뷰의 지적이 모두 처리됐을 때만 통과 표시를 남긴다 */
async function reviewThenMark(scenarios) {
  const result = await runReview({ root: ROOT, scenarios });
  console.log(`\n${result.passed ? passMark.finish({ ...scenarios, review: result.review }) : result.message}`);
  if (!result.passed) process.exitCode = 1;
}

/** git을 읽지 못하면(저장소 밖 등) 통과 표시 없이 시나리오만 돈다 */
function startPassMarkOrNull() {
  try {
    return startPassMark();
  } catch (error) {
    console.log(`앱 코드를 재지 못해 통과 표시를 남기지 않는다: ${error.message}`);
    return null;
  }
}
