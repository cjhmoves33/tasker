import { Button } from "@astryxdesign/core/Button";
import { DateInput } from "@astryxdesign/core/DateInput";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { Layout, LayoutContent, LayoutHeader } from "@astryxdesign/core/Layout";
import { Link } from "@astryxdesign/core/Link";
import { List } from "@astryxdesign/core/List";
import { StackItem } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { Tooltip } from "@astryxdesign/core/Tooltip";
import { VStack } from "@astryxdesign/core/VStack";
import { PanelRightOpen, Tag as TagIcon } from "lucide-react";
import { type RefObject, useMemo, useState } from "react";
import {
  type AreaRow,
  type Command,
  type Data,
  type DetailRef,
  type ISODate,
  type ProjectRow,
  type QuickAddSpec,
  type Row,
  type Scope,
  type Tag,
  TRASH_KEEP_DAYS,
  detail,
  parseQuickAdd,
  quickAddCommand,
  scopeView,
} from "../../../shared/domain";
import {
  areaName,
  asDate,
  groupTitle,
  hasDate,
  progressText,
  quickAddPreviewText,
  remainingText,
  scopeTitle,
} from "../app/format";
import { KOREAN_HOLIDAYS } from "../app/holidays";
import { createQuickAddEnter } from "../app/quickAddEnter";
import { useAfterPress } from "../app/useAfterPress";
import { useDraft } from "../app/useDraft";
import type { Dispatch } from "../app/useTasker";
import { TagChips } from "./TagChips";
import { type AskConfirm, errorStatus, useCompletion, useConfirm, useRejectionToast } from "./common";
import { AreaRowItem, ProjectRowItem, TRASHED_TOGETHER, TaskRowItem, TrashRowItem } from "./rows";
import { TagMenu, TagNameField } from "./tagEditing";

type Props = {
  data: Data;
  today: ISODate;
  scope: Scope;
  selected: DetailRef | null;
  onSelect: (ref: DetailRef) => void;
  onScope: (scope: Scope) => void;
  dispatch: Dispatch;
  quickAddRef: RefObject<HTMLInputElement | null>;
  listRef: RefObject<HTMLDivElement | null>;
  isCompactRows: boolean;
};

export const focusFirstRow = (list: HTMLElement | null) => list?.querySelector<HTMLElement>("li button")?.focus();

export function ChecklistView({
  data,
  today,
  scope,
  selected,
  onSelect,
  onScope,
  dispatch,
  quickAddRef,
  listRef,
  isCompactRows,
}: Props) {
  const view = useMemo(() => scopeView(data, scope, today, KOREAN_HOLIDAYS), [data, scope, today]);
  const isSel = (ref: DetailRef) => selected?.kind === ref.kind && selected.id === ref.id;
  const dateGrouped = scope.kind === "next7";
  const completion = useCompletion(dispatch);
  const confirm = useConfirm();
  const rejectionToast = useRejectionToast();
  const scopeKey = JSON.stringify(scope);

  return (
    <Layout
      height="fill"
      header={
        <LayoutHeader hasDivider padding={4}>
          <ScopeHeader
            key={scopeKey}
            data={data}
            today={today}
            scope={scope}
            dispatch={dispatch}
            askConfirm={confirm.ask}
            isEmpty={view.groups.length === 0}
            isCompact={isCompactRows}
            isSelected={isSel}
            onOpen={onSelect}
          />
        </LayoutHeader>
      }
      content={
        <LayoutContent padding={4} ref={listRef}>
          <VStack gap={5}>
            {view.quickAdd && (
              <QuickAdd
                key={scopeKey}
                scope={scope}
                spec={view.quickAdd}
                today={today}
                tags={data.tags}
                dispatch={dispatch}
                inputRef={quickAddRef}
              />
            )}
            {view.groups.length === 0 && <EmptyState {...emptyText(scope, view.quickAdd !== null)} isCompact />}
            {view.groups.map((g) => (
              <VStack key={`${g.kind}-${g.date ?? ""}`} gap={1}>
                <Text type="label" color={g.kind === "slipped" || g.kind === "overdue" ? "accent" : "secondary"}>
                  {groupTitle(g, today)} · {g.rows.length}
                </Text>
                <List density="balanced" edge="outset">
                  {g.rows.map((row) =>
                    scope.kind === "trash" ? (
                      <TrashRowItem
                        key={row.id}
                        row={row}
                        today={today}
                        onRestore={() => dispatch(trashActions(row).restore, rejectionToast)}
                        onPurge={() => {
                          const actions = trashActions(row);
                          confirm.ask({
                            title: `'${row.title}' ${actions.purgeTitle}`,
                            description: actions.purgeDescription,
                            actionLabel: "영구 삭제",
                            onConfirm: (showRejection) => dispatch(actions.purge, showRejection),
                          });
                        }}
                      />
                    ) : row.kind === "task" ? (
                      <TaskRowItem
                        key={row.id}
                        row={row}
                        today={today}
                        showDate={g.kind === "slipped" || (!dateGrouped && g.kind !== "ongoing")}
                        showProject={scope.kind !== "project"}
                        showSlipped={g.kind !== "slipped"}
                        isCompact={isCompactRows}
                        isSelected={isSel({ kind: "task", id: row.id })}
                        onSelect={() => onSelect({ kind: "task", id: row.id })}
                        onToggle={() => dispatch({ type: "task.toggle", id: row.id }, rejectionToast)}
                      />
                    ) : row.kind === "area" ? (
                      <AreaRowItem
                        key={row.id}
                        row={row}
                        isCompact={isCompactRows}
                        isSelected={isSel({ kind: "area", id: row.id })}
                        onSelect={() => onScope({ kind: "area", areaId: row.id })}
                        onToggle={() => completion.toggle(row)}
                      />
                    ) : (
                      <ProjectRowItem
                        key={row.id}
                        row={row}
                        isCompact={isCompactRows}
                        isSelected={isSel({ kind: "project", id: row.id })}
                        onSelect={() => onScope({ kind: "project", projectId: row.id })}
                        onToggle={() => completion.toggle(row)}
                      />
                    ),
                  )}
                </List>
              </VStack>
            ))}
          </VStack>
          {completion.dialog}
          {confirm.dialog}
        </LayoutContent>
      }
    />
  );
}

function emptyText(scope: Scope, canAdd: boolean): { title: string; description: string } {
  const addProject = "업무 이름을 넣어 추가하세요. 마감은 나중에 정해도 됩니다.";
  switch (scope.kind) {
    case "today":
      return { title: "오늘 할 일이 없습니다", description: "추가하는 할 일은 오늘 하루짜리로 들어갑니다." };
    case "next7":
      return {
        title: "다음 7일에 할 일이 없습니다",
        description: "추가하는 할 일은 오늘 하루짜리로 들어갑니다. 기간은 상세 패널에서 바꾸세요.",
      };
    case "deadlines":
      return { title: "마감이 있는 업무가 없습니다", description: "마감을 정한 업무가 가까운 순서로 모입니다." };
    case "inbox":
      return { title: "기본함이 비어 있습니다", description: "업무에 넣지 않을 할 일을 추가하세요." };
    case "area":
      return canAdd
        ? { title: "이 리스트에 진행 중인 업무가 없습니다", description: addProject }
        : {
            title: "이 리스트에 업무가 없습니다",
            description: "완료한 리스트입니다. 업무를 넣으려면 리스트를 먼저 되돌리세요.",
          };
    case "unclassified":
      return { title: "미분류 업무가 없습니다", description: "리스트에 넣지 않을 업무를 추가하세요." };
    case "project":
      return canAdd
        ? { title: "이 업무에 할 일이 없습니다", description: "이 업무의 할 일을 추가하세요." }
        : {
            title: "이 업무에 할 일이 없습니다",
            description: "완료한 업무입니다. 할 일을 넣으려면 업무를 먼저 되돌리세요.",
          };
    case "tag":
      return {
        title: "이 태그를 붙인 진행 중인 할 일이 없습니다",
        description: "추가하는 할 일에는 이 태그가 붙습니다.",
      };
    case "completed":
      return { title: "완료한 일이 없습니다", description: "체크한 리스트, 업무, 할 일이 여기 모입니다." };
    case "trash":
      return { title: "휴지통이 비어 있습니다", description: "삭제한 리스트, 업무, 할 일이 여기 모입니다." };
  }
}

const UNDO_WHILE_OPEN_TEXT = "앱을 끄기 전까지는 ⌘Z로 실행 취소할 수 있습니다.";
const TRASH_KEEP_TEXT = `휴지통에 들어간 지 ${TRASH_KEEP_DAYS}일이 지나면 저절로 영구 삭제됩니다.`;

const KIND_NAME: Record<Row["kind"], string> = { area: "리스트를", project: "업무를", task: "할 일을" };

function trashActions(row: Row): { restore: Command; purge: Command; purgeTitle: string; purgeDescription: string } {
  const { kind, id } = row;
  const together = TRASHED_TOGETHER[kind];
  return {
    restore: { type: `${kind}.restore`, id },
    purge: { type: `${kind}.purge`, id },
    purgeTitle: `${KIND_NAME[kind]} 영구 삭제할까요?`,
    purgeDescription: [together && `함께 지운 ${together}도 영구 삭제합니다.`, UNDO_WHILE_OPEN_TEXT]
      .filter(Boolean)
      .join(" "),
  };
}

const homeRefOf = (scope: Extract<Scope, { kind: "area" | "project" }>): DetailRef =>
  scope.kind === "area" ? { kind: "area", id: scope.areaId } : { kind: "project", id: scope.projectId };

type TagHeaderProps = { tag: Tag; title: string; dispatch: Dispatch; askConfirm: AskConfirm };

function TagHeader({ tag, title, dispatch, askConfirm }: TagHeaderProps) {
  const [isRenaming, setIsRenaming] = useState(false);
  if (isRenaming) return <TagNameField tag={tag} dispatch={dispatch} onClose={() => setIsRenaming(false)} />;
  return (
    <HStack justify="between" align="center" gap={2} minHeight="var(--size-element-sm)">
      <StackItem size="fill">
        <Heading level={3} maxLines={1}>
          {title}
        </Heading>
      </StackItem>
      <TagMenu
        label="이름 바꾸기와 삭제"
        tag={tag}
        onRename={() => setIsRenaming(true)}
        dispatch={dispatch}
        askConfirm={askConfirm}
      />
    </HStack>
  );
}

const CONTAINER_KIND: Record<"area" | "project", string> = { area: "리스트", project: "업무" };

type ContainerHeaderProps = {
  row: AreaRow | ProjectRow;
  isCompact: boolean;
  isDetailOpen: boolean;
  onOpenDetail: () => void;
  dispatch: Dispatch;
};

function ContainerHeader({ row, isCompact, isDetailOpen, onOpenDetail, dispatch }: ContainerHeaderProps) {
  const [isRenaming, setIsRenaming] = useState(false);
  const kind = CONTAINER_KIND[row.kind];
  const progress = progressText(row.progress);
  const remaining = row.done ? null : row.remaining;
  const withoutRemaining = row.done ? "완료됨" : "마감 없음";
  const place = row.kind === "project" ? areaName(row.area) : kind;
  const state = `${remaining ? remainingText(remaining, { withReason: true }) : withoutRemaining} · 진행률 ${progress}`;
  const short = `${remaining?.label ?? withoutRemaining} · ${progress}`;
  return (
    <HStack align="center" gap={2} minHeight="var(--size-element-sm)">
      <StackItem size="fill">
        <HStack align="center" gap={3}>
          {isRenaming ? (
            <ContainerNameField
              label={`${kind} 이름`}
              row={row}
              dispatch={dispatch}
              onClose={() => setIsRenaming(false)}
            />
          ) : (
            <ContainerName row={row} onRename={() => setIsRenaming(true)} />
          )}
          <HStack gap={1} maxWidth="60%">
            {isCompact ? (
              <Tooltip content={`${place} · ${state}`}>
                <Text size="sm" color="secondary" maxLines={1}>
                  {short}
                </Text>
              </Tooltip>
            ) : (
              <>
                <Text size="sm" color="secondary" maxLines={1}>
                  {place}
                </Text>
                <Text size="sm" color="secondary" textWrap="nowrap">
                  {` · ${state}`}
                </Text>
              </>
            )}
          </HStack>
        </HStack>
      </StackItem>
      {!isDetailOpen && (
        <IconButton
          label={`${kind} 상세 패널 열기`}
          tooltip={`${kind} 상세 패널 열기`}
          icon={<Icon icon={PanelRightOpen} size="sm" color="secondary" />}
          variant="ghost"
          size="sm"
          onClick={onOpenDetail}
        />
      )}
    </HStack>
  );
}

function ContainerName({ row, onRename }: { row: AreaRow | ProjectRow; onRename: () => void }) {
  const shownTitle = useAfterPress(row.title);
  return (
    <Heading level={3} maxLines={1}>
      {row.done ? (
        shownTitle
      ) : (
        <Link type="inherit" color="inherit" weight="semibold" maxLines={1} onClick={onRename}>
          {shownTitle}
        </Link>
      )}
    </Heading>
  );
}

type ContainerNameFieldProps = {
  label: string;
  row: AreaRow | ProjectRow;
  dispatch: Dispatch;
  onClose: () => void;
};

function ContainerNameField({ label, row, dispatch, onClose }: ContainerNameFieldProps) {
  const [nameAtStart] = useState(row.title);
  const name = useDraft(nameAtStart, (v) => ({ type: `${row.kind}.update`, id: row.id, patch: { name: v } }), dispatch);
  return (
    <TextInput
      label={label}
      isLabelHidden
      size="sm"
      width="100%"
      value={name.draft}
      onChange={name.setDraft}
      onBlur={() => {
        name.save();
        onClose();
      }}
      onKeyDown={(e) => {
        if ((e.key !== "Enter" && e.key !== "Escape") || e.nativeEvent.isComposing) return;
        e.preventDefault();
        if (e.key === "Escape") name.setDraft(nameAtStart);
        e.currentTarget.blur();
      }}
      hasAutoFocus
    />
  );
}

type ScopeHeaderProps = {
  data: Data;
  today: ISODate;
  scope: Scope;
  dispatch: Dispatch;
  askConfirm: AskConfirm;
  isEmpty: boolean;
  isCompact: boolean;
  isSelected: (ref: DetailRef) => boolean;
  onOpen: (ref: DetailRef) => void;
};

function ScopeHeader({
  data,
  today,
  scope,
  dispatch,
  askConfirm,
  isEmpty,
  isCompact,
  isSelected,
  onOpen,
}: ScopeHeaderProps) {
  const title = scopeTitle(scope, data);

  if (scope.kind === "trash") {
    return (
      <HStack justify="between" align="center" gap={3}>
        <VStack gap={1}>
          <Heading level={3}>{title}</Heading>
          <Text size="sm" color="secondary">
            {TRASH_KEEP_TEXT}
          </Text>
        </VStack>
        <Button
          label="휴지통 비우기"
          variant="destructive"
          size="sm"
          isDisabled={isEmpty}
          onClick={() =>
            askConfirm({
              title: "휴지통을 비울까요?",
              description: `휴지통의 모든 리스트, 업무, 할 일을 영구 삭제합니다. ${UNDO_WHILE_OPEN_TEXT}`,
              actionLabel: "비우기",
              onConfirm: (showRejection) => dispatch({ type: "trash.empty" }, showRejection),
            })
          }
        />
      </HStack>
    );
  }

  if (scope.kind === "project" || scope.kind === "area") {
    const ref = homeRefOf(scope);
    const d = detail(data, ref, today, KOREAN_HOLIDAYS);
    if (d === null || d.kind === "task") return <Heading level={3}>{title}</Heading>;
    return (
      <ContainerHeader
        row={d.row}
        isCompact={isCompact}
        isDetailOpen={isSelected(ref)}
        onOpenDetail={() => onOpen(ref)}
        dispatch={dispatch}
      />
    );
  }

  if (scope.kind === "tag") {
    const tag = data.tags.find((t) => t.id === scope.tagId);
    if (tag) return <TagHeader tag={tag} title={title} dispatch={dispatch} askConfirm={askConfirm} />;
  }

  return (
    <HStack align="center" minHeight="var(--size-element-sm)">
      <Heading level={3}>{title}</Heading>
    </HStack>
  );
}

type QuickAddProps = {
  scope: Scope;
  spec: QuickAddSpec;
  today: ISODate;
  tags: Tag[];
  dispatch: Dispatch;
  inputRef: RefObject<HTMLInputElement | null>;
};

function QuickAdd({ scope, spec, today, tags, dispatch, inputRef }: QuickAddProps) {
  const [title, setTitle] = useState("");
  const [due, setDue] = useState<string | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [isIgnored, setIsIgnored] = useState(false);
  const [keepsPreviewLine, setKeepsPreviewLine] = useState(false);
  const [enterOnce] = useState(() => createQuickAddEnter());
  const shownError = useAfterPress(error);
  const shownDue = useAfterPress(due);
  const what = spec.creates === "task" ? "할 일" : "업무";

  const preview = useMemo(() => {
    const parsed = isIgnored ? null : parseQuickAdd(title, scope, today, tags);
    return parsed && parsed.matched.length > 0 ? parsed : null;
  }, [title, isIgnored, scope, today, tags]);
  if (preview && !keepsPreviewLine) setKeepsPreviewLine(true);

  const clear = () => {
    setTitle("");
    setDue(undefined);
    setIsIgnored(false);
    setKeepsPreviewLine(false);
  };

  const change = (value: string) => {
    enterOnce({ type: "input" });
    if (value === "") {
      setIsIgnored(false);
      setKeepsPreviewLine(false);
    }
    setTitle(value);
    setError(null);
  };

  const pickDue = (value: string | undefined) => {
    setDue(value);
    setError(null);
  };

  const ignore = () => {
    setIsIgnored(true);
    setKeepsPreviewLine(false);
    setError(null);
    inputRef.current?.focus();
  };

  const submit = (text: string | null) => {
    if (!text?.trim()) return;
    const parsed = isIgnored ? null : parseQuickAdd(text, scope, today, tags);
    dispatch(quickAddCommand(scope, text, parsed, due), (message) => {
      setError(message);
      if (!message) clear();
    });
  };

  return (
    <VStack gap={1}>
      <HStack gap={2} align="start" wrap="wrap">
        <StackItem size="fill">
          <TextInput
            ref={inputRef}
            label={`${what} 추가`}
            isLabelHidden
            width="100%"
            placeholder={`${what} 추가 (⌘N)${spec.creates === "project" ? " · '금요일까지'처럼 기간도 쓰세요" : ""}`}
            value={title}
            onChange={change}
            // TextInput의 onEnter는 조합 중 Enter를 넘겨 버리므로 쓰지 않는다. keydown과 조합 이벤트를 모두 판정에 넣는다
            onCompositionStart={() => enterOnce({ type: "compositionstart" })}
            onCompositionEnd={(e) => {
              if (e.currentTarget instanceof HTMLInputElement)
                submit(enterOnce({ type: "compositionend", value: e.currentTarget.value }));
            }}
            onKeyDown={(e) =>
              submit(
                enterOnce({
                  type: "keydown",
                  key: e.key,
                  code: e.code,
                  isComposing: e.nativeEvent.isComposing,
                  value: e.currentTarget.value,
                }),
              )
            }
            onBlur={() => enterOnce({ type: "blur" })}
            status={errorStatus(shownError)}
          />
        </StackItem>
        <HStack gap={2} align="start">
          {spec.creates === "project" && (
            <DateInput label="마감" isLabelHidden placeholder="마감" value={asDate(due)} onChange={pickDue} />
          )}
          <Button label="추가" variant="secondary" onClick={() => submit(title)} />
        </HStack>
      </HStack>
      {(preview || keepsPreviewLine) && (
        <HStack gap={1} align="center" minHeight="var(--size-element-sm)">
          {preview && (
            <>
              <Icon icon={hasDate(preview) ? "calendar" : TagIcon} size="sm" color="secondary" />
              <Text size="sm" color="secondary" maxLines={1}>
                {quickAddPreviewText({ ...preview, due: preview.due ?? shownDue ?? null })}
              </Text>
              {preview.creates === "task" && preview.tags.length > 0 && (
                <HStack maxWidth="40%">
                  <TagChips tags={preview.tags} />
                </HStack>
              )}
              <IconButton
                label="적은 그대로 추가"
                tooltip="적은 그대로 추가"
                icon={<Icon icon="close" size="sm" />}
                variant="ghost"
                size="sm"
                onClick={ignore}
              />
            </>
          )}
        </HStack>
      )}
    </VStack>
  );
}
