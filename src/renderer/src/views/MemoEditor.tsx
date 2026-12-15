import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { RichTextEditor, type RichTextEditorRef, markdownToEditorStateJSON } from "@astryxdesign/richtext";
import { type MouseEvent, useRef, useState } from "react";
import type { Command } from "../../../shared/domain";
import { useDraft } from "../app/useDraft";
import type { Dispatch } from "../app/useTasker";
import { MemoSlashMenu } from "./MemoSlashMenu";
import { MemoTyping } from "./MemoTyping";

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
  memo,
  toCommand,
  dispatch,
}: {
  memo: string;
  toCommand: (memo: string) => Command;
  dispatch: Dispatch;
}) {
  const editor = useRef<RichTextEditorRef>(null);
  const { draft, setDraft, save } = useDraft(memo, toCommand, dispatch);
  const [shown, setShown] = useState(() => seedEditor(memo, 0));
  if (draft !== shown.memo) setShown(seedEditor(draft, shown.version + 1));

  const saveEdited = () => {
    if (!editor.current) return;
    const edited = editor.current.getMarkdown();
    setShown((s) => ({ ...s, memo: edited }));
    setDraft(edited);
    save();
  };

  return (
    <VStack
      gap={2}
      data-own-undo
      onClick={openLinkOnCommandClick}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) saveEdited();
      }}
    >
      <Text type="label" color="secondary">
        메모
      </Text>
      <RichTextEditor
        key={shown.version}
        ref={editor}
        label="메모"
        isLabelHidden
        placeholder="메모를 쓰거나 /로 서식을 고르세요."
        minHeight="10rem"
        defaultValue={shown.initialState}
        plugins={
          <>
            <MemoTyping />
            <MemoSlashMenu />
          </>
        }
      />
    </VStack>
  );
}
