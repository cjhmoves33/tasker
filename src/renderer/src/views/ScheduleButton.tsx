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
  isOneDay,
  makeRecurrence,
} from "../../../shared/domain";
import {
  NO_PERIOD_LABEL,
  asDate,
  asTime,
  errorMessage,
  hasDate,
  outsideText,
  recurrenceText,
  taskPeriodText,
} from "../app/format";
import type { Dispatch } from "../app/useTasker";
import { PERIOD_END_LABEL, type PeriodEnd, PeriodEndPicker } from "./PeriodButton";
import { PickerButton } from "./PickerButton";
import { RecurrenceFields } from "./RecurrenceFields";
import { RecurringMark, StatusText } from "./common";

type TaskDetail = Extract<Detail, { kind: "task" }>;

const quickDates = (today: ISODate) => [
  { label: "오늘", date: today },
  { label: "내일", date: addISODays(today, 1) },
  { label: "7일 뒤", date: addISODays(today, 7) },
  { label: "한 달 뒤", date: addISOMonths(today, 1) },
];

function recurrenceHint(blockedBy: DomainErrorCode | null, hasStart: boolean): string | null {
  if (!hasStart) return "시작일을 고르면 반복할 수 있습니다.";
  if (blockedBy === null || blockedBy === "recurrence-needs-date") return null;
  return blockedBy === "project-completed"
    ? "완료한 업무의 할 일은 반복할 수 없습니다. 업무를 먼저 되돌리세요."
    : errorMessage(blockedBy);
}

export function ScheduleButton({ d, today, dispatch }: { d: TaskDetail; today: ISODate; dispatch: Dispatch }) {
  const { task, row } = d;
  const text = hasDate(task) ? taskPeriodText(task, today) : null;
  const outside = outsideText(row.outside);
  const tone = row.slipped ? "error" : outside ? "warning" : null;
  const reason = row.slipped ? "밀린 할 일" : outside ? `업무 ${outside}` : undefined;
  return (
    <PickerButton
      windowLabel="기간"
      button={
        <Button
          label={[text === null ? NO_PERIOD_LABEL : `기간, ${text}`, reason].filter(Boolean).join(", ")}
          variant="ghost"
          size="sm"
          icon={<Icon icon={CalendarDays} size="sm" color={tone ?? "secondary"} />}
          tooltip={reason}
        >
          <HStack gap={1} align="center">
            <Text color={tone ?? (text === null ? "secondary" : "primary")} textWrap="nowrap" hasTabularNumbers>
              {text ?? "기간"}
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
  const [edits, setEdits] = useState<Partial<SchedulePlan>>({});
  const [picking, setPicking] = useState<PeriodEnd>("start");
  const [shownMonth, setShownMonth] = useState(task.start ?? task.due ?? today);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(edits);
  const hasUnreadableTime = useRef(false);
  const content = useRef<HTMLElement>(null);

  const withEdits = (edited: Partial<SchedulePlan>): SchedulePlan => ({
    start: task.start,
    due: task.due,
    time: task.time,
    recurrence: task.recurrence,
    ...edited,
  });
  const draft = withEdits(edits);
  const change = (patch: Partial<SchedulePlan>) => {
    latest.current = { ...latest.current, ...patch };
    if (!isOneDay(withEdits(latest.current))) hasUnreadableTime.current = false;
    setEdits(latest.current);
    setError(null);
  };
  const pickOneDay = (date: ISODate) => {
    change({ start: date, due: date });
    setShownMonth(date);
  };
  const pickDate = (date: ISODate) => {
    const planned = withEdits(latest.current);
    const { start, due } = planned;
    if (picking === "start") {
      const movesWhole = isOneDay(planned) || !hasDate(planned) || (due !== null && due < date);
      change(movesWhole ? { start: date, due: date } : { start: date });
      setPicking("due");
    } else change(start !== null && start > date ? { start: date, due: date } : { due: date });
    setShownMonth(date);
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
    const { start, due, time, recurrence } = withEdits(latest.current);
    const plan = { start, due, time, recurrence: start === null ? null : recurrence };
    schedule(hasDate(plan) ? plan : null);
  };

  const { start, recurrence } = draft;
  const rule = start && recurrence ? makeRecurrence(recurrence, start, null) : null;
  const hint = recurrenceHint(recurBlockedBy, start !== null);
  const hasTime = isOneDay(draft);

  return (
    <VStack ref={content} gap={3} width="18rem">
      {page === "date" ? (
        <>
          <HStack gap={1} justify="between">
            {quickDates(today).map(({ label, date }) => (
              <Button key={label} label={label} size="sm" variant="secondary" onClick={() => pickOneDay(date)} />
            ))}
          </HStack>
          <PeriodEndPicker period={draft} picking={picking} onPick={setPicking} />
          <Calendar
            value={asDate(draft[picking]) ?? null}
            onChange={pickDate}
            focusDate={asDate(shownMonth)}
            onFocusDateChange={setShownMonth}
          />
          <Button
            label={`${PERIOD_END_LABEL[picking]}만 지우기`}
            size="sm"
            variant="ghost"
            isDisabled={draft[picking] === null}
            onClick={() => change({ [picking]: null })}
          />
          <Divider />
          <TimeInput
            key={hasTime ? "one-day" : "no-time"}
            label="시각"
            isLabelHidden
            placeholder={hasTime ? "시각" : "시각은 하루짜리에만 있습니다"}
            value={hasTime ? asTime(draft.time) : undefined}
            hasClear
            isDisabled={!hasTime}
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
            start={start}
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
