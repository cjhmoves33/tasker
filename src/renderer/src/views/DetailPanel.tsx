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
  type Priority,
  type Recurrence,
  type RecurrenceInput,
  type Task,
} from "../../../shared/domain";
import {
  INBOX_LABEL,
  INTERVAL_UNIT,
  PRIORITY_LABEL,
  RECURRENCE_LABEL,
  UNCLASSIFIED_LABEL,
  WEEKDAY_LABEL,
  anchorText,
  asDate,
  asTime,
  errorMessage,
  progressText,
  shortDate,
} from "../app/format";
import type { Dispatch } from "../app/useTasker";
import { RemainingLabel, StatusText, errorStatus, toneOf, useProjectCompletion } from "./common";

type ProjectPatch = Extract<Command, { type: "project.update" }>["patch"];
type TaskPatch = Extract<Command, { type: "task.update" }>["patch"];

const INBOX = "__inbox";
const NO_AREA = "__none";

/** 휴지통으로 보내고 안내를 띄운다(App의 useTrash). 확인창은 띄우지 않는다. 도메인이 거부하면 오류 문구를 돌려준다 */
type OnDelete = (ref: DetailRef) => string | null;

/** 상세 패널. 보여줄 항목(detail)은 App이 정한다. 항목이 휴지통으로 가면 App이 패널을 닫는다. */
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
 * 입력 중에는 칸의 초안만 바꾸고, 포커스를 잃거나 Enter를 누를 때 한 번 저장한다. 바뀐 값이 없으면 보내지 않는다.
 * 그래서 칸 하나를 고친 것이 실행 취소 한 단계다.
 * 도메인이 거부하면(예: 이름을 비움, 가져오는 중) 칸을 원래 값으로 되돌리고 그 사실을 알림으로 한 번 알린다.
 * 칸 아래에 오류를 남기지 않는다. 값은 이미 원래대로라 남은 오류 문구가 틀린 말이 된다.
 * 초안은 ref에도 든다. 시각 칸(Astryx TimeInput)은 나갈 때·Enter 때 마지막 글자를 onChange로 넘긴 다음
 * 같은 이벤트 안에서 onBlur·onKeyDown을 불러 그때 state는 아직 옛 값이다. 저장은 ref의 마지막 초안을 본다.
 * ref에는 어느 값을 고친 초안인지도 함께 둔다. 그 뒤 값이 바뀌었으면(다른 항목을 열었거나 실행 취소) 그 초안은 저장하지 않는다
 */
function useDraft<T>(value: T, commit: (v: T) => string | null) {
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
    const e = commit(edit.draft);
    if (!e) return;
    setDraft(value);
    showToast({ body: `${e} 원래대로 되돌렸습니다.`, type: "error", uniqueID: "draft-revert" });
  };
  return { draft, setDraft, save };
}

function MemoEditor({ memo, onCommit }: { memo: string; onCommit: (v: string) => void }) {
  const [mode, setMode] = useState(memo ? "view" : "edit");
  const { draft, setDraft, save } = useDraft(memo, (v) => {
    onCommit(v);
    return null;
  });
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
        // 링크를 누르면 main이 앱 창 이동을 막고 기본 브라우저로 연다(src/main/security.ts)
        // 메모의 #은 h3(범위 제목과 같은 크기)부터 쓴다. 메모 제목이 페이지 제목보다 커지지 않게
        <Markdown density="compact" contentWidth="100%" headingLevelStart={3}>
          {draft}
        </Markdown>
      ) : (
        <Text color="placeholder">메모가 없습니다.</Text>
      )}
    </VStack>
  );
}

/**
 * 패널 맨 아래의 삭제 버튼 줄. 왼쪽에 다른 버튼(start)을 함께 둘 수 있다.
 * 도메인이 삭제를 거부하면 줄 아래에 오류를 보여 준다. 패널은 항목마다 key로 새로 만들어서 오류도 항목마다 새로 시작한다
 */
function DeleteRow({ target, onDelete, start }: { target: DetailRef; onDelete: OnDelete; start?: ReactNode }) {
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <HStack gap={2} justify={start ? "between" : "end"}>
        {start}
        {/* 휴지통으로 보낼 뿐이라 빨간 강조를 쓰지 않는다. 빨간 강조(destructive)는 휴지통의 영구 삭제·비우기에만 쓴다 */}
        <Button label="삭제" variant="secondary" onClick={() => setError(onDelete(target))} />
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
  const update = (patch: ProjectPatch) => dispatch({ type: "project.update", id: project.id, patch });
  const name = useDraft(project.name, (v) => update({ name: v }));
  const [dateError, setDateError] = useState<{ field: "start" | "due"; message: string } | null>(null);
  const setDate = (field: "start" | "due", message: string | null) => setDateError(message ? { field, message } : null);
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
        <StatusText tone="success">{`${shortDate(project.completedAt.slice(0, 10))} 완료`}</StatusText>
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
          onChange={(v) => update({ areaId: v === NO_AREA || v === null ? null : v })}
        />
        <DateInput
          label="시작일"
          value={asDate(project.start)}
          placeholder="없음"
          onChange={(v) => setDate("start", update({ start: v ?? null }))}
          status={errorStatus(dateError?.field === "start" ? dateError.message : null)}
        />
        <DateInput
          label="마감"
          value={asDate(project.due)}
          onChange={(v) => setDate("due", v ? update({ due: v }) : errorMessage("due-required"))}
          status={errorStatus(dateError?.field === "due" ? dateError.message : null)}
        />
      </VStack>

      <Divider />
      <MemoEditor memo={project.memo} onCommit={(memo) => update({ memo })} />
      <Divider />

      {/* 이 업무의 할 일도 함께 휴지통으로 간다 */}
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
  const update = (patch: TaskPatch) => dispatch({ type: "task.update", id: task.id, patch });
  const title = useDraft(task.title, (v) => update({ title: v }));
  // 시각 칸(spec-v3 작은 고침): TimeInput은 글자를 칠 때마다 읽을 수 있는 값을 onChange로 넘긴다. 초안으로만 두고
  // 나가거나 Enter일 때 한 번 반영한다(✕로 지우거나 글자를 지운 것, 위아래 화살표로 바꾼 것도 같다)
  const time = useDraft(task.time, (v) => update({ time: v }));
  const [dateError, setDateError] = useState<string | null>(null);
  const priorityId = useId();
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
            onChange={() => dispatch({ type: "task.toggle", id: task.id })}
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
          onChange={(v) => update({ projectId: v === INBOX || v === null ? null : v })}
        />
        <DateInput
          label="예정일"
          value={asDate(task.scheduled)}
          placeholder="없음"
          onChange={(v) => setDateError(update({ scheduled: v ?? null }))}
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
        <Field label="우선순위" inputID={priorityId} isGroupLabel>
          <SegmentedControl
            label="우선순위"
            size="sm"
            layout="fill"
            value={task.priority}
            onChange={(v) => update({ priority: v as Priority })}
          >
            {PRIORITIES.map((p) => (
              <SegmentedControlItem key={p} value={p} label={PRIORITY_LABEL[p]} />
            ))}
          </SegmentedControl>
        </Field>
        {/* 고르거나 새 이름을 입력하고 Enter. 없는 이름이면 도메인이 태그를 새로 만든다 */}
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
              setTagError(dispatch({ type: "task.tag", id: task.id, name: change.item.label }));
            else if (change.type === "remove")
              setTagError(dispatch({ type: "task.untag", id: task.id, tagId: change.item.id }));
          }}
          emptySearchText="Enter로 새 태그를 만듭니다"
          status={errorStatus(tagError)}
        />
      </VStack>

      <Divider />
      <MemoEditor memo={task.memo} onCommit={(memo) => update({ memo })} />
      <Divider />

      <DeleteRow target={{ kind: "task", id: task.id }} onDelete={onDelete} />
    </VStack>
  );
}

const NO_RECURRENCE = "none";

/**
 * 반복 규칙 (spec-v2 "반복 규칙의 동작"). 예정일이 있는 열린 할 일에만 정한다.
 * 종류를 새로 고르면 간격은 1로 돌아가고, 매주의 요일·매월의 날짜·매년의 월·일은 도메인이 예정일에서 정한다.
 */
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
    setError(dispatch({ type: "task.recur", id: task.id, recurrence }));
  // 반복 규칙을 정할 수 없는 이유는 도메인이 판정한다(detail의 recurBlockedBy). 칸 아래에 풀 방법을 안내한다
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
          recur(
            v === NO_RECURRENCE || v === null
              ? null
              : { kind: v as Recurrence["kind"], interval: 1, until: rule?.until ?? null },
          );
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
                  // 요일은 하나 이상이어야 한다. 마지막 요일을 끄는 것은 받지 않는다
                  const weekdays = (v as string[]).map(Number);
                  if (weekdays.length) recur({ ...rule, weekdays });
                }}
              >
                {WEEKDAY_LABEL.map((label, i) => (
                  <ToggleButton key={label} value={String(i + 1)} label={label}>
                    {label}
                  </ToggleButton>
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
