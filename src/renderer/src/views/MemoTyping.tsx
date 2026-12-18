import { $isCodeNode } from "@lexical/code";
import { $isListItemNode, type ListItemNode } from "@lexical/list";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { $isTableCellNode } from "@lexical/table";
import { $findMatchingParent } from "@lexical/utils";
import {
  $addUpdateTag,
  $getSelection,
  $isParagraphNode,
  $isRangeSelection,
  $isRootNode,
  $isTextNode,
  COMMAND_PRIORITY_CRITICAL,
  COMMAND_PRIORITY_LOW,
  COMMAND_PRIORITY_NORMAL,
  HISTORIC_TAG,
  HISTORY_PUSH_TAG,
  INDENT_CONTENT_COMMAND,
  KEY_BACKSPACE_COMMAND,
  KEY_TAB_COMMAND,
  type LexicalEditor,
  type LexicalNode,
  OUTDENT_CONTENT_COMMAND,
  PASTE_COMMAND,
  PASTE_TAG,
  SELECTION_CHANGE_COMMAND,
  SKIP_DOM_SELECTION_TAG,
  type TextNode,
  UNDO_COMMAND,
  type UpdateListenerPayload,
  mergeRegister,
} from "lexical";
import { useEffect, useLayoutEffect } from "react";
import { pastedMarkdown } from "../app/pastedMarkdown";
import { $blocksOf, $turnLineInto } from "./memoBlocks";

function $caret() {
  const selection = $getSelection();
  return $isRangeSelection(selection) && selection.isCollapsed() ? selection.anchor : null;
}

const $caretPlaceOutsideCode = () => {
  const caret = $caret();
  return caret && !$findMatchingParent(caret.getNode(), $isCodeNode) ? `${caret.key}:${caret.offset}` : null;
};

const $listItemOf = (node: LexicalNode) => $findMatchingParent(node, (n): n is ListItemNode => $isListItemNode(n));

function registerTabInLists(editor: LexicalEditor) {
  return editor.registerCommand(
    KEY_TAB_COMMAND,
    (event) => {
      const selection = $getSelection();
      if (!$isRangeSelection(selection)) return false;
      const [start, end] = selection.isBackward()
        ? [selection.focus, selection.anchor]
        : [selection.anchor, selection.focus];
      if ($findMatchingParent(start.getNode(), $isCodeNode)) return false;
      const first = $listItemOf(start.getNode());
      const isInList = first !== null && $listItemOf(end.getNode()) !== null;
      if (!isInList) return true;
      event.preventDefault();
      if (event.shiftKey) editor.dispatchCommand(OUTDENT_CONTENT_COMMAND);
      else if (first.getPreviousSibling()) editor.dispatchCommand(INDENT_CONTENT_COMMAND);
      return true;
    },
    COMMAND_PRIORITY_LOW,
  );
}

function registerBackspaceRevert(editor: LexicalEditor) {
  let convertedAt: string | null = null;
  return mergeRegister(
    editor.registerUpdateListener(({ tags, editorState, dirtyElements, dirtyLeaves }) => {
      if (tags.has(HISTORY_PUSH_TAG)) convertedAt = editorState.read($caretPlaceOutsideCode);
      else if (dirtyElements.size > 0 || dirtyLeaves.size > 0) convertedAt = null;
    }),
    editor.registerCommand(
      KEY_BACKSPACE_COMMAND,
      (event) => {
        if (convertedAt === null || convertedAt !== $caretPlaceOutsideCode()) return false;
        event.preventDefault();
        return editor.dispatchCommand(UNDO_COMMAND);
      },
      COMMAND_PRIORITY_NORMAL,
    ),
  );
}

const CHECKBOX = /^\[([ xX]?)\] $/u;

type TypedMarker = { text: TextNode; length: number; markdown: string };

function $typedMarker(): TypedMarker | null {
  const caret = $caret();
  const text = caret?.getNode();
  if (!caret || !$isTextNode(text) || text.hasFormat("code") || text.getPreviousSibling()) return null;
  const line = text.getParent();
  const typed = text.getTextContent().slice(0, caret.offset);
  const marker = { text, length: typed.length };
  const isTopParagraph = $isParagraphNode(line) && $isRootNode(line.getParent());
  if (!isTopParagraph && !$isListItemNode(line)) return null;
  if (isTopParagraph && typed === "---" && line.getTextContent() === typed) return { ...marker, markdown: "---" };
  const checkbox = CHECKBOX.exec(typed);
  return checkbox && { ...marker, markdown: checkbox[1].trim() === "" ? "- [ ] " : "- [x] " };
}

function registerOwnShortcuts(editor: LexicalEditor) {
  const didTypeOneLetter = ({ editorState, prevEditorState }: UpdateListenerPayload) => {
    const now = editorState.read($caret);
    const before = prevEditorState.read($caret);
    return now !== null && now.key === before?.key && now.offset === before.offset + 1;
  };
  return editor.registerUpdateListener((update) => {
    if (update.tags.has(HISTORIC_TAG) || update.dirtyLeaves.size === 0 || editor.isComposing()) return;
    if (!didTypeOneLetter(update) || !update.editorState.read($typedMarker)) return;
    editor.update(() => {
      const marker = $typedMarker();
      const line = marker?.text.getParent();
      if (!marker || !line) return;
      marker.text.spliceText(0, marker.length, "");
      $turnLineInto(editor, line, marker.markdown);
      $addUpdateTag(HISTORY_PUSH_TAG);
    });
  });
}

const FORMATTED_HTML = /<(?:h[1-6]|ul|ol|li|strong|b|em|i|a|table|blockquote|code|pre)[\s>]/iu;

function registerMarkdownPaste(editor: LexicalEditor) {
  return editor.registerCommand(
    PASTE_COMMAND,
    (event) => {
      const data = event instanceof ClipboardEvent ? event.clipboardData : null;
      const selection = $getSelection();
      if (!data || !$isRangeSelection(selection)) return false;
      if (data.types.includes("application/x-lexical-editor") || FORMATTED_HTML.test(data.getData("text/html")))
        return false;
      const keepsPlainText = (n: LexicalNode) => $isCodeNode(n) || $isTableCellNode(n);
      if ($findMatchingParent(selection.anchor.getNode(), keepsPlainText)) return false;
      const markdown = pastedMarkdown(data.getData("text/plain"));
      if (markdown === null) return false;
      event.preventDefault();
      $addUpdateTag(PASTE_TAG);
      selection.insertNodes($blocksOf(editor, markdown));
      return true;
    },
    COMMAND_PRIORITY_NORMAL,
  );
}

const useEffectBeforeEditorPlugins = useLayoutEffect;

function registerLateSelectionStaysOutside(editor: LexicalEditor) {
  return editor.registerCommand(
    SELECTION_CHANGE_COMMAND,
    () => {
      if (!editor.getRootElement()?.contains(document.activeElement)) $addUpdateTag(SKIP_DOM_SELECTION_TAG);
      return false;
    },
    COMMAND_PRIORITY_CRITICAL,
  );
}

export function MemoTyping() {
  const [editor] = useLexicalComposerContext();
  useEffectBeforeEditorPlugins(() => registerOwnShortcuts(editor), [editor]);
  useEffect(
    () =>
      mergeRegister(
        registerTabInLists(editor),
        registerBackspaceRevert(editor),
        registerMarkdownPaste(editor),
        registerLateSelectionStaysOutside(editor),
      ),
    [editor],
  );
  return null;
}
