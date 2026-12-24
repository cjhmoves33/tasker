import { MoreMenu } from "@astryxdesign/core/MoreMenu";
import { TextInput } from "@astryxdesign/core/TextInput";
import { useToast } from "@astryxdesign/core/Toast";
import { useRef, useState } from "react";
import type { Tag } from "../../../shared/domain";
import type { Dispatch } from "../app/useTasker";
import { type AskConfirm, errorStatus } from "./common";

export function TagNameField({ tag, dispatch, onClose }: { tag: Tag; dispatch: Dispatch; onClose: () => void }) {
  const [name, setName] = useState(tag.name);
  const [error, setError] = useState<string | null>(null);
  const showToast = useToast();
  const ignoresBlurAfterClose = useRef(false);

  const close = () => {
    ignoresBlurAfterClose.current = true;
    onClose();
  };
  const submit = (by: "enter" | "blur") => {
    if (ignoresBlurAfterClose.current) return;
    if (name === tag.name) return close();
    dispatch({ type: "tag.rename", id: tag.id, name }, (message) => {
      if (!message) return close();
      if (by === "enter") return setError(message);
      if (message !== error) showToast({ body: message, type: "error", uniqueID: "tag-rename" });
      close();
    });
  };

  return (
    <TextInput
      label="태그 이름"
      isLabelHidden
      size="sm"
      value={name}
      onChange={(value) => {
        setError(null);
        setName(value);
      }}
      onEnter={() => submit("enter")}
      onBlur={() => submit("blur")}
      onKeyDown={(e) => {
        if (e.key !== "Escape" || e.nativeEvent.isComposing) return;
        e.preventDefault();
        close();
      }}
      status={errorStatus(error)}
      hasAutoFocus
    />
  );
}

type TagMenuProps = {
  label: string;
  tag: Tag;
  onRename: () => void;
  dispatch: Dispatch;
  askConfirm: AskConfirm;
  onOpenChange?: (isOpen: boolean) => void;
};

export function TagMenu({ label, tag, onRename, dispatch, askConfirm, onOpenChange }: TagMenuProps) {
  return (
    <MoreMenu
      label={label}
      size="sm"
      alignment="end"
      onOpenChange={onOpenChange}
      items={[
        { label: "이름 바꾸기", onClick: onRename },
        {
          label: "삭제",
          variant: "destructive",
          onClick: () =>
            askConfirm({
              title: `'${tag.name}' 태그를 삭제할까요?`,
              description:
                "태그만 삭제되고, 이 태그가 붙어 있던 할 일은 그대로 남습니다. ⌘Z로 실행 취소할 수 있습니다.",
              onConfirm: (showRejection) => dispatch({ type: "tag.delete", id: tag.id }, showRejection),
            }),
        },
      ]}
    />
  );
}
