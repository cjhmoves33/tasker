import { CheckboxInput } from "@astryxdesign/core/CheckboxInput";
import { useHotkeys } from "@astryxdesign/core/hooks";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { Layout, LayoutContent, LayoutFooter, LayoutHeader } from "@astryxdesign/core/Layout";
import { OverflowList } from "@astryxdesign/core/OverflowList";
import { ProgressBar } from "@astryxdesign/core/ProgressBar";
import { Selector } from "@astryxdesign/core/Selector";
import { StackItem } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import { Tooltip } from "@astryxdesign/core/Tooltip";
import { VStack } from "@astryxdesign/core/VStack";
import { Folder, ListTodo, Trash2 } from "lucide-react";
import { type ReactNode, useRef } from "react";
import type { AreaRow, Command, Detail, DetailRef, ISODate, ProjectRow } from "../../../shared/domain";
import { INBOX_LABEL, UNCLASSIFIED_LABEL, monthDayText, progressText, shortDate } from "../app/format";
import { isTextField } from "../app/textField";
import type { Dispatch, ShowRejection } from "../app/useTasker";
import { MemoEditor, type MemoHandle } from "./MemoEditor";
import { PeriodButton } from "./PeriodButton";
import { PriorityButton } from "./PriorityButton";
import { ScheduleButton } from "./ScheduleButton";
import { TagLine } from "./TagLine";
import { TitleField } from "./TitleField";
import { RemainingLabel, StatusText, toneOf, useCompletion, useConfirm, useRejectionToast } from "./common";

type AreaPatch = Extract<Command, { type: "area.update" }>["patch"];
type ProjectPatch = Extract<Command, { type: "project.update" }>["patch"];
type TaskPatch = Extract<Command, { type: "task.update" }>["patch"];

const INBOX = "__inbox";
const NO_AREA = "__none";

type OnDelete = (ref: DetailRef, showRejection: ShowRejection) => void;

type Props<K extends Detail["kind"]> = {
  d: Extract<Detail, { kind: K }>;
  today: ISODate;
  dispatch: Dispatch;
  onDelete: OnDelete;
  onClose: () => void;
};

const isMouseHeld = () => document.querySelector(":active") !== null;

export function DetailPanel({ d, today, dispatch, onDelete, onClose }: Props<Detail["kind"]>) {
  useHotkeys([
    {
      keys: "escape",
      allowInInputs: true,
      onPress: ({ target, repeat }) => {
        if (repeat || isMouseHeld()) return;
        if (target instanceof HTMLElement && (target.isContentEditable || isTextField(target))) target.blur();
        else onClose();
      },
    },
  ]);
  const shared = { today, dispatch, onDelete, onClose };
  switch (d.kind) {
    case "area":
      return <AreaDetail key={d.area.id} d={d} {...shared} />;
    case "project":
      return <ProjectDetail key={d.project.id} d={d} {...shared} />;
    case "task":
      return <TaskDetail key={d.task.id} d={d} {...shared} />;
  }
}

function DetailFrame({
  check,
  when,
  status,
  canStatusWrap = false,
  tags,
  children,
  memo,
  place,
  onDelete,
  onClose,
}: {
  check: ReactNode;
  when: ReactNode;
  status: ReactNode;
  canStatusWrap?: boolean;
  tags?: ReactNode;
  children: ReactNode;
  memo: ReactNode;
  place: ReactNode;
  onDelete: () => void;
  onClose: () => void;
}) {
  return (
    <Layout
      header={
        <LayoutHeader hasDivider padding={4}>
          <HStack gap={1} align="start">
            <StackItem size="fill">
              <HStack gap={1} align="center" justify="between" wrap={canStatusWrap ? "wrap" : "nowrap"}>
                <HStack gap={1} align="center">
                  {check}
                  {when}
                </HStack>
                {status}
              </HStack>
            </StackItem>
            <IconButton
              label="상세 패널 닫기 (Esc)"
              tooltip="상세 패널 닫기 (Esc)"
              icon={<Icon icon="close" size="sm" color="secondary" />}
              size="sm"
              variant="ghost"
              onClick={onClose}
            />
          </HStack>
        </LayoutHeader>
      }
      content={
        <LayoutContent padding={4} isScrollable={false}>
          <VStack gap={2} height="100%">
            {children}
            <StackItem size="fill" isScrollable>
              {memo}
            </StackItem>
          </VStack>
        </LayoutContent>
      }
      footer={
        <LayoutFooter hasDivider padding={2}>
          <VStack gap={1}>
            {tags && <VStack paddingInline={2}>{tags}</VStack>}
            <HStack gap={2} align="center" justify="between">
              <HStack gap={2} align="center">
                {place}
              </HStack>
              <IconButton
                label="삭제"
                tooltip="삭제"
                icon={<Icon icon={Trash2} size="sm" color="secondary" />}
                size="sm"
                variant="ghost"
                onClick={onDelete}
              />
            </HStack>
          </VStack>
        </LayoutFooter>
      }
    />
  );
}

function AreaDetail({ d, today, dispatch, onDelete, onClose }: Props<"area">) {
  const { area, row } = d;
  const memo = useRef<MemoHandle>(null);
  const updateCommand = (patch: AreaPatch): Command => ({ type: "area.update", id: area.id, patch });
  const completion = useCompletion(dispatch);
  const rejectionToast = useRejectionToast();
  const confirm = useConfirm();
  const inside = [
    row.projects.total > 0 && `업무 ${row.projects.total}개`,
    row.progress.total > 0 && `할 일 ${row.progress.total}개`,
  ]
    .filter(Boolean)
    .join("와 ");
  const remove = (showRejection: ShowRejection) => onDelete({ kind: "area", id: area.id }, showRejection);

  return (
    <>
      <DetailFrame
        check={
          <CheckboxInput
            size="sm"
            label="리스트 완료"
            isLabelHidden
            value={row.done}
            onChange={() => completion.toggle(row)}
          />
        }
        when={<PeriodButton period={area} today={today} toCommand={updateCommand} dispatch={dispatch} />}
        status={<ContainerStatus completedOn={d.completedOn} row={row} />}
        memo={
          <MemoEditor ref={memo} memo={area.memo} toCommand={(memo) => updateCommand({ memo })} dispatch={dispatch} />
        }
        place={
          <Text size="sm" color="secondary">
            리스트
          </Text>
        }
        onDelete={() =>
          inside === ""
            ? remove(rejectionToast)
            : confirm.ask({
                title: `'${area.name}' 리스트를 삭제할까요?`,
                description: `안에 든 ${inside}도 함께 휴지통으로 갑니다. 휴지통에서 복원할 수 있습니다.`,
                onConfirm: remove,
              })
        }
        onClose={onClose}
      >
        <TitleField
          label="리스트 이름"
          value={area.name}
          isDone={row.done}
          toCommand={(name) => updateCommand({ name })}
          dispatch={dispatch}
          onEnter={() => memo.current?.focusStart()}
        />
        <ContainerProgress row={row} />
      </DetailFrame>
      {completion.dialog}
      {confirm.dialog}
    </>
  );
}

function ContainerStatus({ completedOn, row }: { completedOn: ISODate | null; row: AreaRow | ProjectRow }) {
  if (completedOn) {
    const full = `${monthDayText(completedOn)} 완료`;
    const short = (
      <Tooltip content={full}>
        <StatusText tone="success">완료됨</StatusText>
      </Tooltip>
    );
    return (
      <OverflowList overflowRenderer={() => short}>
        <StatusText tone="success">{full}</StatusText>
      </OverflowList>
    );
  }
  const { remaining } = row;
  if (!remaining) return null;
  return (
    <OverflowList overflowRenderer={() => <RemainingLabel remaining={remaining} isShort />}>
      <RemainingLabel remaining={remaining} />
    </OverflowList>
  );
}

function ContainerProgress({ row }: { row: AreaRow | ProjectRow }) {
  if (row.done) return null;
  return (
    <ProgressBar
      label="진행률"
      value={row.progress.done}
      max={Math.max(row.progress.total, 1)}
      hasValueLabel
      formatValueLabel={() => progressText(row.progress)}
      variant={toneOf(row.remaining) ?? "accent"}
    />
  );
}

function ProjectDetail({ d, today, dispatch, onDelete, onClose }: Props<"project">) {
  const { project, row, areaOptions } = d;
  const memo = useRef<MemoHandle>(null);
  const updateCommand = (patch: ProjectPatch): Command => ({ type: "project.update", id: project.id, patch });
  const rejectionToast = useRejectionToast();
  const completion = useCompletion(dispatch);

  return (
    <>
      <DetailFrame
        check={
          <CheckboxInput
            size="sm"
            label="업무 완료"
            isLabelHidden
            value={row.done}
            onChange={() => completion.toggle(row)}
          />
        }
        when={<PeriodButton period={project} today={today} toCommand={updateCommand} dispatch={dispatch} />}
        status={<ContainerStatus completedOn={d.completedOn} row={row} />}
        memo={
          <MemoEditor
            ref={memo}
            memo={project.memo}
            toCommand={(memo) => updateCommand({ memo })}
            dispatch={dispatch}
          />
        }
        place={
          <Selector
            label="리스트"
            isLabelHidden
            variant="ghost"
            size="sm"
            placement="above"
            startIcon={<Icon icon={Folder} size="sm" color="secondary" />}
            value={project.areaId ?? NO_AREA}
            options={[
              { value: NO_AREA, label: UNCLASSIFIED_LABEL },
              ...areaOptions.map((a) => ({ value: a.id, label: a.name })),
            ]}
            onChange={(v) => dispatch(updateCommand({ areaId: v === NO_AREA ? null : v }), rejectionToast)}
          />
        }
        onDelete={() => onDelete({ kind: "project", id: project.id }, rejectionToast)}
        onClose={onClose}
      >
        <TitleField
          label="업무 이름"
          value={project.name}
          isDone={row.done}
          toCommand={(name) => updateCommand({ name })}
          dispatch={dispatch}
          onEnter={() => memo.current?.focusStart()}
        />
        <ContainerProgress row={row} />
      </DetailFrame>
      {completion.dialog}
    </>
  );
}

function TaskDetail({ d, today, dispatch, onDelete, onClose }: Props<"task">) {
  const { task, row, projectOptions, tagOptions } = d;
  const memo = useRef<MemoHandle>(null);
  const updateCommand = (patch: TaskPatch): Command => ({ type: "task.update", id: task.id, patch });
  const rejectionToast = useRejectionToast();

  return (
    <DetailFrame
      check={
        <CheckboxInput
          size="sm"
          label="완료"
          isLabelHidden
          value={row.done}
          onChange={() => dispatch({ type: "task.toggle", id: task.id }, rejectionToast)}
        />
      }
      when={<ScheduleButton d={d} today={today} dispatch={dispatch} />}
      status={
        <PriorityButton
          priority={task.priority}
          onChange={(priority) => dispatch(updateCommand({ priority }), rejectionToast)}
        />
      }
      canStatusWrap
      tags={<TagLine taskId={task.id} tags={row.tags} tagOptions={tagOptions} dispatch={dispatch} />}
      memo={
        <MemoEditor ref={memo} memo={task.memo} toCommand={(memo) => updateCommand({ memo })} dispatch={dispatch} />
      }
      place={
        <>
          <Selector
            label="업무"
            isLabelHidden
            variant="ghost"
            size="sm"
            placement="above"
            startIcon={<Icon icon={ListTodo} size="sm" color="secondary" />}
            value={task.projectId ?? INBOX}
            hasSearch
            emptySearchText="그런 이름의 업무가 없습니다"
            options={[
              { value: INBOX, label: INBOX_LABEL, description: "업무 없음" },
              ...projectOptions.map((p) => ({
                value: p.id,
                label: p.name,
                description: p.due ? `${shortDate(p.due)} 마감` : "마감 없음",
              })),
            ]}
            onChange={(v) => dispatch(updateCommand({ projectId: v === INBOX ? null : v }), rejectionToast)}
          />
          {row.project?.remaining && <RemainingLabel remaining={row.project.remaining} isShort />}
        </>
      }
      onDelete={() => onDelete({ kind: "task", id: task.id }, rejectionToast)}
      onClose={onClose}
    >
      <TitleField
        label="할 일 제목"
        value={task.title}
        isDone={row.done}
        toCommand={(title) => updateCommand({ title })}
        dispatch={dispatch}
        onEnter={() => memo.current?.focusStart()}
      />
    </DetailFrame>
  );
}
