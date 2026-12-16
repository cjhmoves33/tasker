import { TextArea } from "@astryxdesign/core/TextArea";
import { useState } from "react";
import type { Command } from "../../../shared/domain";
import { useSaveWithoutLeaving } from "../app/editedField";
import { useDraft } from "../app/useDraft";
import type { Dispatch } from "../app/useTasker";

export function TitleField({
  label,
  value,
  isDone,
  toCommand,
  dispatch,
  onEnter,
}: {
  label: string;
  value: string;
  isDone: boolean;
  toCommand: (title: string) => Command;
  dispatch: Dispatch;
  onEnter: () => void;
}) {
  const title = useDraft(value, toCommand, dispatch);
  const [isEditing, setIsEditing] = useState(false);
  useSaveWithoutLeaving(() => {
    const isBetweenWords = title.draft !== title.draft.trim();
    if (isEditing && title.draft !== "" && !isBetweenWords) title.save();
  });
  return (
    <TextArea
      label={label}
      isLabelHidden
      size="lg"
      rows={1}
      isReadOnly={isDone && !isEditing}
      value={title.draft}
      onChange={(v) => title.setDraft(v.replace(/\s*\n\s*/gu, " "))}
      onFocus={() => setIsEditing(true)}
      onBlur={() => {
        setIsEditing(false);
        title.save();
      }}
      onKeyDown={(e) => {
        if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
        e.preventDefault();
        onEnter();
      }}
    />
  );
}
