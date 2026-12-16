import { useCallback, useEffect, useRef, useState } from "react";
import {
  type Command,
  type Ctx,
  type Data,
  DomainError,
  type UndoHistory,
  purgeExpiredTrash,
  record,
  redo as redoHistory,
  startHistory,
  toISODate,
  toLocalDateTime,
  undo as undoHistory,
} from "../../../shared/domain";
import type { IpcResult } from "../../../shared/ipc";
import { errorMessage } from "./format";
import { leaveFocusedField } from "./leaveFocusedField";

const SAVE_DELAY_MS = 300;

const todayISO = () => toISODate(new Date());

export function makeCtx(): Ctx {
  const now = new Date();
  return { today: toISODate(now), now: toLocalDateTime(now), newId: () => crypto.randomUUID() };
}

export type ShowRejection = (message: string | null) => void;

export type Dispatch = (command: Command, showRejection: ShowRejection) => void;

const IMPORTING_MESSAGE = "가져오는 중입니다. 끝난 뒤 다시 해 주세요.";

type Problem = { kind: "load" | "save"; message: string };

export type ImportOutcome = { ok: true } | { ok: false; reason: string };

export function useTasker() {
  const [history, setHistory] = useState<UndoHistory | null>(null);
  const [today, setToday] = useState(todayISO);
  const [problem, setProblem] = useState<Problem | null>(null);
  const historyRef = useRef<UndoHistory | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const replacing = useRef(false);

  const saveNow = useCallback(async (): Promise<IpcResult> => {
    if (!historyRef.current || replacing.current) return { ok: false, reason: IMPORTING_MESSAGE };
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const result = await window.tasker.save(historyRef.current.data);
    if (result.ok) setProblem((p) => (p?.kind === "save" ? null : p));
    else setProblem({ kind: "save", message: result.reason });
    return result;
  }, []);

  useEffect(() => {
    const tick = () => setToday(todayISO());
    window.addEventListener("focus", tick);
    const id = setInterval(tick, 60_000);
    return () => {
      window.removeEventListener("focus", tick);
      clearInterval(id);
    };
  }, []);

  useEffect(() => {
    const flushPendingSave = () => {
      leaveFocusedField();
      if (timer.current && historyRef.current) {
        clearTimeout(timer.current);
        timer.current = null;
        const result = window.tasker.saveSync(historyRef.current.data);
        if (!result.ok) console.error("[tasker] 끝내기 전 저장에 실패했습니다:", result.reason);
      }
    };
    window.addEventListener("beforeunload", flushPendingSave);
    return () => window.removeEventListener("beforeunload", flushPendingSave);
  }, []);

  const commit = useCallback(
    (next: UndoHistory, shouldSave = true) => {
      if (replacing.current) return;
      historyRef.current = next;
      setHistory(next);
      if (!shouldSave) return;
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void saveNow(), SAVE_DELAY_MS);
    },
    [saveNow],
  );

  const adopt = useCallback(
    (data: Data) => {
      const next = purgeExpiredTrash(startHistory(data), todayISO());
      commit(next, next.data !== data);
    },
    [commit],
  );

  useEffect(() => {
    void window.tasker.load().then((result) => {
      if (!result.ok) return setProblem({ kind: "load", message: result.reason });
      adopt(result.value);
    });
  }, [adopt]);

  useEffect(() => {
    const current = historyRef.current;
    if (!current) return;
    const next = purgeExpiredTrash(current, today);
    if (next !== current) commit(next, next.data !== current.data);
  }, [today, commit]);

  const dispatch: Dispatch = useCallback(
    (command, showRejection) => {
      const current = historyRef.current;
      if (!current) return showRejection(null);
      if (replacing.current) return showRejection(IMPORTING_MESSAGE);
      let next: UndoHistory;
      try {
        next = record(current, command, makeCtx());
      } catch (e) {
        if (e instanceof DomainError) return showRejection(errorMessage(e.code));
        throw e;
      }
      if (next !== current) commit(next);
      showRejection(null);
    },
    [commit],
  );

  const moveHistory = useCallback(
    (move: (h: UndoHistory) => UndoHistory) => {
      const current = historyRef.current;
      if (!current) return;
      const next = move(current);
      if (next !== current) commit(next);
    },
    [commit],
  );
  const undo = useCallback(() => moveHistory(undoHistory), [moveHistory]);
  const redo = useCallback(() => moveHistory(redoHistory), [moveHistory]);
  const readLatestData = useCallback(() => historyRef.current?.data ?? null, []);

  const importData = useCallback(
    async (incoming: Data): Promise<ImportOutcome> => {
      const before = historyRef.current;
      if (!before || replacing.current)
        return { ok: false, reason: "데이터를 불러오는 중이거나 이미 가져오는 중입니다" };
      replacing.current = true;
      const hadPendingSave = timer.current !== null;
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
      // 같은 창의 IPC는 보낸 순서대로 main에 닿아, 이미 보낸 저장은 이 요청보다 먼저 끝난다.
      let result: IpcResult;
      try {
        result = await window.tasker.importData(before.data, incoming);
      } catch (e) {
        result = { ok: false, reason: e instanceof Error ? e.message : String(e) };
      } finally {
        replacing.current = false;
      }
      if (!result.ok) {
        if (hadPendingSave) void saveNow();
        return { ok: false, reason: result.reason };
      }
      adopt(incoming);
      setProblem((p) => (p?.kind === "save" ? null : p));
      return { ok: true };
    },
    [adopt, saveNow],
  );

  return {
    data: history?.data ?? null,
    today,
    dispatch,
    undo,
    redo,
    readLatestData,
    importData,
    problem,
    saveNow,
  };
}
