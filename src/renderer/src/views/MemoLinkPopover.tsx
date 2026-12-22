import { Card } from "@astryxdesign/core/Card";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { useLayer } from "@astryxdesign/core/Layer";
import { TextInput } from "@astryxdesign/core/TextInput";
import { validateUrl } from "@astryxdesign/richtext";
import { $isLinkNode } from "@lexical/link";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { $findMatchingParent } from "@lexical/utils";
import {
  $getNodeByKey,
  $getSelection,
  $isRangeSelection,
  BLUR_COMMAND,
  COMMAND_PRIORITY_NORMAL,
  type NodeKey,
  SKIP_DOM_SELECTION_TAG,
  mergeRegister,
} from "lexical";
import { ExternalLink, Unlink } from "lucide-react";
import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { withScheme } from "../app/memoLinks";

type ShownLink = { key: NodeKey; url: string };
type Draft = { address: string; error: string };
type Committed = { isDone: boolean; url: string | null };

function $linkAtCaret(): ShownLink | null {
  const selection = $getSelection();
  if (!$isRangeSelection(selection) || !selection.isCollapsed()) return null;
  const link = $findMatchingParent(selection.anchor.getNode(), $isLinkNode);
  return link ? { key: link.getKey(), url: link.getURL() } : null;
}

const isSameLink = (a: ShownLink | null, b: ShownLink | null) => a?.key === b?.key && a?.url === b?.url;

export function MemoLinkPopover() {
  const [editor] = useLexicalComposerContext();
  const [shown, setShown] = useState<ShownLink | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [draftFor, setDraftFor] = useState<NodeKey | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const layer = useLayer({ mode: "context" });

  const shownKey = shown?.key ?? null;
  if (draftFor !== shownKey) {
    setDraftFor(shownKey);
    setDraft(null);
  }

  useEffect(
    () =>
      mergeRegister(
        editor.registerUpdateListener(({ editorState }) => {
          if (!editor.getRootElement()?.contains(document.activeElement)) return;
          const next = editorState.read($linkAtCaret);
          setShown((now) => (isSameLink(now, next) ? now : next));
        }),
        editor.registerCommand(
          BLUR_COMMAND,
          (event) => {
            if (!(event.relatedTarget instanceof Node && panel.current?.contains(event.relatedTarget))) setShown(null);
            return false;
          },
          COMMAND_PRIORITY_NORMAL,
        ),
      ),
    [editor],
  );

  const { ref: anchorTo, show: showLayer, hide: hideLayer } = layer;
  useEffect(() => {
    const link = shownKey ? editor.getElementByKey(shownKey) : null;
    anchorTo(link);
    if (link) showLayer();
    else hideLayer();
  }, [editor, shownKey, anchorTo, showLayer, hideLayer]);

  const backToEditor = () => {
    setDraft(null);
    editor.focus();
  };

  const updateLink = (key: NodeKey, url: string | null) => {
    editor.update(
      () => {
        const link = $getNodeByKey(key);
        if (!$isLinkNode(link)) return;
        if (url !== null) {
          link.setURL(url);
          return;
        }
        for (const child of link.getChildren()) link.insertBefore(child);
        link.remove();
      },
      { discrete: true, tag: SKIP_DOM_SELECTION_TAG },
    );
    setShown((now) => (now?.key !== key ? now : url === null ? null : { key, url }));
  };

  const commitDraft = (): Committed => {
    if (!shown) return { isDone: false, url: null };
    if (!draft) return { isDone: true, url: shown.url };
    const address = draft.address.trim();
    if (address !== "" && !validateUrl(address)) {
      setDraft({ ...draft, error: "열 수 없는 주소입니다." });
      return { isDone: false, url: null };
    }
    const url = address === "" ? null : withScheme(address);
    updateLink(shown.key, url);
    setDraft(null);
    return { isDone: true, url };
  };

  const onAddressKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Enter") {
      event.preventDefault();
      if (commitDraft().isDone) backToEditor();
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      backToEditor();
    }
  };

  return layer.render(
    shown && (
      <Card ref={panel} padding={1} elevation="med">
        <HStack
          gap={1}
          vAlign="start"
          onBlur={(event) => {
            const next = event.relatedTarget;
            if (next instanceof Node && panel.current?.contains(next)) return;
            commitDraft();
            if (!(next instanceof Node && editor.getRootElement()?.contains(next))) setShown(null);
          }}
        >
          <TextInput
            label="링크 주소"
            isLabelHidden
            size="sm"
            value={draft?.address ?? shown.url}
            inputMode="url"
            hasSpellCheck={false}
            status={draft?.error ? { type: "error", message: draft.error } : undefined}
            onChange={(address) => setDraft({ address, error: "" })}
            onKeyDown={onAddressKeyDown}
          />
          <IconButton
            label="링크 열기"
            tooltip="링크 열기"
            icon={<Icon icon={ExternalLink} />}
            variant="ghost"
            size="sm"
            onClick={() => {
              const link = commitDraft().url === null ? null : editor.getElementByKey(shown.key);
              if (link instanceof HTMLAnchorElement) window.open(link.href, "_blank");
            }}
          />
          <IconButton
            label="링크 해제"
            tooltip="링크 해제"
            icon={<Icon icon={Unlink} />}
            variant="ghost"
            size="sm"
            onClick={() => {
              updateLink(shown.key, null);
              backToEditor();
            }}
          />
        </HStack>
      </Card>
    ),
    { placement: "below", alignment: "start", role: "group", "aria-label": "링크", offset: "var(--spacing-1)" },
  );
}
