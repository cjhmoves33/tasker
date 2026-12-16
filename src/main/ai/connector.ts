import { execFile } from "node:child_process";
import { setTimeout as wait } from "node:timers/promises";
import { promisify } from "node:util";
import { McpServer, type StandardSchemaWithJSON } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import type { IpcResult } from "../../shared/ipc";
import { OPENED_BY_AI } from "./launch";
import { askTasker } from "./socket";
import { isAiOn } from "./switch";
import { AI_INSTRUCTIONS, AI_TOOLS } from "./tools";

const APP_START_MS = 20_000;
const RETRY_MS = 300;

const TURNED_OFF = {
  ok: false,
  reason: "Tasker의 AI 연결이 꺼져 있습니다. 사용자에게 Tasker의 설정(⌘,)에서 'AI 연결'을 켜 달라고 하세요",
} as const;
const NOT_RUNNING = {
  ok: false,
  reason: "Tasker가 켜져 있지 않습니다. 사용자에게 Tasker를 열어 달라고 하세요",
} as const;

const [dir, appBundle] = process.argv.slice(2);
if (!dir) throw new Error("데이터 보관 폴더를 첫 인자로 주세요");

let openedAt = -Infinity;

async function openAppBehind(bundle: string): Promise<void> {
  if (Date.now() - openedAt < APP_START_MS) return;
  openedAt = Date.now();
  const { ELECTRON_RUN_AS_NODE: _, ...env } = process.env;
  await promisify(execFile)("/usr/bin/open", ["-g", bundle, "--args", OPENED_BY_AI], { env });
}

async function askOrOpen(message: unknown): Promise<IpcResult<unknown>> {
  if (!isAiOn(dir)) return TURNED_OFF;
  const answer = await askTasker(dir, message);
  if (answer || !appBundle) return answer ?? NOT_RUNNING;
  await openAppBehind(appBundle);
  for (const until = Date.now() + APP_START_MS; Date.now() < until; await wait(RETRY_MS)) {
    const late = await askTasker(dir, message);
    if (late) return late;
  }
  return NOT_RUNNING;
}

serveStdio(() => {
  const server = new McpServer({ name: "tasker", version: "1.0.0" }, { instructions: AI_INSTRUCTIONS });
  for (const [name, { title, description, annotations, ...tool }] of Object.entries(AI_TOOLS)) {
    const inputSchema: StandardSchemaWithJSON = tool.inputSchema;
    server.registerTool(name, { title, description, annotations, inputSchema }, async (input: unknown) => {
      const result = await askOrOpen({ tool: name, input }).catch((e: unknown): IpcResult<unknown> => {
        return { ok: false, reason: e instanceof Error ? e.message : String(e) };
      });
      if (!result.ok) return { content: [{ type: "text", text: result.reason }], isError: true };
      return { content: [{ type: "text", text: JSON.stringify(result.value) }] };
    });
  }
  return server;
});
