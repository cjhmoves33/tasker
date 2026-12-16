import { Button } from "@astryxdesign/core/Button";
import { Calendar } from "@astryxdesign/core/Calendar";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { SegmentedControl, SegmentedControlItem } from "@astryxdesign/core/SegmentedControl";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { CalendarRange } from "lucide-react";
import { useState } from "react";
import type { Command, ISODate, Period } from "../../../shared/domain";
import { NO_PERIOD_LABEL, asDate, hasDate, periodLabel, shortDate } from "../app/format";
import type { Dispatch } from "../app/useTasker";
import { PickerButton } from "./PickerButton";
import { StatusText } from "./common";

export type PeriodEnd = keyof Period;
export const PERIOD_END_LABEL: Record<PeriodEnd, string> = { start: "시작일", due: "마감" };

export function PeriodEndPicker({
  period,
  picking,
  onPick,
}: {
  period: Period;
  picking: PeriodEnd;
  onPick: (end: PeriodEnd) => void;
}) {
  const labelOf = (end: PeriodEnd) => {
    const date = period[end];
    return `${PERIOD_END_LABEL[end]} ${date ? shortDate(date) : "없음"}`;
  };
  return (
    <SegmentedControl
      label="고칠 날짜"
      layout="fill"
      value={picking}
      onChange={(v) => onPick(v === "start" ? "start" : "due")}
    >
      <SegmentedControlItem value="start" label={labelOf("start")} />
      <SegmentedControlItem value="due" label={labelOf("due")} />
    </SegmentedControl>
  );
}

type Props = { period: Period; today: ISODate; toCommand: (edits: Partial<Period>) => Command; dispatch: Dispatch };

export function PeriodButton({ period, today, toCommand, dispatch }: Props) {
  const text = hasDate(period) ? periodLabel(period) : null;
  return (
    <PickerButton
      windowLabel="기간"
      button={
        <Button
          label={text === null ? NO_PERIOD_LABEL : `기간, ${text}`}
          variant="ghost"
          size="sm"
          icon={<Icon icon={CalendarRange} size="sm" color="secondary" />}
        >
          <Text color={text === null ? "secondary" : "primary"} textWrap="nowrap" hasTabularNumbers>
            {text ?? "기간"}
          </Text>
        </Button>
      }
    >
      {(close) => (
        <PeriodWindow saved={period} today={today} toCommand={toCommand} dispatch={dispatch} onClose={close} />
      )}
    </PickerButton>
  );
}

function PeriodWindow({
  saved,
  today,
  toCommand,
  dispatch,
  onClose,
}: Omit<Props, "period"> & { saved: Period; onClose: () => void }) {
  const [edits, setEdits] = useState<Partial<Period>>({});
  const period: Period = { start: saved.start, due: saved.due, ...edits };
  const [picking, setPicking] = useState<PeriodEnd>("start");
  const [shownMonth, setShownMonth] = useState<ISODate>(saved.start ?? saved.due ?? today);
  const [error, setError] = useState<string | null>(null);

  const pickEnd = (end: PeriodEnd) => {
    setPicking(end);
    setShownMonth(period[end] ?? period.due ?? period.start ?? shownMonth);
  };
  const change = (patch: Partial<Period>) => {
    setEdits({ ...edits, ...patch });
    setError(null);
  };
  const pickDate = (date: ISODate) => {
    change({ [picking]: date });
    if (picking === "start") setPicking("due");
  };
  const confirm = () => dispatch(toCommand(edits), (message) => (message ? setError(message) : onClose()));

  return (
    <VStack gap={3} width="18rem">
      <PeriodEndPicker period={period} picking={picking} onPick={pickEnd} />
      <Calendar
        value={asDate(period[picking]) ?? null}
        onChange={pickDate}
        focusDate={asDate(shownMonth)}
        onFocusDateChange={setShownMonth}
      />
      {error && <StatusText tone="error">{error}</StatusText>}
      <HStack gap={2}>
        <Button
          label={`${PERIOD_END_LABEL[picking]} 지우기`}
          variant="secondary"
          width="100%"
          isDisabled={period[picking] === null}
          onClick={() => change({ [picking]: null })}
        />
        <Button label="확인" variant="primary" width="100%" onClick={confirm} />
      </HStack>
    </VStack>
  );
}
