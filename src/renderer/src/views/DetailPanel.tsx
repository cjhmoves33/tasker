import { CheckboxInput } from "@astryxdesign/core/CheckboxInput";
import { Divider } from "@astryxdesign/core/Divider";
import { useHotkeys } from "@astryxdesign/core/hooks";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { Layout, LayoutContent, LayoutFooter, LayoutHeader } from "@astryxdesign/core/Layout";
import { ProgressBar } from "@astryxdesign/core/ProgressBar";
import { Selector } from "@astryxdesign/core/Selector";
import { StackItem } from "@astryxdesign/core/Stack";
import { VStack } from "@astryxdesign/core/VStack";
import { Folder, ListTodo, Trash2 } from "lucide-react";
import { type ReactNode, useRef } from "react";
import type { Command, Data, Detail, DetailRef, ISODate } from "../../../shared/domain";
import { INBOX_LABEL, UNCLASSIFIED_LABEL, monthDayText, progressText, shortDate } from "../app/format";
import { isTextField } from "../app/textField";
import type { Dispatch, ShowRejection } from "../app/useTasker";
import { MemoEditor, type MemoHandle } from "./MemoEditor";
import { PeriodButton } from "./PeriodButton";
import { PriorityButton } from "./PriorityButton";
import { ScheduleButton } from "./ScheduleButton";
import { TagLine } from "./TagLine";
import { TitleField } from "./TitleField";
import { RemainingLabel, StatusText, toneOf, useProjectCompletion, useRejectionToast } from "./common";

type ProjectPatch = Extract<Command, { type: "project.update" }>["patch"];
type TaskPatch = Extract<Command, { type: "task.update" }>["patch"];

const INBOX = "__inbox";
const NO_AREA = "__none";

type OnDelete = (ref: DetailRef, showRejection: ShowRejection) => void;

const isMouseHeld = () => document.querySelector(":active") !== null;

export function DetailPanel({
  d,
  data,
  today,
  dispatch,
  onDelete,
  onClose,
}: {
  d: Detail;
  data: Data;
  today: ISODate;
  dispatch: Dispatch;
  onDelete: OnDelete;
  onClose: () => void;
}) {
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
  return d.kind === "project" ? (
    <ProjectDetail key={d.project.id} d={d} data={data} dispatch={dispatch} onDelete={onDelete} onClose={onClose} />
  ) : (
    <TaskDetail key={d.task.id} d={d} today={today} dispatch={dispatch} onDelete={onDelete} onClose={onClose} />
  );
}

function DetailFrame({
  check,
  when,
  status,
  children,
  memo,
  place,
  onDelete,
  onClose,
}: {
  check: ReactNode;
  when: ReactNode;
  status: ReactNode;
  children: ReactNode;
  memo: ReactNode;
  place: ReactNode;
  onDelete: () => void;
  onClose: () => void;
}) {
  return (
    <Layout
      header={
        <LayoutHeader hasDivider padding={4} paddingBlockEnd={3}>
          <HStack gap={1} align="start">
            <StackItem size="fill">
              <HStack gap={1} align="center" justify="between" wrap="wrap">
                <HStack gap={1} align="center">
                  {check}
                  <StackItem crossAlignSelf="stretch">
                    <Divider orientation="vertical" />
                  </StackItem>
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
        </LayoutFooter>
      }
    />
  );
}

function ProjectDetail({
  d,
  data,
  dispatch,
  onDelete,
  onClose,
}: {
  d: Extract<Detail, { kind: "project" }>;
  data: Data;
  dispatch: Dispatch;
  onDelete: OnDelete;
  onClose: () => void;
}) {
  const { project, row } = d;
  const memo = useRef<MemoHandle>(null);
  const updateCommand = (patch: ProjectPatch): Command => ({ type: "project.update", id: project.id, patch });
  const rejectionToast = useRejectionToast();
  const completion = useProjectCompletion(dispatch);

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
        when={<PeriodButton project={project} dispatch={dispatch} />}
        status={
          d.completedOn ? (
            <StatusText tone="success">{`${monthDayText(d.completedOn)} 완료`}</StatusText>
          ) : (
            <RemainingLabel remaining={row.remaining} />
          )
        }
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
              ...data.areas.map((a) => ({ value: a.id, label: a.name })),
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
        {!row.done && (
          <ProgressBar
            label="진행률"
            value={row.progress.done}
            max={Math.max(row.progress.total, 1)}
            hasValueLabel
            formatValueLabel={() => progressText(row.progress)}
            variant={toneOf(row.remaining) ?? "accent"}
          />
        )}
      </DetailFrame>
      {completion.dialog}
    </>
  );
}

function TaskDetail({
  d,
  today,
  dispatch,
  onDelete,
  onClose,
}: {
  d: Extract<Detail, { kind: "task" }>;
  today: ISODate;
  dispatch: Dispatch;
  onDelete: OnDelete;
  onClose: () => void;
}) {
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
              ...projectOptions.map((p) => ({ value: p.id, label: p.name, description: `${shortDate(p.due)} 마감` })),
            ]}
            onChange={(v) => dispatch(updateCommand({ projectId: v === INBOX ? null : v }), rejectionToast)}
          />
          {row.project && <RemainingLabel remaining={row.project.remaining} isShort />}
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
      <TagLine taskId={task.id} tags={row.tags} tagOptions={tagOptions} dispatch={dispatch} />
    </DetailFrame>
  );
}
