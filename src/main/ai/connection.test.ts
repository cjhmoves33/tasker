import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { AiQuestion, AiRequest } from "../../shared/ipc";
import { createAppLine } from "./connection";
import { isAiOn, saveAiOn } from "./switch";
import { aiRequestFrom } from "./tools";

const OVERVIEW: AiRequest = { kind: "overview" };

function lineTo(sent: AiQuestion[], limits = { readyMs: 1000, answerMs: 1000 }) {
  return createAppLine((question) => sent.push(question), limits);
}

describe("앱 화면에 요청 넘기기", () => {
  it("화면이 데이터를 읽기 전에 온 요청은 기다렸다가 넘긴다", async () => {
    const sent: AiQuestion[] = [];
    const line = lineTo(sent);
    const answer = line.ask(OVERVIEW);
    await Promise.resolve();
    expect(sent).toEqual([]);
    line.ready();
    await expect.poll(() => sent.length).toBe(1);
    line.answered(sent[0].id, { ok: true, value: "한눈에" });
    expect(await answer).toEqual({ ok: true, value: "한눈에" });
  });

  it("답이 온 순서가 달라도 저마다의 요청에 돌려준다", async () => {
    const sent: AiQuestion[] = [];
    const line = lineTo(sent);
    line.ready();
    const answers = [line.ask(OVERVIEW), line.ask(OVERVIEW)];
    await expect.poll(() => sent.length).toBe(2);
    line.answered(sent[1].id, { ok: true, value: "둘째" });
    line.answered(sent[0].id, { ok: true, value: "첫째" });
    expect(await Promise.all(answers)).toEqual([
      { ok: true, value: "첫째" },
      { ok: true, value: "둘째" },
    ]);
  });

  it("화면을 다시 로드하면 답하지 못한 요청은 실패로 끝내고, 새 요청은 새 화면을 기다린다", async () => {
    const sent: AiQuestion[] = [];
    const line = lineTo(sent);
    line.ready();
    const lost = line.ask(OVERVIEW);
    await expect.poll(() => sent.length).toBe(1);
    line.gone();
    expect(await lost).toMatchObject({ ok: false });
    const next = line.ask(OVERVIEW);
    line.ready();
    await expect.poll(() => sent.length).toBe(2);
    line.answered(sent[1].id, { ok: true, value: "새 화면" });
    expect(await next).toEqual({ ok: true, value: "새 화면" });
  });

  it("화면이 열리지 않거나 답하지 않으면 기다리다 이유를 알린다", async () => {
    const closed = lineTo([], { readyMs: 5, answerMs: 5 });
    expect(await closed.ask(OVERVIEW)).toEqual({ ok: false, reason: "Tasker 화면이 아직 열리지 않았습니다" });
    const silent = lineTo([], { readyMs: 5, answerMs: 5 });
    silent.ready();
    expect(await silent.ask(OVERVIEW)).toMatchObject({ ok: false });
  });
});

describe("AI 연결 스위치", () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "tk-"));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it("처음에는 꺼져 있고, 켜고 끈 것을 기억한다", () => {
    expect(isAiOn(dir)).toBe(false);
    saveAiOn(dir, true);
    expect(isAiOn(dir)).toBe(true);
    saveAiOn(dir, false);
    expect(isAiOn(dir)).toBe(false);
  });

  it("저장하다 실패해도 앞서 저장한 상태를 잃지 않는다", () => {
    saveAiOn(dir, true);
    mkdirSync(join(dir, "ai-connection.json.tmp"));
    expect(() => saveAiOn(dir, false)).toThrow(/EISDIR/);
    expect(isAiOn(dir)).toBe(true);
  });
});

describe("AI가 보낸 요청 확인", () => {
  it("도구의 입력을 도메인의 요청으로 바꾸고 비운 칸의 기본값을 채운다", () => {
    expect(aiRequestFrom({ tool: "complete_items", input: { items: [{ kind: "task", id: "a" }] } })).toEqual({
      ok: true,
      value: { kind: "change", change: { kind: "complete", items: [{ kind: "task", id: "a" }], done: true } },
    });
  });

  it.each([
    ["달력에 없는 날짜", { title: "회의", start: "2026-02-30", due: "2026-02-30" }],
    ["24시간이 아닌 시각", { title: "회의", start: "2026-12-14", due: "2026-12-14", time: "3시" }],
    ["모르는 칸", { title: "회의", date: "2026-12-14" }],
    [
      "요일이 빠진 매주 반복",
      { title: "회의", start: "2026-12-14", due: "2026-12-14", recurrence: { kind: "weekly" } },
    ],
  ])("%s는 조용히 버리지 않고 거절한다", (_, task) => {
    expect(aiRequestFrom({ tool: "add_items", input: { tasks: [task] } })).toMatchObject({ ok: false });
  });

  it.each(["trash.empty", "toString", "__proto__"])("도구가 아닌 요청(%s)은 거절한다", (tool) => {
    expect(aiRequestFrom({ tool, input: {} })).toEqual({ ok: false, reason: "모르는 요청입니다" });
  });

  it("휴지통은 범위로 고를 수 없다", () => {
    expect(aiRequestFrom({ tool: "find_items", input: { scope: { kind: "trash" } } })).toMatchObject({ ok: false });
  });
});
