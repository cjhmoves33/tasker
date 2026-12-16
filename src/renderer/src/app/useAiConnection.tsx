import { Button } from "@astryxdesign/core/Button";
import { useToast } from "@astryxdesign/core/Toast";
import { useEffect, useEffectEvent, useRef } from "react";
import {
  type AiChange,
  type AiMarks,
  AiRejection,
  NO_MARKS,
  type Data,
  aiCommand,
  aiFind,
  aiGet,
  aiOverview,
  aiReply,
  aiRevert,
  describeMarks,
  isReverted,
  markAiChanges,
} from "../../../shared/domain";
import type { AiRequest, IpcResult } from "../../../shared/ipc";
import { aiRejectionText, changeNotice, keptNotice } from "./aiConnection";
import { saveEditedField } from "./editedField";
import { KOREAN_HOLIDAYS } from "./holidays";
import { type Dispatch, makeCtx } from "./useTasker";

type Options = {
  data: Data | null;
  dispatch: Dispatch;
  readLatestData: () => Data | null;
  saveNow: () => Promise<IpcResult>;
};

const NOTICE_MS = 10_000;

function useChangeNotice({ data, dispatch, readLatestData }: Omit<Options, "saveNow">) {
  const showToast = useToast();
  const shown = useRef<{ dismiss: () => void; marks: AiMarks } | null>(null);

  const close = () => {
    shown.current?.dismiss();
    shown.current = null;
  };

  useEffect(() => {
    const latest = readLatestData();
    if (shown.current && latest && isReverted(latest, shown.current.marks)) close();
  }, [data, readLatestData]);

  const revert = (marks: AiMarks) => {
    const latest = readLatestData();
    close();
    if (!latest) return;
    const { command, kept } = aiRevert(latest, marks);
    const rejections: string[] = [];
    if (command)
      dispatch(command, (message) => {
        if (message) rejections.push(message);
      });
    const left = keptNotice(kept);
    if (rejections.length > 0) showToast({ body: rejections.join(" "), type: "error", uniqueID: "ai-change" });
    else if (left) showToast({ body: left, uniqueID: "ai-change" });
  };

  return (before: Data, after: Data) => {
    const marks = markAiChanges(shown.current?.marks ?? NO_MARKS, before, after);
    const body = changeNotice(describeMarks(after, marks));
    if (!body) return close();
    const dismiss = showToast({
      body,
      uniqueID: "ai-change",
      collisionBehavior: "overwrite",
      autoHideDuration: NOTICE_MS,
      endContent: <Button label="실행 취소" variant="secondary" size="sm" onClick={() => revert(marks)} />,
      onHide: () => {
        if (shown.current?.dismiss === dismiss) shown.current = null;
      },
    });
    shown.current = { dismiss, marks };
  };
}

export function useAiConnection({ data, dispatch, readLatestData, saveNow }: Options): void {
  const notify = useChangeNotice({ data, dispatch, readLatestData });

  function loadedData(): Data {
    const latest = readLatestData();
    if (!latest) throw new Error("데이터를 아직 읽지 못했습니다");
    return latest;
  }

  async function change(asked: AiChange): Promise<IpcResult<unknown>> {
    saveEditedField();
    const before = loadedData();
    const rejections: string[] = [];
    dispatch(aiCommand(before, asked, makeCtx()), (message) => {
      if (message) rejections.push(message);
    });
    if (rejections.length > 0) return { ok: false, reason: rejections.join(" ") };
    const after = loadedData();
    if (after !== before) notify(before, after);
    const saved = await saveNow();
    if (!saved.ok) return { ok: false, reason: `Tasker에서 바꿨지만 저장하지 못했습니다. ${saved.reason}` };
    return { ok: true, value: { changed: aiReply(before, after, asked) } };
  }

  async function answerTo(request: AiRequest): Promise<IpcResult<unknown>> {
    if (request.kind === "change") return change(request.change);
    const latest = loadedData();
    const { today } = makeCtx();
    switch (request.kind) {
      case "overview":
        return { ok: true, value: aiOverview(latest, today, KOREAN_HOLIDAYS) };
      case "find":
        return { ok: true, value: aiFind(latest, request.search, today, KOREAN_HOLIDAYS) };
      case "get":
        return { ok: true, value: aiGet(latest, request.items, today, KOREAN_HOLIDAYS) };
    }
  }

  const answer = useEffectEvent(async (request: AiRequest): Promise<IpcResult<unknown>> => {
    try {
      return await answerTo(request);
    } catch (e) {
      if (!(e instanceof AiRejection)) return { ok: false, reason: e instanceof Error ? e.message : String(e) };
      const unchanged = request.kind === "change" ? " 아무것도 바꾸지 않았습니다." : "";
      return { ok: false, reason: `${aiRejectionText(e)}${unchanged}` };
    }
  });

  const isLoaded = data !== null;
  useEffect(() => {
    if (!isLoaded) return;
    const stop = window.tasker.onAiQuestion(({ id, request }) => {
      void answer(request).then((result) => window.tasker.sendAiAnswer(id, result));
    });
    window.tasker.sendAiReady();
    return stop;
  }, [isLoaded]);
}
