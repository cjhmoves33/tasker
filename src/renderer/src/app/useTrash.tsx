import { Button } from "@astryxdesign/core/Button";
import { useToast } from "@astryxdesign/core/Toast";
import { useEffect, useRef } from "react";
import type { Data, DetailRef } from "../../../shared/domain";
import type { Dispatch, ShowRejection } from "./useTasker";

type Options = {
  data: Data | null;
  dispatch: Dispatch;
  undo: () => void;
  /** 지금 데이터(useTasker().current) */
  current: () => Data | null;
};

export function useTrash({
  data,
  dispatch,
  undo,
  current,
}: Options): (ref: DetailRef, showRejection: ShowRejection) => void {
  const showToast = useToast();
  const shown = useRef<{ dismiss: () => void; after: Data } | null>(null);

  useEffect(() => {
    if (shown.current && shown.current.after !== data) {
      shown.current.dismiss();
      shown.current = null;
    }
  }, [data]);

  return (ref, showRejection) =>
    dispatch(
      ref.kind === "project" ? { type: "project.delete", id: ref.id } : { type: "task.delete", id: ref.id },
      (message) => {
        showRejection(message);
        const after = current();
        if (message || !after) return;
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
      },
    );
}
