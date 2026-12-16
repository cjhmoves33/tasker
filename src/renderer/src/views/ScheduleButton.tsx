import { Button } from "@astryxdesign/core/Button";
import { Calendar } from "@astryxdesign/core/Calendar";
import { Divider } from "@astryxdesign/core/Divider";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { Item } from "@astryxdesign/core/Item";
import { Text } from "@astryxdesign/core/Text";
import { TimeInput } from "@astryxdesign/core/TimeInput";
import { VStack } from "@astryxdesign/core/VStack";
import { CalendarDays, ChevronLeft, ChevronRight, Repeat } from "lucide-react";
import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import {
  type Detail,
  type DomainErrorCode,
  type ISODate,
  type SchedulePlan,
  addISODays,
  addISOMonths,
  makeRecurrence,
} from "../../../shared/domain";
import { asDate, asTime, errorMessage, recurrenceText, scheduleText } from "../app/format";
import type { Dispatch } from "../app/useTasker";
import { PickerButton } from "./PickerButton";
import { RecurrenceFields } from "./RecurrenceFields";
import { RecurringMark, StatusText } from "./common";

type TaskDetail = Extract<Detail, { kind: "task" }>;
type Draft = Omit<SchedulePlan, "scheduled"> & { scheduled: ISODate | null };

const quickDates = (today: ISODate) => [
  { label: "오늘", date: today },
  { label: "내일", date: addISODays(today, 1) },
  { label: "7일 뒤", date: addISODays(today, 7) },
  { label: "한 달 뒤", date: addISOMonths(today, 1) },
];

function recurrenceHint(blockedBy: DomainErrorCode | null, hasDate: boolean): string | null {
  if (!hasDate) return "날짜를 고르면 반복할 수 있습니다.";
  if (blockedBy === null || blockedBy === "recurrence-needs-date") return null;
  return blockedBy === "project-completed"
    ? "완료한 업무의 할 일은 반복할 수 없습니다. 업무를 먼저 되돌리세요."
    : errorMessage(blockedBy);
}

export function ScheduleButton({ d, today, dispatch }: { d: TaskDetail; today: ISODate; dispatch: Dispatch }) {
  const { task, row } = d;
  const text = task.scheduled ? scheduleText(task.scheduled, task.time, today) : "날짜";
  const tone = row.slipped ? "error" : row.afterDue ? "warning" : null;
  const reason = row.slipped ? "밀린 할 일" : row.afterDue ? "업무 마감 뒤에 예정됨" : undefined;
  return (
    <PickerButton
      windowLabel="예정일"
      button={
        <Button
          label={["예정일", task.scheduled ? text : "없음", reason].filter(Boolean).join(", ")}
          variant="ghost"
          size="sm"
          icon={<Icon icon={CalendarDays} size="sm" color={tone ?? "secondary"} />}
          tooltip={reason}
        >
          <HStack gap={1} align="center">
            <Text color={tone ?? (task.scheduled ? "primary" : "secondary")} textWrap="nowrap" hasTabularNumbers>
              {text}
            </Text>
            {task.recurrence && <RecurringMark />}
          </HStack>
        </Button>
      }
    >
      {(close) => <ScheduleWindow d={d} today={today} dispatch={dispatch} onClose={close} />}
    </PickerButton>
  );
}

function ScheduleWindow({
  d,
  today,
  dispatch,
  onClose,
}: {
  d: TaskDetail;
  today: ISODate;
  dispatch: Dispatch;
  onClose: () => void;
}) {
  const { task, recurBlockedBy } = d;
  const [page, setPage] = useState<"date" | "recurrence">("date");
  const [edits, setEdits] = useState<Partial<Draft>>({});
  const [shownMonth, setShownMonth] = useState(task.scheduled ?? today);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(edits);
  const hasUnreadableTime = useRef(false);
  const content = useRef<HTMLElement>(null);

  const withEdits = (edited: Partial<Draft>): Draft => ({
    scheduled: task.scheduled,
    time: task.time,
    recurrence: task.recurrence,
    ...edited,
  });
  const draft = withEdits(edits);
  const change = (patch: Partial<Draft>) => {
    latest.current = { ...latest.current, ...patch };
    setEdits(latest.current);
    setError(null);
  };
  const pickDate = (scheduled: ISODate) => {
    change({ scheduled });
    setShownMonth(scheduled);
  };
  const schedule = (plan: SchedulePlan | null) =>
    dispatch({ type: "task.schedule", id: task.id, plan }, (message) => (message ? setError(message) : onClose()));
  const showPage = (next: typeof page) => {
    if (hasUnreadableTime.current) return;
    flushSync(() => setPage(next));
    content.current?.querySelector("button")?.focus();
  };
  const confirm = () => {
    if (hasUnreadableTime.current) return;
    const { scheduled, time, recurrence } = withEdits(latest.current);
    schedule(scheduled === null ? null : { scheduled, time, recurrence });
  };

  const { scheduled, recurrence } = draft;
  const rule = scheduled && recurrence ? makeRecurrence(recurrence, scheduled, null) : null;
  const hint = recurrenceHint(recurBlockedBy, scheduled !== null);

  return (
    <VStack ref={content} gap={3} width="18rem">
      {page === "date" ? (
        <>
          <HStack gap={1} justify="between">
            {quickDates(today).map(({ label, date }) => (
              <Button key={label} label={label} size="sm" variant="secondary" onClick={() => pickDate(date)} />
            ))}
          </HStack>
          <Calendar
            value={asDate(scheduled) ?? null}
            onChange={pickDate}
            focusDate={asDate(shownMonth)}
            onFocusDateChange={setShownMonth}
          />
          <Divider />
          <TimeInput
            label="시각"
            isLabelHidden
            placeholder="시각"
            value={asTime(draft.time)}
            hasClear
            isDisabled={!scheduled}
            hourFormat="24h"
            onChange={(v) => change({ time: v ? v.slice(0, 5) : null })}
            onEntryErrorChange={(entry) => {
              hasUnreadableTime.current = entry !== null;
            }}
            onKeyDown={(e) => {
              if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
              e.preventDefault();
              confirm();
            }}
          />
          <Item
            startContent={<Icon icon={Repeat} size="sm" color="secondary" />}
            label="반복"
            description={hint && <Text type="supporting">{hint}</Text>}
            endContent={
              <HStack gap={1} align="center">
                <Text color="secondary">{rule ? recurrenceText(rule) : "안 함"}</Text>
                <Icon icon={ChevronRight} size="sm" color="secondary" />
              </HStack>
            }
            isDisabled={hint !== null}
            onClick={() => showPage("recurrence")}
          />
        </>
      ) : (
        <>
          <HStack gap={2} align="center">
            <IconButton
              label="날짜로 돌아가기"
              icon={<Icon icon={ChevronLeft} size="sm" />}
              size="sm"
              variant="ghost"
              onClick={() => showPage("date")}
            />
            <Text weight="medium">반복</Text>
          </HStack>
          <RecurrenceFields
            input={recurrence}
            rule={rule}
            scheduled={scheduled}
            onChange={(next) => change({ recurrence: next })}
          />
        </>
      )}
      {error && <StatusText tone="error">{error}</StatusText>}
      <HStack gap={2}>
        <Button label="지우기" variant="secondary" width="100%" onClick={() => schedule(null)} />
        <Button label="확인" variant="primary" width="100%" onClick={confirm} />
      </HStack>
    </VStack>
  );
}
