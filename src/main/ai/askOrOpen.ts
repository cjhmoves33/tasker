import { setTimeout as wait } from "node:timers/promises";
import type { IpcResult } from "../../shared/ipc";

const TURNED_OFF = {
  ok: false,
  reason: "Tasker의 AI 연결이 꺼져 있습니다. 사용자에게 Tasker의 설정(⌘,)에서 'AI 연결'을 켜 달라고 하세요",
} as const;
const NOT_RUNNING = {
  ok: false,
  reason: "Tasker가 켜져 있지 않습니다. 사용자에게 Tasker를 열어 달라고 하세요",
} as const;

type Options = {
  isOn: () => boolean;
  ask: (message: unknown) => Promise<IpcResult<unknown> | null>;
  open: (() => Promise<unknown>) | null;
  startMs: number;
  retryMs: number;
};

export function createAsker({ isOn, ask, open, startMs, retryMs }: Options) {
  let opening: Promise<unknown> | null = null;

  async function openAndWait(openApp: () => Promise<unknown>, message: unknown): Promise<IpcResult<unknown>> {
    const isFirst = opening === null;
    opening ??= openApp();
    try {
      await opening;
      for (const until = Date.now() + startMs; Date.now() < until; await wait(retryMs)) {
        const answer = await ask(message);
        if (answer) return answer;
      }
      return NOT_RUNNING;
    } finally {
      if (isFirst) opening = null;
    }
  }

  return async (message: unknown): Promise<IpcResult<unknown>> => {
    if (!isOn()) return TURNED_OFF;
    const answer = await ask(message);
    if (answer) return answer;
    return open ? openAndWait(open, message) : NOT_RUNNING;
  };
}
