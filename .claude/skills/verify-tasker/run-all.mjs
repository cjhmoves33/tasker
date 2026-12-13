#!/usr/bin/env node
// 기능 파일(features/*.md)에 적힌 시나리오를 적힌 그대로 차례로 돌리고 결과를 모아 보여 준다.
// 사용: pnpm verify [기능 ...]   예: pnpm verify, pnpm verify timeline calendar   (빌드는 pnpm verify가 먼저 한다)
// 시나리오는 하나씩 돈다. 앱을 겹쳐 띄우지 않는다.
// GitHub Actions에서 돌면 결과를 검사 결과 화면의 요약(GITHUB_STEP_SUMMARY)에도 적는다(.github/workflows/verify.yml).
import { spawnSync } from "node:child_process";
import { appendFileSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "../../..");
const FEATURES = join(HERE, "features");

const all = readdirSync(FEATURES)
  .filter((f) => f.endsWith(".md") && f !== "README.md")
  .map((f) => f.slice(0, -3))
  .sort();
const asked = process.argv.slice(2);
const unknown = asked.filter((name) => !all.includes(name));
if (unknown.length > 0) {
  console.error(`모르는 기능: ${unknown.join(", ")}\n있는 기능: ${all.join(", ")}`);
  process.exit(2);
}
const chosen = asked.length > 0 ? asked : all;

const started = Date.now();
const failures = [];
let passed = 0;
for (const feature of chosen) {
  const text = readFileSync(join(FEATURES, `${feature}.md`), "utf8");
  const blocks = [...text.matchAll(/```bash\n([\s\S]*?)```/g)].map((m) => m[1]);
  console.log(`\n${feature}`);
  for (const block of blocks) {
    // 한 블록에 시나리오가 여럿이면 앞의 시나리오가 실패한 곳에서 멈춘다(bash -e)
    const run = spawnSync("bash", ["-e", "-c", block], { cwd: ROOT, encoding: "utf8" });
    const output = `${run.stdout}${run.stderr}`;
    const scenarios = [...block.matchAll(/driver\.mjs\s+out\/verify\/(\S+)/g)].map((m) => m[1]);
    const done = [...output.matchAll(/통과\. 증거: (\S+)/g)].map((m) => m[1]);
    let failedInBlock = false;
    for (const scenario of scenarios) {
      if (done.some((path) => path.endsWith(`out/verify/${scenario}`))) {
        passed++;
        console.log(`  통과  ${scenario}`);
        continue;
      }
      const reason = failedInBlock
        ? "앞의 시나리오가 실패해 돌지 않음"
        : (/실패: (.*)/.exec(output)?.[1] ?? output.trim().split("\n").at(-1) ?? "결과 줄이 없음");
      failedInBlock = true;
      failures.push({ scenario, reason });
      console.log(`  실패  ${scenario}: ${reason}`);
    }
  }
}

const seconds = Math.round((Date.now() - started) / 1000);
const total = `${passed}개 통과, ${failures.length}개 실패 (${seconds}초)`;
console.log(`\n${total}. 증거: out/verify/<기능>/<시나리오>/`);
if (process.env.GITHUB_STEP_SUMMARY) {
  const lines = [`### 시나리오: ${total}`, ""];
  if (failures.length > 0) {
    lines.push("| 실패한 시나리오 | 이유 |", "| --- | --- |");
    for (const { scenario, reason } of failures) lines.push(`| ${scenario} | ${reason.replaceAll("|", "\\|")} |`);
    lines.push("", "증거(실패.png, run.log)는 이 실행의 Artifacts에 있다.");
  }
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${lines.join("\n")}\n`);
}
if (failures.length > 0) {
  console.log("실패한 시나리오는 증거 폴더의 실패.png와 run.log를 본다.");
  process.exit(1);
}
