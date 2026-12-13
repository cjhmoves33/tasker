#!/usr/bin/env node
// 기능 파일(features/*.md)에 적힌 여정을 적힌 그대로 차례로 돌리고 결과를 모아 보여 준다.
// 사용: pnpm verify [기능 ...]   예: pnpm verify, pnpm verify timeline calendar   (빌드는 pnpm verify가 먼저 한다)
// 여정은 하나씩 돈다. 앱을 겹쳐 띄우지 않는다.
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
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
    // 한 블록에 여정이 여럿이면 앞의 여정이 실패한 곳에서 멈춘다(bash -e)
    const run = spawnSync("bash", ["-e", "-c", block], { cwd: ROOT, encoding: "utf8" });
    const output = `${run.stdout}${run.stderr}`;
    const journeys = [...block.matchAll(/driver\.mjs\s+out\/verify\/(\S+)/g)].map((m) => m[1]);
    const done = [...output.matchAll(/통과\. 증거: (\S+)/g)].map((m) => m[1]);
    let failedInBlock = false;
    for (const journey of journeys) {
      if (done.some((path) => path.endsWith(`out/verify/${journey}`))) {
        passed++;
        console.log(`  통과  ${journey}`);
        continue;
      }
      const reason = failedInBlock
        ? "앞의 여정이 실패해 돌지 않음"
        : (/실패: (.*)/.exec(output)?.[1] ?? output.trim().split("\n").at(-1) ?? "결과 줄이 없음");
      failedInBlock = true;
      failures.push({ journey, reason });
      console.log(`  실패  ${journey}: ${reason}`);
    }
  }
}

const seconds = Math.round((Date.now() - started) / 1000);
console.log(`\n${passed}개 통과, ${failures.length}개 실패 (${seconds}초). 증거: out/verify/<기능>/<여정>/`);
if (failures.length > 0) {
  console.log("실패한 여정은 증거 폴더의 실패.png와 run.log를 본다.");
  process.exit(1);
}
