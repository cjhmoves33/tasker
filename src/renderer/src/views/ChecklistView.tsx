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
  type ParsedQuickAdd,
  type QuickAddSpec,
  type Row,
  type Scope,
  TRASH_KEEP_DAYS,
  detail,
  parseQuickAdd,
  scopeView,
} from "../../../shared/domain";
import {
  UNCLASSIFIED_LABEL,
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
import { errorStatus, useConfirm, useProjectCompletion } from "./common";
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
  /** 목록 자리. App의 ⌘L이 첫 줄에 포커스를 옮길 때 쓴다 */
  listRef: RefObject<HTMLDivElement | null>;
  /** 가운데 칸이 좁아 줄 끝 라벨을 줄인다(app/panelLayout) */
  isCompactRows: boolean;
};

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

  return (
    <Layout
      height="fill"
      header={
        <LayoutHeader hasDivider padding={4}>
          {/* 범위가 바뀌면 이름 바꾸기 상태를 새로 시작한다(다른 리스트로 번지지 않게) */}
          <ScopeHeader
            key={JSON.stringify(scope)}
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
                key={JSON.stringify(scope)}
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
                <List density="compact" hasDividers>
                  {g.rows.map((row) =>
                    scope.kind === "trash" ? (
                      <TrashRowItem
                        key={row.id}
                        row={row}
                        today={today}
                        onRestore={() => dispatch(trashActions(row).restore)}
                        onPurge={() => {
                          const actions = trashActions(row);
                          confirm.ask({
                            title: `'${row.title}' ${actions.purgeTitle}`,
                            description: [actions.purgeDescription, UNDO_WHILE_OPEN_TEXT].filter(Boolean).join(" "),
                            actionLabel: "영구 삭제",
                            onConfirm: () => dispatch(actions.purge),
                          });
                        }}
                      />
                    ) : row.kind === "task" ? (
                      <TaskRowItem
                        key={row.id}
                        row={row}
                        today={today}
                        showDate={!dateGrouped && g.kind !== "scheduled"}
                        showProjectName={scope.kind !== "project"}
                        showRemaining={scope.kind !== "project"}
                        // 밀린 할 일 묶음에서 줄 설명이 원래 날짜를 쓰면(오늘 범위) 밀림 라벨은 겹친다. 다음 7일은 설명에 날짜가 없어 라벨을 둔다
                        showSlipped={g.kind !== "slipped" || dateGrouped}
                        isCompact={isCompactRows}
                        isSelected={isSel({ kind: "task", id: row.id })}
                        onSelect={() => onSelect({ kind: "task", id: row.id })}
                        onToggle={() => dispatch({ type: "task.toggle", id: row.id })}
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

/**
 * 빈 범위의 안내. 범위마다 무엇이 없는지 말하고, 입력창이 있으면 거기서 무엇이 만들어지는지(빠른 추가 표: spec-v1 4.1, spec-v2 "화면에 보이는 것"),
 * 입력창이 없으면(완료 목록, 휴지통, 완료한 업무) 무엇이 모이는지나 어떻게 하면 추가할 수 있는지 말한다
 */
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

/** 영구 삭제·휴지통 비우기 확인창(spec-v2 사용자 이야기 53)의 실행 취소 안내. 이력은 앱을 켜 둔 동안만 있다(사용자 이야기 60) */
const UNDO_WHILE_OPEN_TEXT = "앱을 끄기 전까지는 ⌘Z로 실행 취소할 수 있습니다.";
/** 30일 정리 안내(사용자 이야기 54). 휴지통 머리글에 둔다 */
const TRASH_KEEP_TEXT = `휴지통에 들어간 지 ${TRASH_KEEP_DAYS}일이 지나면 저절로 영구 삭제됩니다.`;

/** 휴지통 줄의 복원·영구 삭제 명령과 확인창 문구 */
function trashActions(row: Row): { restore: Command; purge: Command; purgeTitle: string; purgeDescription: string } {
  return row.kind === "project"
    ? {
        restore: { type: "project.restore", id: row.id },
        purge: { type: "project.purge", id: row.id },
        purgeTitle: "업무를 영구 삭제할까요?",
        purgeDescription: "함께 지운 할 일도 영구 삭제합니다.",
      }
    : {
        restore: { type: "task.restore", id: row.id },
        purge: { type: "task.purge", id: row.id },
        purgeTitle: "할 일을 영구 삭제할까요?",
        // 제목이 이미 "영구 삭제할까요?"라 실행 취소 안내만 남긴다
        purgeDescription: "",
      };
}

type ScopeHeaderProps = {
  data: Data;
  today: ISODate;
  scope: Scope;
  dispatch: Dispatch;
  /** 보여 줄 줄이 없다. 휴지통이면 비우기를 막는다 */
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
            onEnter={() => {
              const message = dispatch({ type: "area.rename", id: scope.areaId, name });
              setError(message);
              if (!message) setRenaming(false);
            }}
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
                // 지운 뒤 화면은 App의 resolveScope가 오늘로 돌린다
                onConfirm: () => dispatch({ type: "area.delete", id: scope.areaId }),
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
          // 영구 삭제라 빨간 강조. 휴지통으로 보내는 상세 패널의 "삭제"는 secondary
          variant="destructive"
          size="sm"
          isDisabled={isEmpty}
          onClick={() =>
            confirm.ask({
              title: "휴지통을 비울까요?",
              description: `휴지통의 모든 업무와 할 일을 영구 삭제합니다. ${UNDO_WHILE_OPEN_TEXT}`,
              actionLabel: "비우기",
              onConfirm: () => dispatch({ type: "trash.empty" }),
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
          {/* 업무 머리글은 "공휴일 정보 없음"을 글자로 붙이는 곳이다(줄·사이드바·막대는 툴팁, spec-v2 2026-12-10 사용자 결정) */}
          {row.area?.name ?? UNCLASSIFIED_LABEL} ·{" "}
          {row.done ? "완료됨" : remainingText(row.remaining, { withReason: true })} · 진행률{" "}
          {progressText(row.progress)}
        </Text>
      </VStack>
    );
  }

  return <Heading level={3}>{title}</Heading>;
}

/**
 * 빠른 추가 명령(spec-v3 "도메인: 명령"). 문장 해석 결과가 있으면 그 값을 넘기고, 없으면(✕로 무시) 쓴 글자 그대로 v2와 같다.
 * 업무의 마감은 문장에서 알아들은 것이 마감 칸에서 고른 것보다 앞선다(spec-v3 "명세를 쓰며 채운 것")
 */
function quickAddCommand(
  scope: Scope,
  text: string,
  parsed: ParsedQuickAdd | null,
  pickedDue: ISODate | undefined,
): Command {
  if (!parsed) return { type: "quickAdd", scope, title: text, due: pickedDue };
  if (parsed.creates === "project")
    return { type: "quickAdd", scope, title: parsed.title, due: parsed.due ?? pickedDue };
  const { title, scheduled, time, recurrence } = parsed;
  return { type: "quickAdd", scope, title, scheduled, time, recurrence };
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
  // ✕를 눌렀다: 이 입력을 추가하거나 입력칸이 빌 때까지 날짜로 읽지 않는다(spec-v3 사용자 이야기 55)
  const [isIgnored, setIsIgnored] = useState(false);
  // 이 입력에서 미리보기 줄이 한 번 보였으면 입력칸이 빌 때까지 그 자리를 지킨다.
  // 말을 이어 쓰는 동안("내일 오후 3시"에서 제목이 잠시 빔, "내일까"처럼 조사를 쓰는 중) 줄이 사라져도 아래 목록이 위아래로 흔들리지 않는다
  const [keepsLine, setKeepsLine] = useState(false);
  // Enter 한 번 = 추가 한 번. 조합 중 Enter와 따라오는 keydown을 한곳에서 판정한다(app/quickAddEnter)
  const [enterOnce] = useState(() => createQuickAddEnter());
  const what = spec.creates === "task" ? "할 일" : "업무";

  // 미리보기는 늘 지금 입력칸 글자(조합 중인 글자 포함)로 읽는다. 마지막 글자가 조합을 마칠 때까지 늦게 보이지 않게 하기 위해서다.
  // 조합 중간("내일까ㅈ")에 해석이 잠깐 바뀌어도 줄 자리를 지키므로 아래 목록은 흔들리지 않는다(2026-12-11 사람 확인 뒤)
  const preview = useMemo(() => {
    const parsed = isIgnored ? null : parseQuickAdd(title, scope, today);
    return parsed && parsed.matched.length > 0 ? parsed : null;
  }, [title, isIgnored, scope, today]);
  // 그리는 중에 맞춘다: React가 이 렌더를 버리고 바로 다시 그려서, 줄이 처음 보이는 렌더부터 자리를 지킨다
  if (preview && !keepsLine) setKeepsLine(true);

  /** 입력이 끝났다(추가했거나 비웠다). ✕와 줄 자리도 처음으로 돌린다 */
  const clear = () => {
    setTitle("");
    setIsIgnored(false);
    setKeepsLine(false);
  };

  const change = (value: string) => {
    enterOnce({ type: "input" });
    if (value === "") return clear();
    setTitle(value);
  };

  const ignore = () => {
    setIsIgnored(true);
    setKeepsLine(false);
    inputRef.current?.focus();
  };

  /** 쓴 글자를 추가한다. Enter는 판정이 돌려준 그 순간의 입력칸 글자(마지막 글자까지 확정된 것)를, 추가 단추는 지금 글자를 넘긴다 */
  const submit = (text: string | null) => {
    if (!text?.trim()) return;
    const message = dispatch(quickAddCommand(scope, text, isIgnored ? null : parseQuickAdd(text, scope, today), due));
    setError(message);
    if (!message) clear();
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
            onCompositionEnd={(e) =>
              submit(enterOnce({ type: "compositionend", value: (e.currentTarget as HTMLInputElement).value }))
            }
            onKeyDown={(e) =>
              submit(
                enterOnce({
                  type: "keydown",
                  key: e.key,
                  code: e.code,
                  keyCode: e.keyCode,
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
      {(preview || keepsLine) && (
        // 알아들은 결과(spec-v3 사용자 이야기 54). 줄이 비어도 자리 높이는 ✕ 단추 높이 그대로다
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
