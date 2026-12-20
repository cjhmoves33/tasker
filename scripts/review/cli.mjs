#!/usr/bin/env node
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { openReport } from "./review.mjs";
import { isHandedOver, openFindings, readState, writeState } from "./state.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const USAGE = `사용:
  pnpm review                         처리하지 않은 지적을 보인다
  pnpm review rebut <번호> "<이유>"   틀린 지적을 이유와 함께 반박한다. 같은 지적 여럿은 1,3,7처럼 한 번에
  pnpm review resume                  세 번 돌고 멈춘 리뷰를 사용자가 정한 뒤 이어 간다`;

/** @returns {string} 알릴 글. 받지 않으면 이유를 담아 던진다 */
export function rebut(root, ids, reason) {
  const state = readState(root);
  if (state === null) throw new Error("리뷰 기록이 없다. pnpm verify가 먼저다.");
  if (isHandedOver(state)) throw new Error(openReport(state));
  if (reason.trim() === "") throw new Error("반박하는 이유를 적어야 한다.");
  for (const id of ids.split(",")) {
    const finding = openFindings(state).find((open) => String(open.id) === id);
    if (finding === undefined) throw new Error(`처리하지 않은 지적 가운데 ${id}번이 없다.`);
    finding.status = "rebutted";
    finding.reason = reason.trim();
  }
  writeState(root, state);
  const left = openFindings(state).length;
  return left === 0 ? "남은 지적이 없다. pnpm verify를 다시 돌린다." : `남은 지적 ${left}개.`;
}

export function resume(root) {
  const state = readState(root);
  if (!isHandedOver(state)) throw new Error("멈춘 리뷰가 없다.");
  state.rounds = 0;
  state.resumed += 1;
  writeState(root, state);
  return openReport(state);
}

export function status(root) {
  const state = readState(root);
  if (state === null) return "이 브랜치의 리뷰 기록이 없다. pnpm verify가 먼저다.";
  const unfinished = state.pending?.jobs.filter((job) => job.result === null).length ?? 0;
  if (unfinished > 0) return `리뷰 ${unfinished}개가 아직 끝나지 않았다. pnpm verify를 다시 돌리면 이어 간다.`;
  return openFindings(state).length === 0 ? "처리하지 않은 지적이 없다." : openReport(state);
}

function main([command, ids = "", ...reason]) {
  if (command === undefined) return status(ROOT);
  // 사용자에게 묻게 한 권한 규칙은 명령의 글자로 가리니, 인자를 덧붙인 꼴은 받지 않는다
  if (command === "resume" && ids !== "") throw new Error(USAGE);
  if (command === "rebut") return rebut(ROOT, ids, reason.join(" "));
  if (command === "resume") return resume(ROOT);
  throw new Error(USAGE);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    console.log(main(process.argv.slice(2)));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
