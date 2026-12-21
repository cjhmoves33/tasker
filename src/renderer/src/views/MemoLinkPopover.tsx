import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { usePopover } from "@astryxdesign/core/Popover";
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
  mergeRegister,
} from "lexical";
import { ExternalLink, Unlink } from "lucide-react";
import { type KeyboardEvent, useEffect, useRef, useState } from "react";

type ShownLink = { key: NodeKey; url: string };
type Draft = { key: NodeKey; address: string; error: string };

const WITH_SCHEME = /^[a-z][a-z\d+.-]*:/iu;
const withScheme = (address: string) => (WITH_SCHEME.test(address) ? address : `https://${address}`);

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
  const anchor = useRef<Element | null>(null);
  const popover = usePopover({
    anchorRef: anchor,
    role: "dialog",
    dialogLabel: "링크",
    isModal: false,
    hasAutoFocus: false,
    hasLightDismiss: false,
    hasEscapeDismiss: false,
    hasCloseButton: false,
    padding: 1,
  });
  const panel = popover.contentRef;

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
    [editor, panel],
  );

  const { show: showPopover, hide: hidePopover } = popover;
  const shownKey = shown?.key;
  useEffect(() => {
    anchor.current = shownKey ? editor.getElementByKey(shownKey) : null;
    if (anchor.current) showPopover({ skipAutoFocus: true });
    else hidePopover();
  }, [editor, shownKey, showPopover, hidePopover]);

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
      { discrete: true },
    );
    setShown((now) => (now?.key !== key ? now : url === null ? null : { key, url }));
  };

  const apply = (): boolean => {
    if (!shown || draft?.key !== shown.key) return true;
    const address = draft.address.trim();
    if (address !== "" && !validateUrl(address)) {
      setDraft({ ...draft, error: "열 수 없는 주소입니다." });
      return false;
    }
    updateLink(shown.key, address === "" ? null : withScheme(address));
    setDraft(null);
    return true;
  };

  const onAddressKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Enter") {
      event.preventDefault();
      if (apply()) backToEditor();
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      backToEditor();
    }
  };

  const address = shown && draft?.key === shown.key ? draft.address : (shown?.url ?? "");
  return popover.render(
    shown && (
      <HStack
        gap={1}
        vAlign="start"
        onBlur={(event) => {
          const next = event.relatedTarget;
          if (next instanceof Node && event.currentTarget.contains(next)) return;
          apply();
          if (!(next instanceof Node && editor.getRootElement()?.contains(next))) setShown(null);
        }}
      >
        <TextInput
          label="링크 주소"
          isLabelHidden
          size="sm"
          value={address}
          inputMode="url"
          hasSpellCheck={false}
          status={draft?.error ? { type: "error", message: draft.error } : undefined}
          onChange={(value) => setDraft({ key: shown.key, address: value, error: "" })}
          onKeyDown={onAddressKeyDown}
        />
        <IconButton
          label="링크 열기"
          tooltip="링크 열기"
          icon={<Icon icon={ExternalLink} />}
          variant="ghost"
          size="sm"
          onClick={() => window.open(shown.url, "_blank")}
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
    ),
    { placement: "below", alignment: "start" },
  );
}
