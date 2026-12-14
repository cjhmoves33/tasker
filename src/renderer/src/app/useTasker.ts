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

const SAVE_DELAY_MS = 300;

const todayISO = () => toISODate(new Date());

function makeCtx(): Ctx {
  const now = new Date();
  return { today: toISODate(now), now: toLocalDateTime(now), newId: () => crypto.randomUUID() };
}

/** 명령의 결과를 받는다. 거부되면 화면에 보일 문구, 받아들여지면 null이다. */
export type ShowRejection = (message: string | null) => void;

/**
 * 명령을 적용한다. 규칙에 어긋나면 데이터를 바꾸지 않는다. 결과는 돌려주지 않고 showRejection을 꼭 한 번 부른다.
 * 칸이 있으면 그 칸의 오류 state를 바꾸는 함수를 넘겨 칸 아래에(errorStatus) 보이고,
 * 칸이 없으면(체크, 복원, 확인 창) useRejectionToast()가 준 함수를 넘겨 오류 안내로 보인다.
 */
export type Dispatch = (command: Command, showRejection: ShowRejection) => void;

const IMPORTING_MESSAGE = "가져오는 중입니다. 끝난 뒤 다시 해 주세요.";

type Problem = { kind: "load" | "save"; message: string };

export function useTasker() {
  const [history, setHistory] = useState<UndoHistory | null>(null);
  const [today, setToday] = useState(todayISO);
  const [problem, setProblem] = useState<Problem | null>(null);
  const historyRef = useRef<UndoHistory | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const replacing = useRef(false);

  const saveNow = useCallback(() => {
    if (!historyRef.current || replacing.current) return;
    void window.tasker.save(historyRef.current.data).then((result) => {
      if (result.ok) setProblem((p) => (p?.kind === "save" ? null : p));
      else setProblem({ kind: "save", message: result.reason });
    });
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

  // 창이 실제로 닫힐 때 미뤄 둔 저장을 바로 끝낸다. 창 닫기(⌘W 등)는 숨기기라 오지 않고,
  // 앱을 끝낼 때(⌘Q·"Tasker 종료"·로그아웃 등)와 다시 로드할 때 온다(ADR 0006).
  useEffect(() => {
    const flush = () => {
      if (timer.current && historyRef.current) {
        clearTimeout(timer.current);
        timer.current = null;
        const result = window.tasker.saveSync(historyRef.current.data);
        if (!result.ok) console.error("[tasker] 끝내기 전 저장에 실패했습니다:", result.reason);
      }
    };
    window.addEventListener("beforeunload", flush);
    return () => window.removeEventListener("beforeunload", flush);
  }, []);

  const commit = useCallback(
    (next: UndoHistory, shouldSave = true) => {
      if (replacing.current) return;
      historyRef.current = next;
      setHistory(next);
      if (!shouldSave) return;
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        timer.current = null;
        saveNow();
      }, SAVE_DELAY_MS);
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
  /** 지금 데이터. 방금 한 dispatch의 결과를 화면이 다시 그려지기 전에 본다 */
  const current = useCallback(() => historyRef.current?.data ?? null, []);

  const importData = useCallback(
    async (incoming: Data): Promise<string | null> => {
      const before = historyRef.current;
      if (!before || replacing.current) return "데이터를 불러오는 중이거나 이미 가져오는 중입니다";
      replacing.current = true;
      const hadPendingSave = timer.current !== null;
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
      // 이미 보낸 저장은 main이 받은 순서대로 이 요청보다 먼저 끝낸다(같은 창의 IPC는 순서대로 오고, 저장은 기다리지 않고 끝난다)
      let result: IpcResult;
      try {
        result = await window.tasker.importData(before.data, incoming);
      } catch (e) {
        result = { ok: false, reason: e instanceof Error ? e.message : String(e) };
      } finally {
        replacing.current = false;
      }
      if (!result.ok) {
        if (hadPendingSave) saveNow();
        return result.reason;
      }
      adopt(incoming);
      setProblem((p) => (p?.kind === "save" ? null : p));
      return null;
    },
    [adopt, saveNow],
  );

  return { data: history?.data ?? null, today, dispatch, undo, redo, current, importData, problem, retrySave: saveNow };
}
