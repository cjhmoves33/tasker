import { $isCodeNode } from "@lexical/code";
import { $createLinkNode, $isLinkNode, type LinkNode } from "@lexical/link";
import { $findMatchingParent } from "@lexical/utils";
import {
  $addUpdateTag,
  $createTextNode,
  $getEditor,
  $getNodeByKey,
  $getSelection,
  $isRangeSelection,
  $isTextNode,
  COMMAND_PRIORITY_CRITICAL,
  type EditorState,
  HISTORIC_TAG,
  HISTORY_PUSH_TAG,
  INSERT_LINE_BREAK_COMMAND,
  INSERT_PARAGRAPH_COMMAND,
  type LexicalEditor,
  type NodeKey,
  REDO_COMMAND,
  type TextNode,
  UNDO_COMMAND,
  mergeRegister,
} from "lexical";
import { type TypedLink, endsWithUnfinishedLink, finishedLinkAround, withScheme } from "../app/memoLinks";

type Typing = { key: NodeKey; start: number };

const typingIn = new WeakMap<LexicalEditor, Typing>();

function $typedBeforeCaret(): { key: NodeKey; typed: string } | null {
  const selection = $getSelection();
  if (!$isRangeSelection(selection) || !selection.isCollapsed()) return null;
  const text = selection.anchor.getNode();
  return $isTextNode(text)
    ? { key: text.getKey(), typed: text.getTextContent().slice(0, selection.anchor.offset) }
    : null;
}

function $selectedLinkText(): { text: TextNode; link: TypedLink } | null {
  const selection = $getSelection();
  if (!$isRangeSelection(selection) || selection.anchor.key !== selection.focus.key) return null;
  const text = selection.anchor.getNode();
  if (!$isTextNode(text) || text.hasFormat("code")) return null;
  if ($findMatchingParent(text, (node) => $isLinkNode(node) || $isCodeNode(node))) return null;
  const link = finishedLinkAround(text.getTextContent(), selection.anchor.offset, selection.focus.offset);
  return link && { text, link };
}

function $replaceWithLink(text: TextNode, { start, end, label, url }: TypedLink): LinkNode {
  const selection = $getSelection();
  const caret =
    $isRangeSelection(selection) && selection.isCollapsed() && selection.anchor.key === text.getKey()
      ? selection.anchor.offset
      : null;
  const [first, second] = text.splitText(start, end);
  const typed = start === 0 ? first : second;
  const link = $createLinkNode(withScheme(url)).append($createTextNode(label).setFormat(typed.getFormat()));
  typed.replace(link);
  const after = link.getNextSibling();
  if (caret !== null && caret > end && $isTextNode(after)) after.select(caret - end, caret - end);
  else if (caret !== null && caret >= end) link.selectNext(0, 0);
  return link;
}

function $linkTyping({ key, start }: Typing): LinkNode | null {
  const text = $getNodeByKey(key);
  if (!$isTextNode(text) || !text.isAttached()) return null;
  const link = finishedLinkAround(text.getTextContent(), start + 1);
  return link?.start === start ? $replaceWithLink(text, link) : null;
}

export function $linkTypedLinkOnLeave(): void {
  const editor = $getEditor();
  const typing = typingIn.get(editor);
  typingIn.delete(editor);
  if (typing) $linkTyping(typing);
}

function $finishBeforeCloser(editor: LexicalEditor): boolean {
  const typing = typingIn.get(editor);
  const selection = $getSelection();
  const at = $selectedLinkText();
  if (!typing || !at || !$isRangeSelection(selection) || !selection.isCollapsed()) return false;
  if (at.text.getKey() !== typing.key || selection.anchor.offset !== at.link.end - 1) return false;
  typingIn.delete(editor);
  $replaceWithLink(at.text, at.link).selectNext(0, 0);
  return true;
}

const textOf = (state: EditorState, key: NodeKey) => state.read(() => $getNodeByKey(key)?.getTextContent());

function $isCaretRightAfter(link: LinkNode): boolean {
  const selection = $getSelection();
  if (!$isRangeSelection(selection) || !selection.isCollapsed()) return false;
  const { anchor } = selection;
  if (anchor.type === "text") return anchor.key === link.getNextSibling()?.getKey() && anchor.offset === 0;
  return anchor.key === link.getParent()?.getKey() && anchor.offset === link.getIndexWithinParent() + 1;
}

export function registerTypedLinks(editor: LexicalEditor) {
  let isRedoing = false;
  const markRedoing = (isRedo: boolean) => () => {
    isRedoing = isRedo;
    return false;
  };
  const followTyping = (editorState: EditorState, prevEditorState: EditorState) => {
    const at = editorState.read(() => {
      const found = $selectedLinkText();
      return found && { key: found.text.getKey(), start: found.link.start, text: found.text.getTextContent() };
    });
    if (at && textOf(prevEditorState, at.key) !== at.text) {
      typingIn.set(editor, { key: at.key, start: at.start });
      return;
    }
    const typing = typingIn.get(editor);
    if (editor.isComposing() || !typing || (at?.key === typing.key && at.start === typing.start)) return;
    typingIn.delete(editor);
    editor.update(() => {
      const link = $linkTyping(typing);
      if (link && $isCaretRightAfter(link)) $addUpdateTag(HISTORY_PUSH_TAG);
    });
  };
  const onBeforeInput = (event: InputEvent) => {
    if (event.inputType !== "insertText" || event.data !== " " || !typingIn.has(editor)) return;
    let isFinished = false;
    editor.update(
      () => {
        isFinished = $finishBeforeCloser(editor);
        const selection = $getSelection();
        if (isFinished && $isRangeSelection(selection)) selection.insertText(" ");
      },
      { discrete: true },
    );
    if (!isFinished) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  const $finishBeforeNewLine = () => {
    $finishBeforeCloser(editor);
    return false;
  };
  return mergeRegister(
    editor.registerUpdateListener(({ tags, editorState, prevEditorState, dirtyElements, dirtyLeaves }) => {
      const before = prevEditorState.read($typedBeforeCaret);
      const isUnfinishedGone =
        before !== null &&
        endsWithUnfinishedLink(before.typed) &&
        !textOf(editorState, before.key)?.startsWith(before.typed);
      if (tags.has(HISTORIC_TAG)) {
        if (dirtyElements.size === 0 && dirtyLeaves.size === 0) return;
        const wasRedo = isRedoing;
        isRedoing = false;
        if (wasRedo && isUnfinishedGone) editor.dispatchCommand(UNDO_COMMAND, undefined);
        return;
      }
      if (tags.has(HISTORY_PUSH_TAG) && isUnfinishedGone) {
        editor.dispatchCommand(UNDO_COMMAND, undefined);
        return;
      }
      isRedoing = false;
      followTyping(editorState, prevEditorState);
    }),
    editor.registerCommand(REDO_COMMAND, markRedoing(true), COMMAND_PRIORITY_CRITICAL),
    editor.registerCommand(UNDO_COMMAND, markRedoing(false), COMMAND_PRIORITY_CRITICAL),
    editor.registerCommand(INSERT_PARAGRAPH_COMMAND, $finishBeforeNewLine, COMMAND_PRIORITY_CRITICAL),
    editor.registerCommand(INSERT_LINE_BREAK_COMMAND, $finishBeforeNewLine, COMMAND_PRIORITY_CRITICAL),
    editor.registerRootListener((root, previous) => {
      previous?.removeEventListener("beforeinput", onBeforeInput, true);
      root?.addEventListener("beforeinput", onBeforeInput, true);
    }),
  );
}
