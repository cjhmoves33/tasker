import { chmodSync, mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createAiConnection, createAppLine } from "./connection";
import { type AiServer, askTasker, serveAi } from "./socket";

const isSandboxDenied = (e: unknown) => e instanceof Error && "code" in e && e.code === "EPERM";

async function canListen(): Promise<boolean> {
  const trial = mkdtempSync(join(tmpdir(), "tk-"));
  try {
    const server = await serveAi(trial, () => Promise.reject(new Error("받지 않는다")));
    await server.close();
    return true;
  } catch (e) {
    if (isSandboxDenied(e)) return false;
    throw e;
  } finally {
    rmSync(trial, { recursive: true, force: true });
  }
}

let dir: string;
let servers: AiServer[];

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "tk-"));
  servers = [];
});
afterEach(async () => {
  await Promise.all(servers.map((s) => s.close()));
  rmSync(dir, { recursive: true, force: true });
});

async function serve(answer: Parameters<typeof serveAi>[1]): Promise<AiServer> {
  const server = await serveAi(dir, answer);
  servers.push(server);
  return server;
}

describe.skipIf(!(await canListen()))("연결 프로그램과 앱 사이(소켓을 막는 샌드박스에서는 건너뜀)", () => {
  it("요청을 그대로 넘기고 답을 돌려준다. 긴 한글 메모도 깨지지 않는다", async () => {
    const memo = "가나다 😀\n".repeat(50_000);
    await serve((message) => Promise.resolve({ ok: true, value: message }));
    expect(await askTasker(dir, { tool: "add_items", input: { memo } })).toEqual({
      ok: true,
      value: { tool: "add_items", input: { memo } },
    });
  });

  it("거절한 이유를 그대로 돌려준다", async () => {
    await serve(() => Promise.resolve({ ok: false, reason: "제목은 비워 둘 수 없습니다." }));
    expect(await askTasker(dir, {})).toEqual({ ok: false, reason: "제목은 비워 둘 수 없습니다." });
  });

  it("답을 만들다 오류가 나도 답한다", async () => {
    await serve(() => Promise.reject(new Error("화면이 답하지 않습니다")));
    expect(await askTasker(dir, {})).toEqual({ ok: false, reason: "화면이 답하지 않습니다" });
  });

  it("한꺼번에 온 요청에 저마다의 답을 준다", async () => {
    await serve((message) => Promise.resolve({ ok: true, value: message }));
    const asked = [1, 2, 3, 4, 5];
    expect(await Promise.all(asked.map((n) => askTasker(dir, n)))).toEqual(asked.map((value) => ({ ok: true, value })));
  });

  it("앱이 없으면 null을 준다", async () => {
    expect(await askTasker(dir, {})).toBeNull();
  });

  it("닫으면 더는 받지 않는다", async () => {
    const server = await serve(() => Promise.resolve({ ok: true, value: 1 }));
    await server.close();
    expect(await askTasker(dir, {})).toBeNull();
  });

  it("앱이 갑자기 꺼져 남은 소켓 파일이 있어도 다시 연다", async () => {
    writeFileSync(join(dir, "ai.sock"), "");
    await serve(() => Promise.resolve({ ok: true, value: "다시 열림" }));
    expect(await askTasker(dir, {})).toEqual({ ok: true, value: "다시 열림" });
  });

  it("이미 열어 둔 Tasker가 있으면 그 소켓을 빼앗지 않는다", async () => {
    await serve(() => Promise.resolve({ ok: true, value: "먼저 켠 Tasker" }));
    await expect(serveAi(dir, () => Promise.resolve({ ok: true, value: "나중" }))).rejects.toThrow(/다른 Tasker/);
    expect(await askTasker(dir, {})).toEqual({ ok: true, value: "먼저 켠 Tasker" });
  });

  it("스위치를 저장하지 못하면 켜기에 실패하고 소켓도 열어 두지 않는다", async () => {
    mkdirSync(join(dir, "ai-connection.json"));
    const line = createAppLine(() => {});
    const connection = createAiConnection({ dir, launch: { command: "", args: [], env: {} }, line });
    await expect(connection.set(true)).rejects.toThrow(/EISDIR/);
    expect(connection.read().isOn).toBe(false);
    expect(await askTasker(dir, {})).toBeNull();
  });

  it("끄기를 저장하지 못하면 켜진 채로 두어, 설정에 보이는 것과 다음에 켤 때의 상태가 같다", async () => {
    const line = createAppLine(() => {});
    const connection = createAiConnection({ dir, launch: { command: "", args: [], env: {} }, line });
    await connection.set(true);
    rmSync(join(dir, "ai-connection.json"));
    mkdirSync(join(dir, "ai-connection.json"));
    await expect(connection.set(false)).rejects.toThrow(/EISDIR/);
    expect(connection.read().isOn).toBe(true);
    expect(await askTasker(dir, {})).toMatchObject({ ok: false, reason: "모르는 요청입니다" });
    rmSync(join(dir, "ai-connection.json"), { recursive: true });
    await connection.set(false);
  });

  it("답이 너무 길거나 소켓에 닿지 못하면, 끊겼다고 하지 않고 그 이유를 알린다", async () => {
    const server = await serve(() => Promise.resolve({ ok: true, value: "가".repeat(3 * 1024 * 1024) }));
    expect(JSON.stringify(await askTasker(dir, {}))).toContain("너무 깁니다");
    chmodSync(join(dir, "ai.sock"), 0);
    expect(JSON.stringify(await askTasker(dir, {}))).toContain("닿지 못했습니다(EACCES)");
    chmodSync(join(dir, "ai.sock"), 0o600);
    await server.close();
  });

  it("답을 받기 전에 앱이 꺼지면, 바뀌었을 수 있으니 다시 조회하라고 알린다", async () => {
    const server = await serve(() => new Promise(() => {}));
    const asked = askTasker(dir, {});
    await new Promise((resolve) => setTimeout(resolve, 50));
    await server.close();
    expect(JSON.stringify(await asked)).toContain("다시 조회해 확인하세요");
  });

  it("이 맥의 다른 사용자는 소켓에 닿지 못한다", async () => {
    await serve(() => Promise.resolve({ ok: true, value: 1 }));
    expect(statSync(join(dir, "ai.sock")).mode & 0o077).toBe(0);
  });
});
