import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { baseOf, git } from "../verify-gate.mjs";

export const MAX_ROUNDS = 3;
const dirOf = (root) => join(root, "out/verify/review");
// 브랜치 이름에는 파일 이름에 쓸 수 없는 글자가 있고, 바꿔 적으면 길이 한도를 넘을 수 있다
const fileOf = (root, branch) =>
  join(dirOf(root), `${createHash("sha256").update(branch).digest("hex").slice(0, 16)}.json`);

export const branchOf = (root) =>
  git(root, ["branch", "--show-current"]).trim() || `detached@${baseOf("HEAD", "origin", root)}`;

function readFile(file) {
  let text;
  try {
    text = readFileSync(file, "utf8");
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`리뷰 기록 ${file}이 깨졌다. 이 파일을 지우면 리뷰를 처음부터 다시 한다.`);
  }
}

/** 지금 브랜치의 리뷰 기록. 없으면 null */
export const readState = (root, branch = branchOf(root)) => readFile(fileOf(root, branch));

export function readAllStates(root) {
  let names;
  try {
    names = readdirSync(dirOf(root));
  } catch {
    return [];
  }
  return names.filter((name) => name.endsWith(".json")).map((name) => readFile(join(dirOf(root), name)));
}

/** 쓰다가 죽어도 잘린 기록이 남지 않게 새 파일에 쓰고 바꿔 끼운다 */
export function writeState(root, state) {
  const file = fileOf(root, state.branch);
  mkdirSync(dirname(file), { recursive: true });
  const written = `${file}.${process.pid}`;
  writeFileSync(written, `${JSON.stringify({ ...state, savedAt: Date.now() }, null, 2)}\n`);
  renameSync(written, file);
}

export const newState = (branch) => ({
  branch,
  rounds: 0,
  fixing: false,
  passed: false,
  resumed: 0,
  scenarios: null,
  reviewed: null,
  pending: null,
  numbers: [],
  issues: [],
  runs: [],
  asks: [],
  findings: [],
  unclear: [],
  chooserFailed: null,
});

export const openFindings = (state) => state.findings.filter((finding) => finding.status === "open");

/** "낮음"은 막지 않고 PR에 목록으로 남긴다. 큰 변경은 볼 때마다 가벼운 지적이 새로 나와 끝나지 않는다 */
export const blockingFindings = (state) => openFindings(state).filter(({ severity }) => severity !== "low");

/** 정한 횟수를 다 돌고도 지적이 남아 사용자가 정해야 하는가 */
export const isHandedOver = (state) =>
  state !== null && state.rounds >= MAX_ROUNDS && blockingFindings(state).length > 0;
