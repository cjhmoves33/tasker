import { chmodSync, rmSync } from "node:fs";
import { type Socket, connect, createServer } from "node:net"; // oxlint-disable-line no-restricted-imports -- AI 연결은 이 맥 안의 유닉스 소켓만 열고 인터넷에 나가지 않는다
import { join } from "node:path";
import { type IpcResult, isIpcResult } from "../../shared/ipc";

const MAX_MESSAGE_BYTES = 8 * 1024 * 1024;

const CUT_OFF = "답을 받기 전에 Tasker와의 연결이 끊겼습니다. 바뀌었는지 다시 조회해 확인하세요";

const socketFile = (dir: string) => join(dir, "ai.sock");

export type AiServer = { close(): Promise<void> };

function readAll(socket: Socket): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    socket.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_MESSAGE_BYTES) socket.destroy(new Error("한 번에 주고받기에 너무 깁니다. 나눠서 요청하세요"));
      else chunks.push(chunk);
    });
    socket.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    socket.on("error", reject);
    socket.on("close", () => reject(new Error(CUT_OFF)));
  });
}

async function answerOne(socket: Socket, answer: (message: unknown) => Promise<IpcResult<unknown>>): Promise<void> {
  let result: IpcResult<unknown>;
  try {
    const message: unknown = JSON.parse(await readAll(socket));
    result = await answer(message);
  } catch (e) {
    result = { ok: false, reason: e instanceof Error ? e.message : String(e) };
  }
  if (!socket.destroyed) socket.end(JSON.stringify(result));
}

const isAnswering = (file: string): Promise<boolean> =>
  new Promise((resolve) => {
    const socket = connect(file);
    socket.once("connect", () => {
      socket.destroy();
      resolve(true);
    });
    socket.once("error", () => resolve(false));
  });

export async function serveAi(
  dir: string,
  answer: (message: unknown) => Promise<IpcResult<unknown>>,
): Promise<AiServer> {
  const file = socketFile(dir);
  if (await isAnswering(file))
    throw new Error("다른 Tasker가 이미 AI 연결을 열어 두었습니다. 그 Tasker를 끄고 다시 켜세요");
  rmSync(file, { force: true });
  const open = new Set<Socket>();
  const server = createServer({ allowHalfOpen: true }, (socket) => {
    open.add(socket);
    socket.on("close", () => open.delete(socket));
    void answerOne(socket, answer);
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(file, () => {
      chmodSync(file, 0o600);
      resolve({
        close: () =>
          new Promise((closed) => {
            server.close(() => closed());
            for (const socket of open) socket.destroy();
          }),
      });
    });
  });
}

const NO_APP_CODES = ["ENOENT", "ECONNREFUSED", "ENOTSOCK"];
const CUT_OFF_CODES = ["ECONNRESET", "EPIPE"];

function failureOf(e: unknown): IpcResult<unknown> | null {
  const code = e instanceof Error && "code" in e && typeof e.code === "string" ? e.code : null;
  if (code === null) return { ok: false, reason: e instanceof Error ? e.message : String(e) };
  if (NO_APP_CODES.includes(code)) return null;
  return { ok: false, reason: CUT_OFF_CODES.includes(code) ? CUT_OFF : `Tasker에 닿지 못했습니다(${code})` };
}

function resultFrom(text: string): IpcResult<unknown> {
  try {
    const result: unknown = JSON.parse(text);
    if (isIpcResult(result)) return result;
  } catch {}
  return { ok: false, reason: CUT_OFF };
}

export async function askTasker(dir: string, message: unknown): Promise<IpcResult<unknown> | null> {
  const socket = connect({ path: socketFile(dir), allowHalfOpen: true });
  socket.end(JSON.stringify(message));
  try {
    return resultFrom(await readAll(socket));
  } catch (e) {
    return failureOf(e);
  }
}
