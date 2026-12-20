import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { askClaude, ReviewStopped } from "./claude.mjs";

const schema = z.object({ ok: z.boolean() });
const success = {
  subtype: "success",
  is_error: false,
  stop_reason: "tool_use",
  structured_output: { ok: true },
  modelUsage: { "claude-opus-5-5": {}, "claude-other": {} },
  total_cost_usd: 0.5,
};

let dir;
beforeEach(() => (dir = mkdtempSync(join(tmpdir(), "fake-claude-"))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function fakeClaude(script) {
  const command = join(dir, "claude");
  writeFileSync(command, `#!/usr/bin/env node\n${script}\n`);
  chmodSync(command, 0o755);
  return command;
}
const answering = (result) => fakeClaude(`console.log(${JSON.stringify(JSON.stringify(result))})`);
const ask = (command) => askClaude({ prompt: "물음", schema, effort: "high", cwd: dir, command });

describe("새 Claude 프로세스에 묻기", () => {
  it("답과 함께 실제로 답한 모델과 예상 비용을 준다", async () => {
    expect(await ask(answering(success))).toEqual({
      answer: { ok: true },
      models: ["claude-opus-5-5", "claude-other"],
      costUsd: 0.5,
    });
  });

  it("읽기 도구만 주고 저장소의 hook, 안내, git 기록과 지난 리뷰 기록을 막은 채 띄운다", async () => {
    const command = fakeClaude(
      `const a = process.argv.slice(2); const after = (name) => a[a.indexOf(name) + 1];
       const ok = after("--tools") === "Read,Grep,Glob" && a.includes("--safe-mode") && a.includes("--restricted") &&
         after("--settings") === '{"includeGitInstructions":false}' && a.includes("Read(./.git/**)") && a.includes("Read(./out/**)") &&
         process.env.CLAUDE_CODE_DISABLE_AUTO_MEMORY === "1";
       console.log(JSON.stringify({ ...${JSON.stringify(success)}, structured_output: { ok } }))`,
    );
    expect((await ask(command)).answer).toEqual({ ok: true });
  });

  it.each([
    [
      "사용량 한도나 오류로 끝나면",
      answering,
      { ...success, is_error: true, result: "usage limit reached" },
      /usage limit reached/,
    ],
    ["모델이 거절하면", answering, { ...success, stop_reason: "refusal" }, /거절/],
    ["답의 모양이 다르면", answering, { ...success, structured_output: { ok: "네" } }, /정해진 모양이 아니다/],
    ["답이 없으면", answering, { ...success, structured_output: undefined }, /정해진 모양이 아니다/],
    ["결과를 내지 않고 죽으면", fakeClaude, 'console.error("Not logged in"); process.exit(1)', /Not logged in/],
  ])("%s 리뷰가 돌지 못한 것으로 보고 이유를 알린다", async (_, make, given, reason) => {
    const failure = await ask(make(given)).catch((error) => error);
    expect(failure).toBeInstanceOf(ReviewStopped);
    expect(failure.message).toMatch(reason);
  });

  it("claude가 없으면 리뷰가 돌지 못한 것으로 본다", async () => {
    await expect(ask(join(dir, "없는 명령"))).rejects.toThrow(/claude를 띄우지 못했다/);
  });
});
