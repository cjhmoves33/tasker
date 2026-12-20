#!/usr/bin/env node
// Stop hook: 앱 코드를 바꾸고 pnpm verify를 통과하지 않은 채 끝내려 하면 한 번 되돌려 보낸다.
// 사용자에게 물으려고 멈추는 것일 수 있어 두 번째는 막지 않는다. 실제로 보장하는 것은 pre-push 훅이다.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { isHandedOver, readState } from "../../scripts/review/state.mjs";
import { git, unverifiedAppFiles } from "../../scripts/verify-gate.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

/**
 * 되돌려 보낼 이유. 그대로 끝내게 하면 null.
 * @param {{ stop_hook_active?: boolean, background_tasks?: { command?: string, status?: string }[] }} input
 */
export function reasonToContinue(input, root = ROOT) {
  if (input.stop_hook_active) return null;
  // 뒤에서 도는 pnpm verify가 끝나기를 기다리는 중이다
  if (input.background_tasks?.some(({ command }) => command?.includes("pnpm verify"))) return null;
  if (git(root, ["branch", "--show-current"]).startsWith("proto/")) return null;
  if (isHandedOver(readState(root))) return null;
  const files = unverifiedAppFiles(root);
  if (files.length === 0) return null;
  return (
    `앱 코드를 바꿨는데(${files.slice(0, 5).join(", ")}${files.length > 5 ? ` 외 ${files.length - 5}개` : ""}) 지금 코드에 맞는 통과 표시가 없습니다. ` +
    "이어서 `pnpm verify`(기능 이름 없이)로 시나리오 전체와 리뷰를 통과시키세요. 10분을 넘을 수 있으니 백그라운드로 돌립니다. " +
    "사용자의 답이 필요하거나 아직 돌릴 때가 아니면 그 까닭을 말하고 멈추세요."
  );
}

function main() {
  try {
    const reason = reasonToContinue(JSON.parse(readFileSync(0, "utf8")));
    if (reason !== null) console.log(JSON.stringify({ decision: "block", reason }));
  } catch (error) {
    // 이 hook이 고장 나도 사용자가 세션을 끝내지 못하게 하지는 않는다
    console.error(error.message);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
