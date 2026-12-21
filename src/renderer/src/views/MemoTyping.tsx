import { $isCodeNode } from "@lexical/code";
import { $createLinkNode, $isLinkNode, $toggleLink } from "@lexical/link";
import { $isListItemNode, type ListItemNode } from "@lexical/list";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { $isTableCellNode } from "@lexical/table";
import { $findMatchingParent } from "@lexical/utils";
import {
  $addUpdateTag,
  $createRangeSelectionFromDom,
  $createTextNode,
  $getNodeByKey,
  $getSelection,
  $isParagraphNode,
  $isRangeSelection,
  $isRootNode,
  $isTextNode,
  $setSelection,
  COMMAND_PRIORITY_CRITICAL,
  COMMAND_PRIORITY_LOW,
  COMMAND_PRIORITY_NORMAL,
  HISTORIC_TAG,
  HISTORY_PUSH_TAG,
  INDENT_CONTENT_COMMAND,
  INSERT_LINE_BREAK_COMMAND,
  INSERT_PARAGRAPH_COMMAND,
  IS_CODE,
  KEY_ARROW_RIGHT_COMMAND,
  KEY_BACKSPACE_COMMAND,
  KEY_TAB_COMMAND,
  type LexicalEditor,
  type LexicalNode,
  OUTDENT_CONTENT_COMMAND,
  PASTE_COMMAND,
  PASTE_TAG,
  type RangeSelection,
  SELECTION_CHANGE_COMMAND,
  SKIP_DOM_SELECTION_TAG,
  type TextNode,
  UNDO_COMMAND,
  type UpdateListenerPayload,
  mergeRegister,
} from "lexical";
import { useEffect, useLayoutEffect } from "react";
import { type TypedLink, endsWithUnfinishedLink, finishedLinkAround, webAddress } from "../app/memoLinks";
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

const $isTypingCode = (selection: RangeSelection) =>
  selection.hasFormat("code") || $findMatchingParent(selection.anchor.getNode(), $isCodeNode) !== null;

function $pasteAsLink(selection: RangeSelection, address: string): void {
  if (!selection.isCollapsed()) {
    $toggleLink(address);
    return;
  }
  const link = $createLinkNode(address).append($createTextNode(address));
  selection.insertNodes([link]);
  link.selectNext(0, 0);
}

function registerMarkdownPaste(editor: LexicalEditor) {
  return editor.registerCommand(
    PASTE_COMMAND,
    (event) => {
      const data = event instanceof ClipboardEvent ? event.clipboardData : null;
      const onScreen = $createRangeSelectionFromDom(window.getSelection(), editor);
      if (onScreen) $setSelection(onScreen);
      const selection = $getSelection();
      if (!data || !$isRangeSelection(selection)) return false;
      const address = webAddress(data.getData("text/plain"));
      if (address !== null && !$isTypingCode(selection)) {
        event.preventDefault();
        $addUpdateTag(PASTE_TAG);
        $pasteAsLink(selection, address);
        return true;
      }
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

const $typedBeforeCaret = () => {
  const caret = $caret();
  const text = caret?.getNode();
  return caret && $isTextNode(text) ? text.getTextContent().slice(0, caret.offset) : "";
};

function registerUnfinishedLinkStaysText(editor: LexicalEditor) {
  return editor.registerUpdateListener(({ tags, editorState, prevEditorState }) => {
    if (!tags.has(HISTORY_PUSH_TAG) || tags.has(HISTORIC_TAG)) return;
    const typed = prevEditorState.read($typedBeforeCaret);
    if (endsWithUnfinishedLink(typed) && !editorState.read($typedBeforeCaret).endsWith(typed))
      editor.dispatchCommand(UNDO_COMMAND, undefined);
  });
}

type LinkAtCaret = { text: TextNode; link: TypedLink };

function $finishedLinkAtCaret(): LinkAtCaret | null {
  const caret = $caret();
  const text = caret?.getNode();
  if (!caret || !$isTextNode(text) || text.hasFormat("code")) return null;
  if ($findMatchingParent(text, (n) => $isLinkNode(n) || $isCodeNode(n))) return null;
  const link = finishedLinkAround(text.getTextContent(), caret.offset);
  return link && { text, link };
}

function $replaceWithLink(text: TextNode, { start, end, label, url }: TypedLink): void {
  const selection = $getSelection();
  const caret =
    $isRangeSelection(selection) && selection.isCollapsed() && selection.anchor.key === text.getKey()
      ? selection.anchor.offset
      : null;
  const [first, second] = text.splitText(start, end);
  const typed = start === 0 ? first : second;
  const link = $createLinkNode(url).append($createTextNode(label).setFormat(typed.getFormat()));
  typed.replace(link);
  if (caret === null || caret < end) return;
  const after = link.getNextSibling();
  if ($isTextNode(after)) after.select(caret - end, caret - end);
  else link.selectNext(0, 0);
}

export function $linkFinishedLinkAtCaret(): void {
  const atCaret = $finishedLinkAtCaret();
  if (atCaret) $replaceWithLink(atCaret.text, atCaret.link);
}

function registerFinishedLinkOnLeave(editor: LexicalEditor) {
  const sameLink = (a: TypedLink, b: TypedLink) => a.start === b.start && a.end === b.end && a.url === b.url;
  return editor.registerUpdateListener(({ tags, editorState, prevEditorState }) => {
    if (tags.has(HISTORIC_TAG) || editor.isComposing()) return;
    const left = prevEditorState.read(() => {
      const atCaret = $finishedLinkAtCaret();
      return atCaret && { key: atCaret.text.getKey(), link: atCaret.link };
    });
    if (!left) return;
    const isStillInside = editorState.read(() => $finishedLinkAtCaret()?.text.getKey() === left.key);
    if (isStillInside) return;
    editor.update(() => {
      const text: LexicalNode | null = $getNodeByKey(left.key);
      if (!$isTextNode(text) || !text.isAttached()) return;
      const now = finishedLinkAround(text.getTextContent(), left.link.start + 1);
      if (now && sameLink(now, left.link) && $finishedLinkAtCaret()?.text.getKey() !== left.key)
        $replaceWithLink(text, now);
    });
  });
}

function $toggleCodeByBacktick(): boolean {
  const selection = $getSelection();
  if (!$isRangeSelection(selection) || $findMatchingParent(selection.anchor.getNode(), $isCodeNode)) return false;
  if (selection.isCollapsed()) {
    if (!selection.hasFormat("code")) return false;
    selection.formatText("code");
    return true;
  }
  const texts = selection.getNodes().filter($isTextNode);
  const isAllCode = texts.length > 0 && texts.every((text) => text.hasFormat("code"));
  selection.formatText("code", isAllCode ? 0 : IS_CODE);
  return true;
}

function registerBacktickCode(editor: LexicalEditor) {
  const onBeforeInput = (event: InputEvent) => {
    if (event.inputType !== "insertText" || event.data !== "`") return;
    let isToggled = false;
    editor.update(() => void (isToggled = $toggleCodeByBacktick()), { discrete: true });
    if (!isToggled) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  return editor.registerRootListener((root, previous) => {
    previous?.removeEventListener("beforeinput", onBeforeInput, true);
    root?.addEventListener("beforeinput", onBeforeInput, true);
  });
}

function registerArrowLeavesCode(editor: LexicalEditor) {
  return editor.registerCommand(
    KEY_ARROW_RIGHT_COMMAND,
    (event) => {
      if (event.shiftKey || event.altKey || event.metaKey || event.ctrlKey) return false;
      const selection = $getSelection();
      if (!$isRangeSelection(selection) || !selection.isCollapsed() || !selection.hasFormat("code")) return false;
      const text = selection.anchor.getNode();
      if (!$isTextNode(text) || !text.hasFormat("code") || selection.anchor.offset !== text.getTextContentSize())
        return false;
      event.preventDefault();
      selection.formatText("code");
      return true;
    },
    COMMAND_PRIORITY_LOW,
  );
}

function registerNewLineStartsPlain(editor: LexicalEditor) {
  const $startPlain = () => {
    const selection = $getSelection();
    if ($isRangeSelection(selection)) {
      selection.setFormat(0);
      selection.setStyle("");
    }
    return false;
  };
  return mergeRegister(
    editor.registerCommand(INSERT_PARAGRAPH_COMMAND, $startPlain, COMMAND_PRIORITY_CRITICAL),
    editor.registerCommand(INSERT_LINE_BREAK_COMMAND, $startPlain, COMMAND_PRIORITY_CRITICAL),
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
        registerUnfinishedLinkStaysText(editor),
        registerFinishedLinkOnLeave(editor),
        registerBacktickCode(editor),
        registerArrowLeavesCode(editor),
        registerNewLineStartsPlain(editor),
      ),
    [editor],
  );
  return null;
}
