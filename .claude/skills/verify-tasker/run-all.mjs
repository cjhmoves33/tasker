#!/usr/bin/env node
// 사용: pnpm verify [기능 | 기능/시나리오 ...] | pnpm verify --list   (빌드는 pnpm verify가 먼저 한다)
// 시나리오는 features/<기능>.mjs에 있다. 기능을 고르지 않고 전체가 통과하면 그 앱 코드를 통과 표시로 남기고, pre-push 훅이 이것과 견준다.
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { startPassMark } from "../../../scripts/verify-gate.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "../../..");
const FEATURES = join(HERE, "features");
const DRIVER = join(HERE, "driver.mjs");
const SCENARIO_FIELDS = new Set(["name", "title", "steps", "look", "fixes"]);

const features = await loadFeatures();
const args = process.argv.slice(2);
if (args.includes("--list")) {
  printList();
  process.exit(0);
}
const chosen =
  args.length > 0 ? args.map(choose) : features.map((feature) => ({ feature, scenarios: feature.scenarios }));
const passMark = args.length === 0 ? startPassMarkOrNull() : null;

const started = Date.now();
let passed = 0;
let failed = 0;
for (const { feature, scenarios } of chosen) {
  console.log(`\n${feature.name}`);
  for (const scenario of scenarios) {
    const evidence = `out/verify/${feature.name}/${scenario.name}`;
    const run = spawnSync(process.execPath, [DRIVER, evidence, ...scenario.steps], { cwd: ROOT, encoding: "utf8" });
    if (run.status === 0) {
      passed++;
      console.log(`  통과  ${scenario.name}`);
      if (scenario.look) console.log(`        볼 것: ${scenario.look}`);
      continue;
    }
    failed++;
    const output = `${run.stdout}${run.stderr}`;
    console.log(`  실패  ${scenario.name}: ${/실패: (.*)/.exec(output)?.[1] ?? output.trim().split("\n").at(-1)}`);
  }
}

const seconds = Math.round((Date.now() - started) / 1000);
console.log(`\n${passed}개 통과, ${failed}개 실패 (${seconds}초). 증거: out/verify/<기능>/<시나리오>/`);
if (failed > 0) {
  console.log("실패한 시나리오는 증거 폴더의 실패.png와 run.log를 본다.");
  process.exit(1);
}
if (passMark) console.log(passMark.finish({ scenarios: passed, seconds }));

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

/** git을 읽지 못하면(저장소 밖 등) 통과 표시 없이 시나리오만 돈다 */
function startPassMarkOrNull() {
  try {
    return startPassMark();
  } catch (error) {
    console.log(`앱 코드를 재지 못해 통과 표시를 남기지 않는다: ${error.message}`);
    return null;
  }
}
