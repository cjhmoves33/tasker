import { describe, expect, it } from "vitest";
import { createAsker } from "./askOrOpen";

const ANSWER = { ok: true, value: "답" } as const;

function fakeApp({ startMs = 0 } = {}) {
  let isRunning = false;
  let opened = 0;
  return {
    opened: () => opened,
    quit: () => {
      isRunning = false;
    },
    ask: () => Promise.resolve(isRunning ? ANSWER : null),
    open: () => {
      opened++;
      setTimeout(() => {
        isRunning = true;
      }, startMs);
      return Promise.resolve();
    },
  };
}

const asker = (app: ReturnType<typeof fakeApp>, isOn = true) =>
  createAsker({ isOn: () => isOn, ask: app.ask, open: app.open, startMs: 200, retryMs: 5 });

describe("꺼진 Tasker에 온 요청", () => {
  it("Tasker를 켜고 열릴 때까지 기다려 답한다", async () => {
    const app = fakeApp({ startMs: 20 });
    expect(await asker(app)({})).toEqual(ANSWER);
    expect(app.opened()).toBe(1);
  });

  it("켜지는 동안 온 다른 요청은 또 켜지 않고 함께 기다린다", async () => {
    const app = fakeApp({ startMs: 30 });
    const ask = asker(app);
    expect(await Promise.all([ask({}), ask({}), ask({})])).toEqual([ANSWER, ANSWER, ANSWER]);
    expect(app.opened()).toBe(1);
  });

  it("켠 뒤 사용자가 종료했으면 다음 요청에 다시 켠다", async () => {
    const app = fakeApp();
    const ask = asker(app);
    await ask({});
    app.quit();
    expect(await ask({})).toEqual(ANSWER);
    expect(app.opened()).toBe(2);
  });

  it("AI 연결이 꺼져 있으면 켜지 않고 설정을 안내한다", async () => {
    const app = fakeApp();
    expect(JSON.stringify(await asker(app, false)({}))).toContain("'AI 연결'을 켜 달라고");
    expect(app.opened()).toBe(0);
  });

  it("끝내 열리지 않으면 열어 달라고 안내한다", async () => {
    const app = fakeApp({ startMs: 10_000 });
    expect(JSON.stringify(await asker(app)({}))).toContain("Tasker를 열어 달라고");
  });
});
