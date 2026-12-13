import { Button } from "@astryxdesign/core/Button";
import { useToast } from "@astryxdesign/core/Toast";
import { useEffect, useRef } from "react";
import type { Data, DetailRef } from "../../../shared/domain";
import type { Dispatch } from "./useTasker";

type Options = {
  data: Data | null;
  dispatch: Dispatch;
  undo: () => void;
  /** 지금 데이터(useTasker().current) */
  current: () => Data | null;
};

/**
 * 업무·할 일 삭제 (spec-v2 "휴지통·실행 취소의 화면 동작"): 확인창 없이 휴지통으로 보내고,
 * 화면 아래에 "삭제함 · [실행 취소]" 안내를 잠깐 띄운다. 실행 취소는 ⌘Z와 같은 이력 한 단계다.
 * 안내가 떠 있는 동안 데이터가 다시 바뀌면(다른 변경, ⌘Z) 안내를 내린다. 안내의 실행 취소가 삭제 아닌 다른 변경을 실행 취소하지 않게 하려는 것이다.
 * 지운 뒤 화면(오늘 범위, 패널 닫기)은 App이 resolveScope·detail로 정한다.
 */
export function useTrash({ data, dispatch, undo, current }: Options): (ref: DetailRef) => string | null {
  const showToast = useToast();
  const shown = useRef<{ dismiss: () => void; after: Data } | null>(null);

  useEffect(() => {
    if (shown.current && shown.current.after !== data) {
      shown.current.dismiss();
      shown.current = null;
    }
  }, [data]);

  return (ref) => {
    const message = dispatch(
      ref.kind === "project" ? { type: "project.delete", id: ref.id } : { type: "task.delete", id: ref.id },
    );
    const after = current();
    if (message || !after) return message;
    const dismiss = showToast({
      body: "삭제함",
      // 연달아 지우면 안내 하나를 새 삭제의 것으로 바꾼다
      uniqueID: "trash",
      endContent: (
        <Button
          label="실행 취소"
          variant="secondary"
          size="sm"
          onClick={() => {
            if (current() === after) undo();
            dismiss();
          }}
        />
      ),
      onHide: () => {
        if (shown.current?.dismiss === dismiss) shown.current = null;
      },
    });
    shown.current = { dismiss, after };
    return null;
  };
}
