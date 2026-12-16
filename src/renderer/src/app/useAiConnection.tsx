import { Button } from "@astryxdesign/core/Button";
import { useToast } from "@astryxdesign/core/Toast";
import { useEffect, useEffectEvent, useRef } from "react";
import {
  type AiChange,
  AiRejection,
  type Data,
  type DetailRef,
  aiChanges,
  aiCommand,
  aiFind,
  aiGet,
  aiOverview,
  aiTouches,
} from "../../../shared/domain";
import type { AiRequest, IpcResult } from "../../../shared/ipc";
import { aiRejectionText, changeNotice } from "./aiConnection";
import { KOREAN_HOLIDAYS } from "./holidays";
import { leaveFocusedField } from "./leaveFocusedField";
import { type Dispatch, makeCtx } from "./useTasker";

type Options = {
  data: Data | null;
  selected: DetailRef | null;
  dispatch: Dispatch;
  undo: () => void;
  readLatestData: () => Data | null;
};

const NOTICE_MS = 10_000;

function useChangeNotice({ data, undo, readLatestData }: Omit<Options, "dispatch" | "selected">) {
  const showToast = useToast();
  const shown = useRef<{ dismiss: () => void; before: Data; after: Data; steps: number } | null>(null);

  const close = () => {
    shown.current?.dismiss();
    shown.current = null;
  };

  useEffect(() => {
    if (shown.current && shown.current.after !== data) close();
  }, [data]);

  return (from: Data, after: Data) => {
    if (from === after) return;
    const earlier = shown.current?.after === from ? shown.current : null;
    const before = earlier?.before ?? from;
    const steps = (earlier?.steps ?? 0) + 1;
    const body = changeNotice(aiChanges(before, after));
    if (!body) return close();
    const dismiss = showToast({
      body,
      uniqueID: "ai-change",
      collisionBehavior: "overwrite",
      autoHideDuration: NOTICE_MS,
      endContent: (
        <Button
          label="실행 취소"
          variant="secondary"
          size="sm"
          onClick={() => {
            if (readLatestData() === after) for (let i = 0; i < steps; i++) undo();
            dismiss();
          }}
        />
      ),
      onHide: () => {
        if (shown.current?.dismiss === dismiss) shown.current = null;
      },
    });
    shown.current = { dismiss, before, after, steps };
  };
}

export function useAiConnection({ data, selected, dispatch, undo, readLatestData }: Options): void {
  const notify = useChangeNotice({ data, undo, readLatestData });

  function loadedData(): Data {
    const latest = readLatestData();
    if (!latest) throw new Error("데이터를 아직 읽지 못했습니다");
    return latest;
  }

  function change(asked: AiChange): IpcResult<unknown> {
    const ctx = makeCtx();
    const planned = aiCommand(loadedData(), asked, ctx);
    const isBeingEdited = selected !== null && aiTouches(loadedData(), planned, ctx, selected);
    if (isBeingEdited) leaveFocusedField();
    const before = loadedData();
    const rejections: string[] = [];
    dispatch(isBeingEdited ? aiCommand(before, asked, ctx) : planned, (message) => {
      if (message) rejections.push(message);
    });
    if (rejections.length > 0) return { ok: false, reason: rejections.join(" ") };
    const after = readLatestData() ?? before;
    notify(before, after);
    return { ok: true, value: { changed: aiChanges(before, after) } };
  }

  function answerTo(request: AiRequest): IpcResult<unknown> {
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

  const answer = useEffectEvent((request: AiRequest): IpcResult<unknown> => {
    try {
      return answerTo(request);
    } catch (e) {
      if (!(e instanceof AiRejection)) return { ok: false, reason: e instanceof Error ? e.message : String(e) };
      const unchanged = request.kind === "change" ? " 아무것도 바꾸지 않았습니다." : "";
      return { ok: false, reason: `${aiRejectionText(e)}${unchanged}` };
    }
  });

  const isLoaded = data !== null;
  useEffect(() => {
    if (!isLoaded) return;
    const stop = window.tasker.onAiQuestion(({ id, request }) => window.tasker.sendAiAnswer(id, answer(request)));
    window.tasker.sendAiReady();
    return stop;
  }, [isLoaded]);
}
