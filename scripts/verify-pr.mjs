#!/usr/bin/env node
// pnpm check와 시나리오 전체를 차례로 돌려, PR의 마지막 커밋에 커밋 상태 "시나리오"를 남긴다.
// 커밋이 아닌 것의 결과가 커밋에 남을 수 있으면 아무것도 남기지 않고 멈춘다. 성공을 남겼을 때만 0으로 끝난다.
import { execFileSync, spawnSync } from "node:child_process";
import { scenarioState } from "./verify-gate.mjs";

const read = (command, args) =>
  execFileSync(command, args, { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] }).trim();
const short = (commit) => commit.slice(0, 7);

/**
 * 지금 커밋. 열린 PR의 마지막 커밋이 아니면 멈춘다. 리뷰 폴더에서는 브랜치 이름이 PR과 달라 커밋으로 PR을 찾고,
 * gh가 답하는 headRefOid는 push한 뒤 몇 초 늦게 바뀌어 PR 브랜치의 끝을 원격에서 읽는다
 */
function lastCommit() {
  const head = read("git", ["rev-parse", "HEAD"]);
  const tips = read("git", ["ls-remote", "--heads", "origin"]).split("\n");
  const open = JSON.parse(read("gh", ["pr", "list", "--state", "open", "--limit", "200", "--json", "headRefName"]));
  if (!open.some(({ headRefName }) => tips.includes(`${head}\trefs/heads/${headRefName}`))) {
    throw new Error(
      `지금 커밋(${short(head)})이 마지막 커밋인 열린 PR이 없습니다. PR 브랜치에 push하거나 pull해 맞춘 뒤 다시 돌리세요.`,
    );
  }
  return head;
}

/** pnpm check는 커밋이 아니라 작업 트리를 보므로, 작업 트리가 그 커밋 그대로가 아니면 멈춘다 */
function stopUnlessAt(commit) {
  const head = read("git", ["rev-parse", "HEAD"]);
  if (head !== commit) {
    throw new Error(
      `지금 커밋(${short(head)})이 PR의 마지막 커밋(${short(commit)})과 다릅니다. push하거나 pull해 맞춘 뒤 다시 돌리세요.`,
    );
  }
  const changes = read("git", ["status", "--porcelain"]);
  if (changes !== "") {
    throw new Error(`커밋하지 않은 변경이 있습니다. 커밋해 push하거나 치운 뒤 다시 돌리세요.\n${changes}`);
  }
}

/** pnpm 스크립트를 돌려 그 커밋이 통과했는지 답한다. 도는 동안 작업 트리가 바뀌었으면 실패도 그 커밋의 것이 아닐 수 있어 멈춘다 */
function passes(commit, script) {
  const { status } = spawnSync("pnpm", [script], { stdio: "inherit" });
  stopUnlessAt(commit);
  return status === 0;
}

/** @returns {{ state: "success" | "failure", description: string }} 남길 커밋 상태 */
function judge(commit) {
  if (!passes(commit, "check")) return { state: "failure", description: "pnpm check 실패" };
  const before = scenarioState(commit, process.cwd());
  if (before.kind !== "needed") return success(before);
  if (!passes(commit, "verify")) return { state: "failure", description: "시나리오 실패" };
  return success(scenarioState(commit, process.cwd()));
}

/** @param {ReturnType<typeof scenarioState>} result */
function success(result) {
  switch (result.kind) {
    case "same-as-main":
      return { state: "success", description: "앱 코드가 main과 같음" };
    case "passed": {
      const { scenarios, seconds, retried } = result.mark;
      const again = retried.length > 0 ? `, 그중 ${retried.length}개는 다시 돌려 통과` : "";
      return { state: "success", description: `${scenarios}개 통과(${seconds}초)${again}` };
    }
    case "needed":
      throw new Error("통과 표시가 이 커밋의 앱 코드와 맞지 않습니다. 다시 돌리세요.");
  }
}

function leave(commit, { state, description }) {
  const fields = { state, context: "시나리오", description };
  const flags = Object.entries(fields).flatMap(([name, value]) => ["-f", `${name}=${value}`]);
  read("gh", ["api", `repos/{owner}/{repo}/statuses/${commit}`, ...flags]);
  console.log(`커밋 상태 "시나리오"를 남겼습니다(${short(commit)}): ${state}, ${description}`);
}

function main() {
  const commit = lastCommit();
  stopUnlessAt(commit);
  // 낡은 origin/main과 견주면 main의 변경을 되돌리는 PR이 앱 코드가 main과 같은 것으로 보인다
  read("git", ["fetch", "origin", "main"]);
  const status = judge(commit);
  leave(commit, status);
  return status.state === "success" ? 0 : 1;
}

try {
  process.exitCode = main();
} catch (error) {
  console.error(`커밋 상태를 남기지 않았습니다: ${error.message}`);
  process.exitCode = 1;
}
