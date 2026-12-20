import { spawn } from "node:child_process";
import { delimiter, resolve, sep } from "node:path";
import { z } from "zod";

const MODEL = "claude-opus-5-5";
export const EFFORT = { review: "high", choose: "medium" };
const TIMEOUT_MINUTES = 20;

export class ReviewStopped extends Error {
  /** @param {{ models: string[], costUsd: number }} spent 답을 쓰지 못해도 든 비용 */
  constructor(message, spent = { models: [], costUsd: 0 }) {
    super(message);
    this.spent = spent;
  }
}

// 작성자의 말이 리뷰어에게 들어갈 길을 막는다. 기본값이면 Claude Code가 최근 커밋 메시지와 저장소 안내, 메모리를
// 첫 입력에 넣고, hook도 돌린다. out/에는 지난 지적과 반박이 있다
const ISOLATION = [
  "--restricted",
  "--safe-mode",
  "--strict-mcp-config",
  "--settings",
  JSON.stringify({ includeGitInstructions: false }),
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

const running = new Set();
process.on("exit", () => {
  for (const child of running) child.kill("SIGKILL");
});

/** pnpm이 PATH 앞에 두는 node_modules/.bin의 같은 이름이 진짜 claude나 gh 대신 돌지 않게 한다 */
export function pathOutside(root) {
  const isInside = (dir) => `${resolve(root, dir)}${sep}`.startsWith(`${resolve(root)}${sep}`);
  return (process.env.PATH ?? "")
    .split(delimiter)
    .filter((dir) => !isInside(dir))
    .join(delimiter);
}

function envFor(cwd) {
  const { CLAUDE_CODE_EFFORT_LEVEL: _, ...env } = process.env; // 있으면 --effort보다 앞선다
  return { ...env, PATH: pathOutside(cwd), CLAUDE_CODE_DISABLE_AUTO_MEMORY: "1" };
}

function run(command, args, { cwd, input }) {
  return new Promise((fulfill, reject) => {
    const child = spawn(command, args, { cwd, env: envFor(cwd) });
    running.add(child);
    const output = { stdout: "", stderr: "" };
    for (const name of ["stdout", "stderr"])
      child[name].setEncoding("utf8").on("data", (text) => (output[name] += text));
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new ReviewStopped(`${TIMEOUT_MINUTES}분 안에 끝나지 않았다`));
    }, TIMEOUT_MINUTES * 60_000);
    const done = (settle) => (value) => {
      clearTimeout(timer);
      running.delete(child);
      settle(value);
    };
    child.once(
      "error",
      done((error) => reject(new ReviewStopped(`claude를 띄우지 못했다: ${error.message}`))),
    );
    child.once(
      "close",
      done(() => fulfill(output)),
    );
    child.stdin.on("error", () => {}); // 먼저 끝난 프로세스에 쓰면 난다. 까닭은 close 뒤의 출력에 있다
    child.stdin.end(input);
  });
}

function parseResult({ stdout, stderr }) {
  try {
    return JSON.parse(stdout);
  } catch {
    const said = (stderr.trim() || stdout.trim()).split("\n").at(-1);
    throw new ReviewStopped(`claude가 결과를 내지 않고 끝났다: ${said || "출력이 없다"}`);
  }
}

function failureOf(result) {
  if (result.stop_reason === "refusal") return "모델이 답을 거절했다";
  if (!result.is_error && result.subtype === "success") return null;
  return `claude가 실패했다: ${result.result || result.errors?.join(", ") || result.subtype}`;
}

/**
 * 새 Claude 프로세스에 한 번 묻고 정해진 모양의 답을 받는다.
 * @param {{ prompt: string, schema: import("zod").ZodType, effort: string, cwd: string, command?: string }} question
 * @returns {Promise<{ answer: unknown, models: string[], costUsd: number }>} models: 실제로 답한 모델
 */
export async function askClaude({ prompt, schema, effort, cwd, command = "claude" }) {
  const { $schema: _, ...jsonSchema } = z.toJSONSchema(schema);
  const asked = ["--model", MODEL, "--effort", effort, "--json-schema", JSON.stringify(jsonSchema)];
  const args = ["-p", "--output-format", "json", ...asked, ...ISOLATION];
  const result = parseResult(await run(command, args, { cwd, input: prompt }));
  const spent = { models: Object.keys(result.modelUsage ?? {}), costUsd: result.total_cost_usd ?? 0 };
  const failure = failureOf(result);
  if (failure !== null) throw new ReviewStopped(failure, spent);
  const parsed = schema.safeParse(result.structured_output);
  if (!parsed.success) throw new ReviewStopped(`답이 정해진 모양이 아니다: ${z.prettifyError(parsed.error)}`, spent);
  return { answer: parsed.data, ...spent };
}
