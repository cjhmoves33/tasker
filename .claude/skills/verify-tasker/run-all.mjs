#!/usr/bin/env node
// 기능 파일(features/*.md)에 적힌 시나리오를 적힌 그대로 차례로 돌리고 결과를 모아 보여 준다.
// 사용: pnpm verify [기능 ...]   예: pnpm verify, pnpm verify timeline calendar   (빌드는 pnpm verify가 먼저 한다)
// 시나리오는 하나씩 돈다. 앱을 겹쳐 띄우지 않는다.
// 기능을 고르지 않고 시나리오 전체가 통과하면 그 앱 코드를 통과 표시로 남긴다. pre-push 훅이 이것과 견준다(scripts/verify-gate.mjs, #30).
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { startPassMark } from "../../../scripts/verify-gate.mjs";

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
const passMark = asked.length === 0 ? startPassMarkOrNull() : null;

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
console.log(`\n${passed}개 통과, ${failures.length}개 실패 (${seconds}초). 증거: out/verify/<기능>/<시나리오>/`);
if (failures.length > 0) {
  console.log("실패한 시나리오는 증거 폴더의 실패.png와 run.log를 본다.");
  process.exit(1);
}
if (passMark) console.log(passMark.finish({ scenarios: passed, seconds }));

/** git을 읽지 못하면(저장소 밖 등) 통과 표시 없이 시나리오만 돈다 */
function startPassMarkOrNull() {
  try {
    return startPassMark();
  } catch (error) {
    console.log(`앱 코드를 재지 못해 통과 표시를 남기지 않는다: ${error.message}`);
    return null;
  }
}
