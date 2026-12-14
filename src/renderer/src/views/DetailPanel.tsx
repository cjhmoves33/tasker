import { Button } from "@astryxdesign/core/Button";
import { CheckboxInput } from "@astryxdesign/core/CheckboxInput";
import { DateInput } from "@astryxdesign/core/DateInput";
import { Divider } from "@astryxdesign/core/Divider";
import { Field } from "@astryxdesign/core/Field";
import { HStack } from "@astryxdesign/core/HStack";
import { Markdown } from "@astryxdesign/core/Markdown";
import { NumberInput } from "@astryxdesign/core/NumberInput";
import { ProgressBar } from "@astryxdesign/core/ProgressBar";
import { SegmentedControl, SegmentedControlItem } from "@astryxdesign/core/SegmentedControl";
import { Selector } from "@astryxdesign/core/Selector";
import { StackItem } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import { TextArea } from "@astryxdesign/core/TextArea";
import { TextInput } from "@astryxdesign/core/TextInput";
import { TimeInput } from "@astryxdesign/core/TimeInput";
import { useToast } from "@astryxdesign/core/Toast";
import { ToggleButton, ToggleButtonGroup } from "@astryxdesign/core/ToggleButton";
import { Tokenizer } from "@astryxdesign/core/Tokenizer";
import { createStaticSource } from "@astryxdesign/core/Typeahead";
import { VStack } from "@astryxdesign/core/VStack";
import { type ReactNode, useId, useMemo, useRef, useState } from "react";
import {
  type Command,
  type Data,
  type Detail,
  type DetailRef,
  type DomainErrorCode,
  MAX_INTERVAL,
  PRIORITIES,
  RECURRENCE_KINDS,
  type RecurrenceInput,
  type Task,
  WEEKDAY_NAMES,
  dateOf,
} from "../../../shared/domain";
import {
  INBOX_LABEL,
  INTERVAL_UNIT,
  PRIORITY_LABEL,
  RECURRENCE_LABEL,
  UNCLASSIFIED_LABEL,
  anchorText,
  asDate,
  asTime,
  errorMessage,
  progressText,
  shortDate,
} from "../app/format";
import type { Dispatch, ShowRejection } from "../app/useTasker";
import { RemainingLabel, StatusText, errorStatus, toneOf, useProjectCompletion, useRejectionToast } from "./common";

type ProjectPatch = Extract<Command, { type: "project.update" }>["patch"];
type TaskPatch = Extract<Command, { type: "task.update" }>["patch"];

const INBOX = "__inbox";
const NO_AREA = "__none";

type OnDelete = (ref: DetailRef, showRejection: ShowRejection) => void;

export function DetailPanel({
  d,
  data,
  dispatch,
  onDelete,
}: {
  d: Detail;
  data: Data;
  dispatch: Dispatch;
  onDelete: OnDelete;
}) {
  return d.kind === "project" ? (
    <ProjectDetail key={d.project.id} d={d} data={data} dispatch={dispatch} onDelete={onDelete} />
  ) : (
    <TaskDetail key={d.task.id} d={d} dispatch={dispatch} onDelete={onDelete} />
  );
}

/**
 * 글자 칸의 초안. 저장하면 toCommand로 만든 명령을 직접 보내고, 거부되면 칸을 되돌리고 오류 안내를 띄운다.
 * 초안은 ref에도 든다. 시각 칸(Astryx TimeInput)은 나갈 때·Enter 때 마지막 글자를 onChange로 넘긴 다음
 * 같은 이벤트 안에서 onBlur·onKeyDown을 불러 그때 state는 아직 옛 값이다. 저장은 ref의 마지막 초안을 본다.
 */
function useDraft<T>(value: T, toCommand: (v: T) => Command, dispatch: Dispatch) {
  const [draft, setDraftState] = useState(value);
  // 값이 바뀌면 초안도 새 값으로 맞춘다. 렌더링 중에 지난 값과 견주어 바꾼다(react.dev "Adjusting some state when a prop changes")
  const [shownValue, setShownValue] = useState(value);
  if (value !== shownValue) {
    setShownValue(value);
    setDraftState(value);
  }
  const latest = useRef<{ base: T; draft: T } | null>(null);
  const showToast = useToast();
  const setDraft = (v: T) => {
    latest.current = { base: value, draft: v };
    setDraftState(v);
  };
  const save = () => {
    const edit = latest.current;
    if (edit === null || edit.base !== value || edit.draft === value) return;
    dispatch(toCommand(edit.draft), (e) => {
      if (!e) return;
      setDraft(value);
      showToast({ body: `${e} 원래대로 돌렸습니다.`, type: "error", uniqueID: "draft-revert" });
    });
  };
  return { draft, setDraft, save };
}

function MemoEditor({
  memo,
  toCommand,
  dispatch,
}: {
  memo: string;
  toCommand: (memo: string) => Command;
  dispatch: Dispatch;
}) {
  const [mode, setMode] = useState(memo ? "view" : "edit");
  const { draft, setDraft, save } = useDraft(memo, toCommand, dispatch);
  return (
    <VStack gap={2}>
      <HStack justify="between" align="center">
        <Text type="label" color="secondary">
          메모
        </Text>
        <SegmentedControl
          label="메모 보기 방식"
          size="sm"
          value={mode}
          onChange={(m) => {
            save();
            setMode(m);
          }}
        >
          <SegmentedControlItem value="edit" label="편집" />
          <SegmentedControlItem value="view" label="보기" />
        </SegmentedControl>
      </HStack>
      {mode === "edit" ? (
        <TextArea
          label="메모"
          isLabelHidden
          rows={10}
          placeholder="마크다운으로 적을 수 있습니다."
          value={draft}
          onChange={setDraft}
          onBlur={save}
        />
      ) : draft.trim() ? (
        <Markdown density="compact" contentWidth="100%" headingLevelStart={3}>
          {draft}
        </Markdown>
      ) : (
        <Text color="placeholder">메모가 없습니다.</Text>
      )}
    </VStack>
  );
}

function DeleteRow({ target, onDelete, start }: { target: DetailRef; onDelete: OnDelete; start?: ReactNode }) {
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <HStack gap={2} justify={start ? "between" : "end"}>
        {start}
        <Button label="삭제" variant="secondary" onClick={() => onDelete(target, setError)} />
      </HStack>
      {error && <StatusText tone="error">{error}</StatusText>}
    </>
  );
}

function ProjectDetail({
  d,
  data,
  dispatch,
  onDelete,
}: {
  d: Extract<Detail, { kind: "project" }>;
  data: Data;
  dispatch: Dispatch;
  onDelete: OnDelete;
}) {
  const { project, row } = d;
  const updateCommand = (patch: ProjectPatch): Command => ({ type: "project.update", id: project.id, patch });
  const name = useDraft(project.name, (v) => updateCommand({ name: v }), dispatch);
  const [areaError, setAreaError] = useState<string | null>(null);
  const [dateError, setDateError] = useState<{ field: "start" | "due"; message: string } | null>(null);
  const showDateError =
    (field: "start" | "due"): ShowRejection =>
    (message) =>
      setDateError(message ? { field, message } : null);
  const completion = useProjectCompletion(dispatch);

  return (
    <VStack gap={5}>
      <VStack gap={2}>
        <Text type="label" color="secondary">
          업무
        </Text>
        <TextInput
          label="업무 이름"
          isLabelHidden
          value={name.draft}
          onChange={name.setDraft}
          onBlur={name.save}
          onEnter={name.save}
        />
      </VStack>

      {project.completedAt ? (
        <StatusText tone="success">{`${shortDate(dateOf(project.completedAt))} 완료`}</StatusText>
      ) : (
        <VStack gap={2}>
          <RemainingLabel remaining={row.remaining} />
          <ProgressBar
            label="진행률"
            value={row.progress.done}
            max={Math.max(row.progress.total, 1)}
            hasValueLabel
            formatValueLabel={() => progressText(row.progress)}
            variant={toneOf(row.remaining) ?? "accent"}
          />
        </VStack>
      )}

      <VStack gap={3}>
        <Selector
          label="리스트"
          value={project.areaId ?? NO_AREA}
          options={[
            { value: NO_AREA, label: UNCLASSIFIED_LABEL },
            ...data.areas.map((a) => ({ value: a.id, label: a.name })),
          ]}
          onChange={(v) => dispatch(updateCommand({ areaId: v === NO_AREA ? null : v }), setAreaError)}
          status={errorStatus(areaError)}
        />
        <DateInput
          label="시작일"
          value={asDate(project.start)}
          placeholder="없음"
          onChange={(v) => dispatch(updateCommand({ start: v ?? null }), showDateError("start"))}
          status={errorStatus(dateError?.field === "start" ? dateError.message : null)}
        />
        <DateInput
          label="마감"
          value={asDate(project.due)}
          onChange={(v) =>
            v
              ? dispatch(updateCommand({ due: v }), showDateError("due"))
              : showDateError("due")(errorMessage("due-required"))
          }
          status={errorStatus(dateError?.field === "due" ? dateError.message : null)}
        />
      </VStack>

      <Divider />
      <MemoEditor memo={project.memo} toCommand={(memo) => updateCommand({ memo })} dispatch={dispatch} />
      <Divider />

      <DeleteRow
        target={{ kind: "project", id: project.id }}
        onDelete={onDelete}
        start={
          <Button
            label={row.done ? "완료 되돌리기" : "업무 완료"}
            variant={row.done ? "secondary" : "primary"}
            onClick={() => completion.toggle(row)}
          />
        }
      />
      {completion.dialog}
    </VStack>
  );
}

function TaskDetail({
  d,
  dispatch,
  onDelete,
}: {
  d: Extract<Detail, { kind: "task" }>;
  dispatch: Dispatch;
  onDelete: OnDelete;
}) {
  const { task, row, projectOptions, tagOptions, recurBlockedBy } = d;
  const updateCommand = (patch: TaskPatch): Command => ({ type: "task.update", id: task.id, patch });
  const rejectionToast = useRejectionToast();
  const title = useDraft(task.title, (v) => updateCommand({ title: v }), dispatch);
  // 시각 칸: TimeInput은 글자를 칠 때마다 읽을 수 있는 값을 onChange로 넘긴다. 초안으로만 두고
  // 나가거나 Enter일 때 한 번 반영한다(✕로 지우거나 글자를 지운 것, 위아래 화살표로 바꾼 것도 같다)
  const time = useDraft(task.time, (v) => updateCommand({ time: v }), dispatch);
  const [projectError, setProjectError] = useState<string | null>(null);
  const [dateError, setDateError] = useState<string | null>(null);
  const priorityId = useId();
  const [priorityError, setPriorityError] = useState<string | null>(null);
  const [tagError, setTagError] = useState<string | null>(null);
  const tagSource = useMemo(
    () => createStaticSource(tagOptions.map((t) => ({ id: t.id, label: t.name }))),
    [tagOptions],
  );

  return (
    <VStack gap={5}>
      <VStack gap={2}>
        <Text type="label" color="secondary">
          할 일
        </Text>
        <HStack gap={2} align="start">
          <CheckboxInput
            label="완료"
            isLabelHidden
            value={row.done}
            onChange={() => dispatch({ type: "task.toggle", id: task.id }, rejectionToast)}
          />
          <StackItem size="fill">
            <TextInput
              label="할 일 이름"
              isLabelHidden
              width="100%"
              value={title.draft}
              onChange={title.setDraft}
              onBlur={title.save}
              onEnter={title.save}
            />
          </StackItem>
        </HStack>
      </VStack>

      {(row.slipped || row.afterDue || row.project) && (
        <HStack gap={3} align="center">
          {row.project && <RemainingLabel remaining={row.project.remaining} />}
          {row.slipped && <StatusText tone="error">밀린 할 일</StatusText>}
          {row.afterDue && <StatusText tone="warning">업무 마감 뒤에 예정됨</StatusText>}
        </HStack>
      )}

      <VStack gap={3}>
        <Selector
          label="업무"
          value={task.projectId ?? INBOX}
          hasSearch
          emptySearchText="그런 이름의 업무가 없습니다"
          options={[
            { value: INBOX, label: `${INBOX_LABEL} (업무 없음)` },
            ...projectOptions.map((p) => ({ value: p.id, label: p.name, description: `${shortDate(p.due)} 마감` })),
          ]}
          onChange={(v) => dispatch(updateCommand({ projectId: v === INBOX ? null : v }), setProjectError)}
          status={errorStatus(projectError)}
        />
        <DateInput
          label="예정일"
          value={asDate(task.scheduled)}
          placeholder="없음"
          onChange={(v) => dispatch(updateCommand({ scheduled: v ?? null }), setDateError)}
          status={errorStatus(dateError)}
        />
        <TimeInput
          label="시각"
          placeholder="없음"
          value={asTime(time.draft)}
          hasClear
          isDisabled={!task.scheduled}
          hourFormat="24h"
          onChange={(v) => time.setDraft(v ? v.slice(0, 5) : null)}
          onBlur={time.save}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing) time.save();
          }}
        />
        <RecurrenceEditor task={task} blockedBy={recurBlockedBy} dispatch={dispatch} />
        <Field label="우선순위" inputID={priorityId} isGroupLabel status={errorStatus(priorityError)}>
          <SegmentedControl
            label="우선순위"
            size="sm"
            layout="fill"
            value={task.priority}
            onChange={(v) => {
              const priority = PRIORITIES.find((p) => p === v);
              if (priority) dispatch(updateCommand({ priority }), setPriorityError);
            }}
          >
            {PRIORITIES.map((p) => (
              <SegmentedControlItem key={p} value={p} label={PRIORITY_LABEL[p]} />
            ))}
          </SegmentedControl>
        </Field>
        <Tokenizer
          label="태그"
          placeholder="태그 이름 입력 후 Enter"
          size="sm"
          width="100%"
          hasCreate
          hasEntriesOnFocus
          debounceMs={0}
          searchSource={tagSource}
          value={row.tags.map((t) => ({ id: t.id, label: t.name }))}
          onChange={(_, change) => {
            if (change.type === "add" || change.type === "create")
              dispatch({ type: "task.tag", id: task.id, name: change.item.label }, setTagError);
            else if (change.type === "remove")
              dispatch({ type: "task.untag", id: task.id, tagId: change.item.id }, setTagError);
          }}
          emptySearchText="Enter로 새 태그를 만듭니다"
          status={errorStatus(tagError)}
        />
      </VStack>

      <Divider />
      <MemoEditor memo={task.memo} toCommand={(memo) => updateCommand({ memo })} dispatch={dispatch} />
      <Divider />

      <DeleteRow target={{ kind: "task", id: task.id }} onDelete={onDelete} />
    </VStack>
  );
}

const NO_RECURRENCE = "none";

function RecurrenceEditor({
  task,
  blockedBy,
  dispatch,
}: {
  task: Task;
  blockedBy: DomainErrorCode | null;
  dispatch: Dispatch;
}) {
  const rule = task.recurrence;
  const [error, setError] = useState<string | null>(null);
  // 간격 입력칸은 포커스가 빠지거나 Enter일 때 한 번만 보낸다(NumberInput이 그때만 onChange를 부른다).
  // 빈 값은 NumberInput이 원래 값으로 돌린다. 숫자로 읽을 수 없는 값은 칸을 다시 만들어 원래 값으로 돌리고 오류를 보여 준다
  const [intervalError, setIntervalError] = useState<string | null>(null);
  const [intervalKey, setIntervalKey] = useState(0);
  const weekdaysId = useId();
  const recur = (recurrence: RecurrenceInput | null) =>
    dispatch({ type: "task.recur", id: task.id, recurrence }, setError);
  const blockedReason =
    blockedBy === null
      ? undefined
      : blockedBy === "recurrence-needs-date"
        ? "예정일을 정하면 반복할 수 있습니다."
        : blockedBy === "project-completed"
          ? "완료한 업무의 할 일은 반복할 수 없습니다. 업무를 먼저 되돌리세요."
          : errorMessage(blockedBy);

  return (
    <VStack gap={3}>
      <Selector
        label="반복"
        value={rule?.kind ?? NO_RECURRENCE}
        options={[
          { value: NO_RECURRENCE, label: "안 함" },
          ...RECURRENCE_KINDS.map((k) => ({ value: k, label: RECURRENCE_LABEL[k] })),
        ]}
        isDisabled={blockedReason !== undefined}
        description={blockedReason}
        status={errorStatus(error)}
        onChange={(v) => {
          if (v === rule?.kind) return;
          const kind = RECURRENCE_KINDS.find((k) => k === v);
          recur(kind ? { kind, interval: 1, until: rule?.until ?? null } : null);
        }}
      />
      {rule && (
        <>
          <NumberInput
            key={intervalKey}
            label="간격"
            value={rule.interval}
            min={1}
            max={MAX_INTERVAL}
            isIntegerOnly
            units={INTERVAL_UNIT[rule.kind]}
            status={errorStatus(intervalError)}
            onChange={(interval) => {
              setIntervalError(null);
              recur({ ...rule, interval });
            }}
            onEntryErrorChange={(entry) => {
              if (!entry) return;
              setIntervalError("간격은 정수로 입력해 주세요.");
              setIntervalKey((k) => k + 1);
            }}
          />
          {rule.kind === "weekly" && (
            <Field label="요일" inputID={weekdaysId} isGroupLabel>
              <ToggleButtonGroup
                label="요일"
                type="multiple"
                size="sm"
                value={rule.weekdays.map(String)}
                onChange={(v) => {
                  const weekdays = v.map(Number);
                  if (weekdays.length) recur({ ...rule, weekdays });
                }}
              >
                {WEEKDAY_NAMES.map((label, i) => (
                  <ToggleButton key={label} value={String(i + 1)} label={label} />
                ))}
              </ToggleButtonGroup>
            </Field>
          )}
          {(rule.kind === "monthly" || rule.kind === "yearly") && (
            <Text size="sm" color="secondary">
              {anchorText(rule)}
            </Text>
          )}
          <DateInput
            label="끝나는 날"
            placeholder="없음"
            value={asDate(rule.until)}
            min={asDate(task.scheduled)}
            hasClear
            onChange={(v) => recur({ ...rule, until: v ?? null })}
          />
        </>
      )}
    </VStack>
  );
}
