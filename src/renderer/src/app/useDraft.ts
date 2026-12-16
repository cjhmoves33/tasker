import { useToast } from "@astryxdesign/core/Toast";
import { useRef, useState } from "react";
import type { Command } from "../../../shared/domain";
import type { Dispatch } from "./useTasker";

/**
 * 초안은 ref에도 든다. 시각 칸(Astryx TimeInput)은 나갈 때·Enter 때 마지막 글자를 onChange로 넘긴 다음
 * 같은 이벤트 안에서 onBlur·onKeyDown을 불러 그때 state는 아직 옛 값이다. 저장은 ref의 마지막 초안을 본다.
 */
export function useDraft(value: string, toCommand: (v: string) => Command, dispatch: Dispatch) {
  const [draft, setDraftState] = useState(value);
  const [shownValue, setShownValue] = useState(value);
  if (value !== shownValue) {
    setShownValue(value);
    if (draft.trim() !== value) setDraftState(value);
  }
  const latest = useRef<{ base: string; draft: string } | null>(null);
  const showToast = useToast();
  const setDraft = (v: string) => {
    latest.current = { base: value, draft: v };
    setDraftState(v);
  };
  const save = () => {
    const edit = latest.current;
    if (edit === null || edit.base !== value || edit.draft === value) return;
    dispatch(toCommand(edit.draft), (e) => {
      if (!e) return;
      setDraft(value);
      showToast({ body: `${e} 원래대로 돌렸습니다.`, type: "error", uniqueID: "draft-revert" });
    });
  };
  return { draft, setDraft, save };
}
