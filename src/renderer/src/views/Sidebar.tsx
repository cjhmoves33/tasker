import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { List, ListItem } from "@astryxdesign/core/List";
import { MoreMenu } from "@astryxdesign/core/MoreMenu";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { useToast } from "@astryxdesign/core/Toast";
import { VStack } from "@astryxdesign/core/VStack";
import { CalendarRange, CheckCircle2, Flame, Folder, Inbox, Plus, Sun, Tag, Trash2 } from "lucide-react";
import { type ReactNode, type RefObject, useEffect, useMemo, useRef, useState } from "react";
import {
  type Data,
  type ISODate,
  type ProjectNav,
  type Scope,
  type Sidebar as SidebarNav,
  sidebar,
} from "../../../shared/domain";
import { scopeTitle } from "../app/format";
import { KOREAN_HOLIDAYS } from "../app/holidays";
import type { Dispatch } from "../app/useTasker";
import { type AskConfirm, RemainingLabel, errorStatus } from "./common";

export type NewListDraft = { isOpen: boolean; name: string };

type Props = {
  data: Data;
  today: ISODate;
  scope: Scope;
  onScope: (scope: Scope) => void;
  dispatch: Dispatch;
  askConfirm: AskConfirm;
  newList: NewListDraft;
  onNewList: (draft: NewListDraft) => void;
};

const same = (a: Scope, b: Scope) => JSON.stringify(a) === JSON.stringify(b);

function Count({ n }: { n: number }) {
  return n > 0 ? (
    <Text size="sm" color="secondary" hasTabularNumbers>
      {n}
    </Text>
  ) : null;
}

export function Sidebar({ data, today, scope, onScope, dispatch, askConfirm, newList, onNewList }: Props) {
  const nav = useMemo(() => sidebar(data, today, KOREAN_HOLIDAYS), [data, today]);
  const [isJustOpened, setJustOpened] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const item = (target: Scope, icon: React.ComponentType, count?: number) => (
    <ListItem
      key={JSON.stringify(target)}
      label={scopeTitle(target, data)}
      startContent={<Icon icon={icon} size="sm" color="secondary" />}
      endContent={count !== undefined ? <Count n={count} /> : undefined}
      isSelected={same(scope, target)}
      onClick={() => onScope(target)}
    />
  );

  const projectItems = (projects: ProjectNav[]) =>
    projects.map((p) => (
      <ListItem
        key={p.id}
        label={<Text maxLines={1}>{p.name}</Text>}
        startContent={<Icon icon={Folder} size="xsm" color="tertiary" />}
        endContent={p.remaining && <RemainingLabel remaining={p.remaining} isShort />}
        isSelected={same(scope, { kind: "project", projectId: p.id })}
        onClick={() => onScope({ kind: "project", projectId: p.id })}
      />
    ));

  const submitArea = () =>
    dispatch({ type: "area.create", name: newList.name }, (message) => {
      if (message) return setError(message);
      setError(null);
      onNewList({ isOpen: false, name: "" });
    });

  return (
    <VStack gap={4}>
      <List density="compact">
        {item({ kind: "today" }, Sun, nav.counts.today)}
        {item({ kind: "next7" }, CalendarRange, nav.counts.next7)}
        {item({ kind: "deadlines" }, Flame, nav.counts.deadlines)}
        {item({ kind: "inbox" }, Inbox, nav.counts.inbox)}
      </List>

      <VStack gap={1}>
        <HStack justify="between" align="center" paddingInline={2}>
          <Text type="label" color="secondary">
            리스트
          </Text>
          <IconButton
            label="리스트 추가"
            icon={<Icon icon={Plus} size="sm" />}
            variant="ghost"
            size="sm"
            onClick={() => {
              setJustOpened(true);
              onNewList({ ...newList, isOpen: !newList.isOpen });
            }}
          />
        </HStack>
        {newList.isOpen && (
          <VStack gap={1} paddingInline={2}>
            <TextInput
              label="새 리스트 이름"
              isLabelHidden
              size="sm"
              placeholder="새 리스트 이름 (예: 샵바이)"
              value={newList.name}
              onChange={(name) => onNewList({ ...newList, name })}
              onEnter={submitArea}
              status={errorStatus(error)}
              hasAutoFocus={isJustOpened}
            />
          </VStack>
        )}
        <List density="compact">
          {nav.areas.map((a) => [
            <ListItem
              key={a.id}
              label={
                <Text weight="semibold" maxLines={1}>
                  {a.name}
                </Text>
              }
              endContent={
                a.remaining ? <RemainingLabel remaining={a.remaining} isShort /> : <Count n={a.projects.length} />
              }
              isSelected={same(scope, { kind: "area", areaId: a.id })}
              onClick={() => onScope({ kind: "area", areaId: a.id })}
            />,
            ...projectItems(a.projects),
          ])}
          <ListItem
            key="unclassified"
            label={<Text weight="semibold">{scopeTitle({ kind: "unclassified" }, data)}</Text>}
            endContent={<Count n={nav.unclassified.length} />}
            isSelected={same(scope, { kind: "unclassified" })}
            onClick={() => onScope({ kind: "unclassified" })}
          />
          {projectItems(nav.unclassified)}
        </List>
      </VStack>

      <TagSection tags={nav.tags} scope={scope} onScope={onScope} dispatch={dispatch} askConfirm={askConfirm} />

      <List density="compact">
        {item({ kind: "completed" }, CheckCircle2)}
        {item({ kind: "trash" }, Trash2)}
      </List>
    </VStack>
  );
}

type TagNav = SidebarNav["tags"][number];

function TagSection({
  tags,
  scope,
  onScope,
  dispatch,
  askConfirm,
}: {
  tags: TagNav[];
  scope: Scope;
  onScope: (scope: Scope) => void;
  dispatch: Dispatch;
  askConfirm: AskConfirm;
}) {
  const [renaming, setRenaming] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const showToast = useToast();
  const ignoresBlurAfterClose = useRef(false);
  if (tags.length === 0) return null;

  const startRename = (tag: TagNav) => {
    ignoresBlurAfterClose.current = false;
    setRenaming(tag.id);
    setName(tag.name);
    setError(null);
  };
  const close = () => {
    ignoresBlurAfterClose.current = true;
    setRenaming(null);
    setError(null);
  };
  const submitRename = (tag: TagNav, by: "enter" | "blur") => {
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
    <VStack gap={1}>
      <HStack paddingInline={2}>
        <Text type="label" color="secondary">
          태그
        </Text>
      </HStack>
      <List density="compact">
        {tags.map((tag) =>
          renaming === tag.id ? (
            <VStack key={tag.id} gap={1} paddingInline={2}>
              <TextInput
                label="태그 이름"
                isLabelHidden
                size="sm"
                value={name}
                onChange={setName}
                onEnter={() => submitRename(tag, "enter")}
                onBlur={() => submitRename(tag, "blur")}
                onKeyDown={(e) => {
                  if (e.key !== "Escape" || e.nativeEvent.isComposing) return;
                  e.preventDefault();
                  close();
                }}
                status={errorStatus(error)}
                hasAutoFocus
              />
            </VStack>
          ) : (
            <TagRow
              key={tag.id}
              tag={tag}
              isSelected={same(scope, { kind: "tag", tagId: tag.id })}
              onSelect={() => onScope({ kind: "tag", tagId: tag.id })}
              onRename={() => startRename(tag)}
              onDelete={() =>
                askConfirm({
                  title: `'${tag.name}' 태그를 삭제할까요?`,
                  description:
                    "태그만 삭제되고, 이 태그가 붙어 있던 할 일은 그대로 남습니다. ⌘Z로 실행 취소할 수 있습니다.",
                  onConfirm: (showRejection) => dispatch({ type: "tag.delete", id: tag.id }, showRejection),
                })
              }
            />
          ),
        )}
      </List>
    </VStack>
  );
}

type TagRowProps = {
  tag: TagNav;
  isSelected: boolean;
  onSelect: () => void;
  onRename: () => void;
  onDelete: () => void;
};

function RowActionSlot({ children }: { children: ReactNode }) {
  return (
    <HStack height="var(--spacing-5)" align="center">
      {children}
    </HStack>
  );
}

function TagRow({ tag, isSelected, onSelect, onRename, onDelete }: TagRowProps) {
  const rowRef = useRef<HTMLLIElement>(null);
  const isActive = useHoverOrKeyboardFocusWithin(rowRef);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  return (
    <ListItem
      ref={rowRef}
      label={<Text maxLines={1}>{tag.name}</Text>}
      startContent={<Icon icon={Tag} size="sm" color="secondary" />}
      endContent={
        isActive || isMenuOpen ? (
          <RowActionSlot>
            <MoreMenu
              label={`'${tag.name}' 태그 메뉴`}
              size="sm"
              alignment="end"
              onOpenChange={setIsMenuOpen}
              items={[
                { label: "이름 바꾸기", onClick: onRename },
                { label: "삭제", variant: "destructive", onClick: onDelete },
              ]}
            />
          </RowActionSlot>
        ) : (
          <Count n={tag.count} />
        )
      }
      isSelected={isSelected}
      onClick={onSelect}
    />
  );
}

/**
 * Astryx useContainerReveal은 투명도로 서서히 바뀌고, 뒤집은 감추기(isRevealInverted)는 포커스에 듣지 않아 쓰지 않는다.
 * React의 onMouseEnter·onMouseLeave는 React 트리 기준이라, 줄 밖(List 바깥)에 그려지는 메뉴로 마우스가 옮겨 갔다가
 * 메뉴가 닫히면 줄을 떠난 것을 놓칠 수 있다
 */
function useHoverOrKeyboardFocusWithin(ref: RefObject<HTMLElement | null>): boolean {
  const [isHovered, setIsHovered] = useState(false);
  const [hasFocus, setHasFocus] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    setIsHovered(el.matches(":hover"));
    setHasFocus(isKeyboardFocused(el, document.activeElement));
    const listeners = new AbortController();
    const { signal } = listeners;
    el.addEventListener("mouseenter", () => setIsHovered(true), { signal });
    el.addEventListener("mouseleave", () => setIsHovered(false), { signal });
    el.addEventListener("focusin", (e) => setHasFocus(isKeyboardFocused(el, e.target)), { signal });
    el.addEventListener(
      "focusout",
      (e) => {
        if (!(e.relatedTarget instanceof Node && el.contains(e.relatedTarget))) setHasFocus(false);
      },
      { signal },
    );
    return () => listeners.abort();
  }, [ref]);
  return isHovered || hasFocus;
}

const isKeyboardFocused = (row: HTMLElement, target: EventTarget | null) =>
  target instanceof Element && row.contains(target) && target.matches(":focus-visible");
