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

/** 명령을 적용한다. 규칙에 어긋나면 데이터를 바꾸지 않고, 화면에 보여 줄 문구를 돌려준다. */
export type Dispatch = (command: Command) => string | null;

/** 가져오는 동안(main의 답을 기다리는 동안) 온 명령에 돌려주는 문구. 기존 오류 안내 길로 보인다 */
const IMPORTING_MESSAGE = "가져오는 중입니다. 끝난 뒤 다시 해 주세요.";

/** 불러오기·저장 실패. 화면에 알려서 사용자가 모르는 사이에 작업이 사라지지 않게 한다. */
type Problem = { kind: "load" | "save"; message: string };

/**
 * 앱 데이터 하나와 dispatch, 실행 취소·다시 실행.
 * dispatch는 도메인 record로 명령을 적용하고 실행 취소 이력에 남긴다. 저장은 300ms 단위로 묶어 보낸다.
 * 규칙에 어긋난 명령은 데이터를 바꾸지 않고 오류 문구를 돌려준다.
 * 이력은 앱을 켜 둔 동안만 들고 있다. 앱을 다시 켜면 불러온 데이터에서 빈 이력으로 시작한다.
 */
export function useTasker() {
  const [history, setHistory] = useState<UndoHistory | null>(null);
  const [today, setToday] = useState(todayISO);
  const [problem, setProblem] = useState<Problem | null>(null);
  const historyRef = useRef<UndoHistory | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // 가져오기로 데이터를 바꾸는 중(importData). 이 동안 오는 변경은 곧 통째로 바뀔 지금 데이터의 것이라 버린다
  const replacing = useRef(false);

  /** 지금 데이터를 저장한다. 실패하면 알림을 띄우고, 다음 저장이 성공하면 알림을 내린다. */
  const saveNow = useCallback(() => {
    // 가져오는 중에는 보내지 않는다. 가져오기 요청 뒤에 옛 데이터가 저장되면 가져온 데이터를 덮는다
    if (!historyRef.current || replacing.current) return;
    void window.tasker.save(historyRef.current.data).then((result) => {
      if (result.ok) setProblem((p) => (p?.kind === "save" ? null : p));
      else setProblem({ kind: "save", message: result.reason });
    });
  }, []);

  // 날짜가 바뀌면 오늘을 다시 계산한다: 창에 다시 들어올 때, 그리고 1분마다.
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

  /**
   * 바뀐 이력을 화면에 반영하고 저장을 미룬다. 실행 취소·다시 실행한 결과도 같은 길로 저장한다.
   * save가 false면 화면에만 반영한다(지금 데이터는 그대로고 이력의 사본만 바뀌었을 때).
   */
  const commit = useCallback(
    (next: UndoHistory, save = true) => {
      if (replacing.current) return;
      historyRef.current = next;
      setHistory(next);
      if (!save) return;
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        timer.current = null;
        saveNow();
      }, SAVE_DELAY_MS);
    },
    [saveNow],
  );

  /**
   * 새 데이터를 받아들인다: 앱을 켜서 불러온 데이터와 가져온 데이터. 실행 취소 이력을 새로 시작하고
   * 30일 지난 휴지통 항목을 영구 삭제한다(spec-v2 "휴지통·실행 취소의 화면 동작"). 정리로 바뀌었을 때만 저장한다
   * (불러온 데이터는 파일 그대로이고, 가져온 데이터는 main이 이미 저장했다)
   */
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

  // 날짜가 바뀌면 30일 지난 휴지통 항목을 영구 삭제한다. 사람의 조작이 아니므로 실행 취소 단계로 남지 않고,
  // 이력의 사본에도 함께 적용된다(purgeExpiredTrash). 앱을 켤 때의 정리는 불러오면서 한다(adopt)
  useEffect(() => {
    const current = historyRef.current;
    if (!current) return;
    const next = purgeExpiredTrash(current, today);
    // 이력의 사본만 바뀌었으면 저장할 것이 없다
    if (next !== current) commit(next, next.data !== current.data);
  }, [today, commit]);

  const dispatch: Dispatch = useCallback(
    (command) => {
      const current = historyRef.current;
      if (!current) return null;
      // 가져오는 동안의 변경은 곧 통째로 바뀔 옛 데이터의 것이라 적용하지 않는다(commit도 버린다). 성공처럼 보이지 않게 문구를 돌려준다
      if (replacing.current) return IMPORTING_MESSAGE;
      let next: UndoHistory;
      try {
        next = record(current, command, makeCtx());
      } catch (e) {
        if (e instanceof DomainError) return errorMessage(e.code);
        throw e;
      }
      if (next !== current) commit(next);
      return null;
    },
    [commit],
  );

  /**
   * 이력을 한 단계 옮긴다(실행 취소·다시 실행). 옮길 것이 없으면 아무것도 하지 않는다.
   * 가져오는 동안에도 아무것도 하지 않는다(commit이 버린다). 가져오기가 끝나면 이력을 새로 시작하므로 옛 이력을 옮길 까닭이 없다
   */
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

  /**
   * 가져오기(spec-v3 "내보내기와 가져오기"): 지금 데이터를 데이터 폴더에 사본으로 남기고 가져온 데이터로 통째로 바꾼다.
   * 합치지 않고, 실행 취소 이력에 넣지 않는다. 이력은 새로 시작하고 30일 지난 휴지통은 앱을 켜서 불러올 때처럼 정리한다.
   * 실패하면(사본을 못 만듦 등) 아무것도 바꾸지 않고 이유를 돌려준다.
   *
   * 300ms 묶음 저장과 순서가 꼬이지 않게 한다.
   * - 기다리던 저장은 보내지 않는다. 그 변경은 지금 데이터에 들어 있어 사본에 남는다. 실패하면 그때 보낸다.
   * - 이미 보낸 저장은 main이 받은 순서대로 이 요청보다 먼저 끝낸다(같은 창의 IPC는 순서대로 오고, 저장은 기다리지 않고 끝난다).
   * - 바꾸는 동안 오는 변경(메뉴 막대 아이콘의 체크 등)은 버린다. 늦게 저장된 옛 데이터가 가져온 데이터를 덮지 않는다.
   *   dispatch는 IMPORTING_MESSAGE를 돌려주고, 실행 취소·다시 실행은 아무것도 하지 않고, 사람의 조작이 아닌 변경(휴지통 정리)은 commit이 버린다.
   */
  const importData = useCallback(
    async (incoming: Data): Promise<string | null> => {
      const before = historyRef.current;
      if (!before || replacing.current) return "데이터를 불러오는 중이거나 이미 가져오는 중입니다";
      replacing.current = true;
      const hadPendingSave = timer.current !== null;
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
      let result: IpcResult;
      try {
        result = await window.tasker.importData(before.data, incoming);
      } catch (e) {
        // IPC가 예외로 끝나도 실패와 같이 다룬다: 기다리던 저장을 다시 보내고 이유를 돌려준다
        result = { ok: false, reason: e instanceof Error ? e.message : String(e) };
      } finally {
        replacing.current = false;
      }
      if (!result.ok) {
        if (hadPendingSave) saveNow();
        return result.reason;
      }
      // 앱을 켜서 불러올 때처럼 받아들인다(이력 새로 시작, 휴지통 정리로 바뀐 것만 다시 저장)
      adopt(incoming);
      // 저장 실패 알림은 옛 데이터의 것이다. 가져온 데이터는 방금 저장됐다
      setProblem((p) => (p?.kind === "save" ? null : p));
      return null;
    },
    [adopt, saveNow],
  );

  return { data: history?.data ?? null, today, dispatch, undo, redo, current, importData, problem, retrySave: saveNow };
}
