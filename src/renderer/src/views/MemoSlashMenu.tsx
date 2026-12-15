import { Icon } from "@astryxdesign/core/Icon";
import { Item } from "@astryxdesign/core/Item";
import { usePopover } from "@astryxdesign/core/Popover";
import { VStack } from "@astryxdesign/core/VStack";
import { markdownToEditorStateJSON } from "@astryxdesign/richtext";
import { $isListItemNode, $isListNode, type ListNode } from "@lexical/list";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import {
  $getNodeByKey,
  $getSelection,
  $isDecoratorNode,
  $isElementNode,
  $isParagraphNode,
  $isRangeSelection,
  $isRootNode,
  $isTextNode,
  $parseSerializedNode,
  BLUR_COMMAND,
  COMMAND_PRIORITY_NORMAL,
  KEY_ARROW_DOWN_COMMAND,
  KEY_ARROW_UP_COMMAND,
  KEY_ENTER_COMMAND,
  KEY_ESCAPE_COMMAND,
  KEY_TAB_COMMAND,
  type LexicalEditor,
  type NodeKey,
  mergeRegister,
} from "lexical";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { type SlashBlock, slashBlocksFor } from "../app/slashBlocks";

type SlashLine = { key: NodeKey; query: string };
type OpenMenu = { line: SlashLine; blocks: SlashBlock[]; index: number };

function $slashLine(): SlashLine | null {
  const selection = $getSelection();
  if (!$isRangeSelection(selection) || !selection.isCollapsed()) return null;
  const text = selection.anchor.getNode();
  const line = $isTextNode(text) ? text.getParent() : null;
  const isTopParagraph = $isParagraphNode(line) && $isRootNode(line.getParent());
  if (!line || !(isTopParagraph || $isListItemNode(line))) return null;
  const typed = line.getTextContent();
  if (!typed.startsWith("/") || selection.anchor.offset !== typed.length) return null;
  return { key: line.getKey(), query: typed.slice(1) };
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

function $turnLineInto(editor: LexicalEditor, key: NodeKey, { markdown }: SlashBlock): void {
  const line = $getNodeByKey(key);
  if (!$isElementNode(line)) return;
  const indent = $isListItemNode(line) ? line.getIndent() : 0;
  const [serialized] = editor.parseEditorState(markdownToEditorStateJSON(markdown)).toJSON().root.children;
  const block = $parseSerializedNode(serialized);

  if ($isDecoratorNode(block) && $isParagraphNode(line) && !line.getNextSibling()) {
    line.clear();
    line.insertBefore(block);
    line.select();
    return;
  }
  line.replace(block);
  if ($isDecoratorNode(block)) block.selectNext();
  if (!$isElementNode(block)) return;
  if (!$isListNode(block)) {
    block.selectStart();
    return;
  }
  const item = block.getFirstChild();
  $joinNeighborLists(block);
  if ($isListItemNode(item)) {
    item.setIndent(indent);
    item.selectStart();
  }
}

export function MemoSlashMenu() {
  const [editor] = useLexicalComposerContext();
  const [menu, setMenu] = useState<OpenMenu | null>(null);
  const latest = useRef<OpenMenu | null>(null);
  const dismissedLine = useRef<NodeKey | null>(null);
  const anchor = useRef<Element | null>(null);
  const listId = useId();
  const optionId = (index: number) => `${listId}-${index}`;
  const popover = usePopover({
    anchorRef: anchor,
    role: "none",
    hasAutoFocus: false,
    hasLightDismiss: false,
    hasEscapeDismiss: false,
    hasCloseButton: false,
    padding: 1,
  });

  const show = useCallback((next: OpenMenu | null) => {
    latest.current = next;
    setMenu(next);
  }, []);
  const choose = (open: OpenMenu, block: SlashBlock) =>
    editor.update(() => $turnLineInto(editor, open.line.key, block), { onUpdate: () => editor.focus() });

  useEffect(() => {
    const move = (step: number) => (event: KeyboardEvent) => {
      const open = latest.current;
      if (!open) return false;
      event.preventDefault();
      show({ ...open, index: (open.index + step + open.blocks.length) % open.blocks.length });
      return true;
    };
    const pick = (event: KeyboardEvent | null) => {
      const open = latest.current;
      if (!open || event?.shiftKey) return false;
      event?.preventDefault();
      $turnLineInto(editor, open.line.key, open.blocks[open.index]);
      return true;
    };
    return mergeRegister(
      editor.registerUpdateListener(({ editorState }) => {
        const line = editorState.read($slashLine);
        if (!line) dismissedLine.current = null;
        const blocks = line && line.key !== dismissedLine.current ? slashBlocksFor(line.query) : [];
        if (!line || blocks.length === 0) {
          if (latest.current) show(null);
          return;
        }
        const shown = latest.current?.line;
        if (shown?.key !== line.key || shown.query !== line.query) show({ line, blocks, index: 0 });
      }),
      editor.registerCommand(KEY_ARROW_DOWN_COMMAND, move(1), COMMAND_PRIORITY_NORMAL),
      editor.registerCommand(KEY_ARROW_UP_COMMAND, move(-1), COMMAND_PRIORITY_NORMAL),
      editor.registerCommand(KEY_ENTER_COMMAND, pick, COMMAND_PRIORITY_NORMAL),
      editor.registerCommand(KEY_TAB_COMMAND, pick, COMMAND_PRIORITY_NORMAL),
      editor.registerCommand(
        KEY_ESCAPE_COMMAND,
        (event) => {
          if (!latest.current) return false;
          event.preventDefault();
          dismissedLine.current = latest.current.line.key;
          show(null);
          return true;
        },
        COMMAND_PRIORITY_NORMAL,
      ),
      editor.registerCommand(
        BLUR_COMMAND,
        () => {
          show(null);
          return false;
        },
        COMMAND_PRIORITY_NORMAL,
      ),
    );
  }, [editor, show]);

  const { show: showPopover, hide: hidePopover } = popover;
  const lineKey = menu?.line.key;
  useEffect(() => {
    anchor.current = lineKey ? editor.getElementByKey(lineKey) : null;
    if (anchor.current) showPopover({ skipAutoFocus: true });
    else hidePopover();
  }, [editor, lineKey, showPopover, hidePopover]);

  const activeOption = menu ? optionId(menu.index) : null;
  useEffect(() => {
    const root = editor.getRootElement();
    if (!root || !activeOption) return;
    root.setAttribute("aria-controls", listId);
    root.setAttribute("aria-activedescendant", activeOption);
    return () => {
      root.removeAttribute("aria-controls");
      root.removeAttribute("aria-activedescendant");
    };
  }, [editor, listId, activeOption]);

  return popover.render(
    menu && (
      <VStack role="listbox" id={listId} aria-label="서식" onMouseDown={(e) => e.preventDefault()}>
        {menu.blocks.map((block, index) => (
          <Item
            key={block.label}
            id={optionId(index)}
            role="option"
            density="compact"
            isSelected={index === menu.index}
            startContent={<Icon icon={block.icon} size="sm" color="secondary" />}
            label={block.label}
            onMouseEnter={() => show({ ...menu, index })}
            onClick={() => choose(menu, block)}
          />
        ))}
      </VStack>
    ),
    { placement: "below", alignment: "start" },
  );
}
