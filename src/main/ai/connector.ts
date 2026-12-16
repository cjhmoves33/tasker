import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { McpServer, type StandardSchemaWithJSON } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import type { IpcResult } from "../../shared/ipc";
import { createAsker } from "./askOrOpen";
import { OPENED_BY_AI } from "./launch";
import { askTasker } from "./socket";
import { isAiOn } from "./switch";
import { AI_INSTRUCTIONS, AI_TOOLS } from "./tools";

const [dir, appBundle] = process.argv.slice(2);
if (!dir) throw new Error("데이터 보관 폴더를 첫 인자로 주세요");

function openAppBehind(bundle: string): Promise<unknown> {
  const { ELECTRON_RUN_AS_NODE: _, ...env } = process.env;
  return promisify(execFile)("/usr/bin/open", ["-g", bundle, "--args", OPENED_BY_AI], { env });
}

const askOrOpen = createAsker({
  isOn: () => isAiOn(dir),
  ask: (message) => askTasker(dir, message),
  open: appBundle ? () => openAppBehind(appBundle) : null,
  startMs: 20_000,
  retryMs: 300,
});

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
