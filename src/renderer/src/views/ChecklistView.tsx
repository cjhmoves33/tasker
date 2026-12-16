import { Button } from "@astryxdesign/core/Button";
import { DateInput } from "@astryxdesign/core/DateInput";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { Layout, LayoutContent, LayoutHeader } from "@astryxdesign/core/Layout";
import { List } from "@astryxdesign/core/List";
import { StackItem } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { VStack } from "@astryxdesign/core/VStack";
import { type RefObject, useMemo, useState } from "react";
import {
  type Command,
  type Data,
  type DetailRef,
  type ISODate,
  type QuickAddSpec,
  type Row,
  type Scope,
  TRASH_KEEP_DAYS,
  detail,
  parseQuickAdd,
  quickAddCommand,
  scopeView,
} from "../../../shared/domain";
import {
  UNCLASSIFIED_LABEL,
  areaName,
  asDate,
  groupTitle,
  progressText,
  quickAddPreviewText,
  remainingText,
  scopeTitle,
} from "../app/format";
import { KOREAN_HOLIDAYS } from "../app/holidays";
import { createQuickAddEnter } from "../app/quickAddEnter";
import type { Dispatch } from "../app/useTasker";
import { errorStatus, useConfirm, useProjectCompletion, useRejectionToast } from "./common";
import { ProjectRowItem, TaskRowItem, TrashRowItem } from "./rows";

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
  const completion = useProjectCompletion(dispatch);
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
            isEmpty={view.groups.length === 0}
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
                        showDate={g.kind === "slipped" || (!dateGrouped && g.kind !== "scheduled")}
                        showProject={scope.kind !== "project"}
                        showSlipped={g.kind !== "slipped"}
                        isCompact={isCompactRows}
                        isSelected={isSel({ kind: "task", id: row.id })}
                        onSelect={() => onSelect({ kind: "task", id: row.id })}
                        onToggle={() => dispatch({ type: "task.toggle", id: row.id }, rejectionToast)}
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
  const addProject = "업무 이름과 마감을 넣어 추가하세요.";
  switch (scope.kind) {
    case "today":
      return { title: "오늘 예정된 할 일이 없습니다", description: "추가하는 할 일은 오늘 예정으로 들어갑니다." };
    case "next7":
      return {
        title: "다음 7일에 예정된 할 일이 없습니다",
        description: "추가하는 할 일은 오늘 예정으로 들어갑니다. 예정일은 상세 패널에서 바꾸세요.",
      };
    case "deadlines":
      return { title: "진행 중인 업무가 없습니다", description: addProject };
    case "inbox":
      return { title: "기본함이 비어 있습니다", description: "업무에 넣지 않을 할 일을 추가하세요." };
    case "area":
      return { title: "이 리스트에 진행 중인 업무가 없습니다", description: addProject };
    case "unclassified":
      return { title: "미분류 업무가 없습니다", description: "리스트에 넣지 않을 업무를 마감과 함께 추가하세요." };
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
      return { title: "완료한 일이 없습니다", description: "체크한 업무와 할 일이 여기 모입니다." };
    case "trash":
      return { title: "휴지통이 비어 있습니다", description: "삭제한 업무와 할 일이 여기 모입니다." };
  }
}

const UNDO_WHILE_OPEN_TEXT = "앱을 끄기 전까지는 ⌘Z로 실행 취소할 수 있습니다.";
const TRASH_KEEP_TEXT = `휴지통에 들어간 지 ${TRASH_KEEP_DAYS}일이 지나면 저절로 영구 삭제됩니다.`;

function trashActions(row: Row): { restore: Command; purge: Command; purgeTitle: string; purgeDescription: string } {
  return row.kind === "project"
    ? {
        restore: { type: "project.restore", id: row.id },
        purge: { type: "project.purge", id: row.id },
        purgeTitle: "업무를 영구 삭제할까요?",
        purgeDescription: `함께 지운 할 일도 영구 삭제합니다. ${UNDO_WHILE_OPEN_TEXT}`,
      }
    : {
        restore: { type: "task.restore", id: row.id },
        purge: { type: "task.purge", id: row.id },
        purgeTitle: "할 일을 영구 삭제할까요?",
        purgeDescription: UNDO_WHILE_OPEN_TEXT,
      };
}

type ScopeHeaderProps = {
  data: Data;
  today: ISODate;
  scope: Scope;
  dispatch: Dispatch;
  isEmpty: boolean;
};

function ScopeHeader({ data, today, scope, dispatch, isEmpty }: ScopeHeaderProps) {
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const confirm = useConfirm();
  const title = scopeTitle(scope, data);

  if (scope.kind === "area") {
    return (
      <HStack justify="between" align="center" gap={3}>
        {renaming ? (
          <TextInput
            label="리스트 이름"
            isLabelHidden
            value={name}
            onChange={setName}
            status={errorStatus(error)}
            onEnter={() =>
              dispatch({ type: "area.rename", id: scope.areaId, name }, (message) => {
                setError(message);
                if (!message) setRenaming(false);
              })
            }
            hasAutoFocus
          />
        ) : (
          <Heading level={3}>{title}</Heading>
        )}
        <HStack gap={2}>
          <Button
            label={renaming ? "취소" : "이름 바꾸기"}
            variant="ghost"
            size="sm"
            onClick={() => {
              setName(title);
              setError(null);
              setRenaming(!renaming);
            }}
          />
          <Button
            label="리스트 삭제"
            variant="ghost"
            size="sm"
            onClick={() =>
              confirm.ask({
                title: `'${title}' 리스트를 삭제할까요?`,
                description: `리스트만 삭제됩니다. 이 리스트의 업무는 ${UNCLASSIFIED_LABEL}로 옮겨 갑니다. ⌘Z로 실행 취소할 수 있습니다.`,
                onConfirm: (showRejection) => dispatch({ type: "area.delete", id: scope.areaId }, showRejection),
              })
            }
          />
        </HStack>
        {confirm.dialog}
      </HStack>
    );
  }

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
            confirm.ask({
              title: "휴지통을 비울까요?",
              description: `휴지통의 모든 업무와 할 일을 영구 삭제합니다. ${UNDO_WHILE_OPEN_TEXT}`,
              actionLabel: "비우기",
              onConfirm: (showRejection) => dispatch({ type: "trash.empty" }, showRejection),
            })
          }
        />
        {confirm.dialog}
      </HStack>
    );
  }

  if (scope.kind === "project") {
    const d = detail(data, { kind: "project", id: scope.projectId }, today, KOREAN_HOLIDAYS);
    if (d?.kind !== "project") return <Heading level={3}>{title}</Heading>;
    const { row } = d;
    return (
      <VStack gap={1}>
        <Heading level={3}>{title}</Heading>
        <Text size="sm" color="secondary">
          {areaName(row.area)} · {row.done ? "완료됨" : remainingText(row.remaining, { withReason: true })} · 진행률{" "}
          {progressText(row.progress)}
        </Text>
      </VStack>
    );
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
  dispatch: Dispatch;
  inputRef: RefObject<HTMLInputElement | null>;
};

function QuickAdd({ scope, spec, today, dispatch, inputRef }: QuickAddProps) {
  const [title, setTitle] = useState("");
  const [due, setDue] = useState<string | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [isIgnored, setIsIgnored] = useState(false);
  const [keepsPreviewLine, setKeepsPreviewLine] = useState(false);
  const [enterOnce] = useState(() => createQuickAddEnter());
  const what = spec.creates === "task" ? "할 일" : "업무";

  const preview = useMemo(() => {
    const parsed = isIgnored ? null : parseQuickAdd(title, scope, today);
    return parsed && parsed.matched.length > 0 ? parsed : null;
  }, [title, isIgnored, scope, today]);
  if (preview && !keepsPreviewLine) setKeepsPreviewLine(true);

  const clear = () => {
    setTitle("");
    setIsIgnored(false);
    setKeepsPreviewLine(false);
  };

  const change = (value: string) => {
    enterOnce({ type: "input" });
    if (value === "") return clear();
    setTitle(value);
  };

  const ignore = () => {
    setIsIgnored(true);
    setKeepsPreviewLine(false);
    inputRef.current?.focus();
  };

  const submit = (text: string | null) => {
    if (!text?.trim()) return;
    dispatch(quickAddCommand(scope, text, isIgnored ? null : parseQuickAdd(text, scope, today), due), (message) => {
      setError(message);
      if (!message) clear();
    });
  };

  return (
    <VStack gap={1}>
      <HStack gap={2} align="start">
        <StackItem size="fill">
          <TextInput
            ref={inputRef}
            label={`${what} 추가`}
            isLabelHidden
            width="100%"
            placeholder={`${what} 추가 (⌘N)${spec.creates === "project" ? " · 마감을 고르거나 '금요일까지'처럼 쓰세요" : ""}`}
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
            status={errorStatus(error)}
          />
        </StackItem>
        {spec.creates === "project" && (
          <DateInput label="마감" isLabelHidden placeholder="마감" value={asDate(due)} onChange={setDue} />
        )}
        <Button label="추가" variant="secondary" onClick={() => submit(title)} />
      </HStack>
      {(preview || keepsPreviewLine) && (
        <HStack gap={1} align="center" minHeight="var(--size-element-sm)">
          {preview && (
            <>
              <Icon icon="calendar" size="sm" color="secondary" />
              <Text size="sm" color="secondary" maxLines={1}>
                {quickAddPreviewText(preview)}
              </Text>
              <IconButton
                label="날짜로 읽지 않기"
                tooltip="날짜로 읽지 않기"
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
