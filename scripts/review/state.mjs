import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

export const MAX_ROUNDS = 3;
const stateFile = (root) => join(root, "out/verify/review.json");

/** 리뷰 기록. 없거나 깨졌으면 null */
export function readState(root) {
  try {
    return JSON.parse(readFileSync(stateFile(root), "utf8"));
  } catch {
    return null;
  }
}

export function writeState(root, state) {
  const file = stateFile(root);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(state, null, 2)}\n`);
}

export const newState = (branch) => ({
  branch,
  rounds: 0, // 마지막으로 통과한 뒤 돈 횟수
  passed: false,
  resumed: 0,
  scenarios: null,
  reviewed: null,
  pending: null,
  issues: [],
  runs: [],
  asks: [],
  findings: [],
  unclear: [],
  chooserFailed: null,
});

export const openFindings = (state) => state.findings.filter((finding) => finding.status === "open");

/** 정한 횟수를 다 돌고도 지적이 남아 사용자가 정해야 하는가 */
export const isHandedOver = (state) => state !== null && state.rounds >= MAX_ROUNDS && openFindings(state).length > 0;
