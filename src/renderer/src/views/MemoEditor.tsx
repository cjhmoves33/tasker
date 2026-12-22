import { VStack } from "@astryxdesign/core/VStack";
import { RichTextEditor, type RichTextEditorRef, markdownToEditorStateJSON } from "@astryxdesign/richtext";
import { $getRoot } from "lexical";
import { type MouseEvent, type Ref, useImperativeHandle, useRef, useState } from "react";
import type { Command } from "../../../shared/domain";
import { useSaveWithoutLeaving } from "../app/editedField";
import { useDraft } from "../app/useDraft";
import type { Dispatch } from "../app/useTasker";
import { MemoLinkPopover } from "./MemoLinkPopover";
import { MemoSlashMenu } from "./MemoSlashMenu";
import { MemoTyping } from "./MemoTyping";
import { $linkTypedLinkOnLeave } from "./memoTypedLinks";

export type MemoHandle = { focusStart: () => void };

const seedEditor = (memo: string, version: number) => ({
  memo,
  version,
  initialState: markdownToEditorStateJSON(memo),
});

function openLinkOnCommandClick(e: MouseEvent) {
  const link = e.metaKey && e.target instanceof Element ? e.target.closest("a") : null;
  if (!link) return;
  e.preventDefault();
  window.open(link.href, "_blank");
}

export function MemoEditor({
  ref,
  memo,
  toCommand,
  dispatch,
}: {
  ref: Ref<MemoHandle>;
  memo: string;
  toCommand: (memo: string) => Command;
  dispatch: Dispatch;
}) {
  const editor = useRef<RichTextEditorRef>(null);
  const { draft, setDraft, save } = useDraft(memo, toCommand, dispatch);
  const [shown, setShown] = useState(() => seedEditor(memo, 0));
  if (draft !== shown.memo) setShown(seedEditor(draft, shown.version + 1));

  useImperativeHandle(ref, () => ({
    focusStart: () => {
      const lexical = editor.current?.getEditor();
      lexical?.update(() => void $getRoot().selectStart(), { onUpdate: () => lexical.focus() });
    },
  }));

  const saveEdited = () => {
    if (!editor.current) return;
    const edited = editor.current.getMarkdown();
    setShown((s) => ({ ...s, memo: edited }));
    setDraft(edited);
    save();
  };

  useSaveWithoutLeaving(() => {
    if (editor.current?.getEditor()?.getRootElement()?.contains(document.activeElement)) saveEdited();
  });

  return (
    <VStack
      minHeight="100%"
      data-own-undo
      onClick={(e) => {
        openLinkOnCommandClick(e);
        if (e.target === e.currentTarget) editor.current?.focus();
      }}
      onBlur={(e) => {
        if (e.currentTarget.contains(e.relatedTarget)) return;
        editor.current?.getEditor().update($linkTypedLinkOnLeave, { discrete: true });
        saveEdited();
      }}
    >
      <RichTextEditor
        key={shown.version}
        ref={editor}
        label="메모"
        isLabelHidden
        placeholder="메모를 쓰거나 /로 서식을 고르세요."
        defaultValue={shown.initialState}
        plugins={
          <>
            <MemoTyping />
            <MemoSlashMenu />
            <MemoLinkPopover />
          </>
        }
      />
    </VStack>
  );
}
