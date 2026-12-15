import { Button } from "@astryxdesign/core/Button";
import { useToast } from "@astryxdesign/core/Toast";
import { useEffect, useRef } from "react";
import type { Data, DetailRef } from "../../../shared/domain";
import type { Dispatch, ShowRejection } from "./useTasker";

type Options = {
  data: Data | null;
  dispatch: Dispatch;
  undo: () => void;
  readLatestData: () => Data | null;
};

export function useTrash({
  data,
  dispatch,
  undo,
  readLatestData,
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
        const after = readLatestData();
        if (message || !after) return;
        const dismiss = showToast({
          body: "삭제함",
          uniqueID: "trash",
          collisionBehavior: "overwrite",
          endContent: (
            <Button
              label="실행 취소"
              variant="secondary"
              size="sm"
              onClick={() => {
                if (readLatestData() === after) undo();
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
