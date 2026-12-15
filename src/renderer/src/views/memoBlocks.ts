import { markdownToEditorStateJSON } from "@astryxdesign/richtext";
import { $isListItemNode, $isListNode, type ListNode } from "@lexical/list";
import {
  $isDecoratorNode,
  $isElementNode,
  $isParagraphNode,
  $parseSerializedNode,
  type ElementNode,
  type LexicalEditor,
  type LexicalNode,
} from "lexical";

export function $blocksOf(editor: LexicalEditor, markdown: string): LexicalNode[] {
  const { root } = editor.parseEditorState(markdownToEditorStateJSON(markdown)).toJSON();
  return root.children.map((child) => $parseSerializedNode(child));
}

function $joinNeighborLists(list: ListNode): void {
  const previous = list.getPreviousSibling();
  if ($isListNode(previous) && previous.getListType() === list.getListType()) {
    list.splice(0, 0, previous.getChildren());
    previous.remove();
  }
  const next = list.getNextSibling();
  if ($isListNode(next) && next.getListType() === list.getListType()) {
    list.append(...next.getChildren());
    next.remove();
  }
}

function $replaceWithList(line: ElementNode, list: ListNode): void {
  const item = list.getFirstChildOrThrow();
  if (!$isListItemNode(item)) return;
  item.append(...line.getChildren());
  const parent = line.getParent();
  if ($isListNode(parent) && parent.getListType() === list.getListType()) {
    line.replace(item);
  } else {
    const indent = $isListItemNode(line) ? line.getIndent() : 0;
    line.replace(list);
    $joinNeighborLists(list);
    item.setIndent(indent);
  }
  item.selectStart();
}

export function $turnLineInto(editor: LexicalEditor, line: ElementNode, markdown: string): void {
  const [block] = $blocksOf(editor, markdown);
  if ($isListNode(block)) {
    $replaceWithList(line, block);
  } else if ($isElementNode(block)) {
    block.append(...line.getChildren());
    line.replace(block);
    block.selectStart();
  } else if ($isDecoratorNode(block)) {
    if ($isParagraphNode(line) && !line.getNextSibling()) line.insertBefore(block);
    else line.replace(block);
    block.selectNext();
  }
}
