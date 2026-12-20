import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true, force: true });
});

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

  const ISOLATED = [
    "--restricted",
    "--safe-mode",
    "--strict-mcp-config",
    "--settings",
    '{"includeGitInstructions":false}',
    "--tools",
    "Read,Grep,Glob",
    "--disallowedTools",
    "Read(./.git)",
    "Read(./.git/**)",
    "Read(./out/**)",
    "--permission-prompts",
    "none",
    "--no-session-persistence",
  ];

  it("정한 모델과 effort로, 읽기 도구만 주고 저장소의 hook, 안내, git 기록, 메모리, 지난 리뷰 기록을 막은 채 묻는다", async () => {
    const seen = join(dir, "seen.json");
    const command = fakeClaude(
      `const { env, argv, stdin } = process;
       let input = "";
       stdin.on("data", (d) => (input += d)).on("end", () => {
         const given = { args: argv.slice(2), input, effort: env.CLAUDE_CODE_EFFORT_LEVEL, noMemory: env.CLAUDE_CODE_DISABLE_AUTO_MEMORY, path: env.PATH };
         require("node:fs").writeFileSync(${JSON.stringify(seen)}, JSON.stringify(given));
         console.log(${JSON.stringify(JSON.stringify(success))});
       });`,
    );
    vi.stubEnv("CLAUDE_CODE_EFFORT_LEVEL", "low");
    const outside = [`${dir}-tools/bin`, ...process.env.PATH.split(":")];
    vi.stubEnv("PATH", [join(dir, "node_modules/.bin"), "./node_modules/.bin", "", ...outside].join(":"));
    await ask(command);
    const { args, input, effort, noMemory, path } = JSON.parse(readFileSync(seen, "utf8"));
    expect(args.slice(0, 7)).toEqual([
      "-p",
      "--output-format",
      "json",
      "--model",
      "claude-opus-5-5",
      "--effort",
      "high",
    ]);
    expect(args[7]).toBe("--json-schema");
    expect(JSON.parse(args[8])).toMatchObject({ properties: { ok: { type: "boolean" } } });
    expect(args.slice(9)).toEqual(ISOLATED);
    expect({ input, effort, noMemory }).toEqual({ input: "물음", effort: undefined, noMemory: "1" });
    expect(path.split(":")).toEqual(outside);
  });

  it.each([
    [
      "사용량 한도나 오류로 끝나면",
      answering,
      { ...success, is_error: true, result: "usage limit reached" },
      /usage limit reached/,
    ],
    [
      "까닭이 errors에만 있어도",
      answering,
      { ...success, is_error: true, subtype: "error_during_execution", errors: ["네트워크 끊김"] },
      /네트워크 끊김/,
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

  it("답을 쓰지 못해도 든 비용과 답한 모델을 알린다", async () => {
    const failure = await ask(answering({ ...success, stop_reason: "refusal" })).catch((error) => error);
    expect(failure.spent).toEqual({ models: ["claude-opus-5-5", "claude-other"], costUsd: 0.5 });
  });

  it("claude가 없으면 리뷰가 돌지 못한 것으로 본다", async () => {
    await expect(ask(join(dir, "없는 명령"))).rejects.toThrow(/claude를 띄우지 못했다/);
  });
});
