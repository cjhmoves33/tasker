import { Button } from "@astryxdesign/core/Button";
import { Calendar } from "@astryxdesign/core/Calendar";
import { HStack } from "@astryxdesign/core/HStack";
import { Text } from "@astryxdesign/core/Text";
import { type KeyboardEvent, type MouseEvent, useState } from "react";
import { type ISODate, type Period, firstDay, lastDay } from "../../../shared/domain";
import { asDate, periodLabel } from "../app/format";

const ENDS = [
  { end: "start", label: "시작일 지우기" },
  { end: "due", label: "마감 지우기" },
] as const;

function rangeOf(period: Period) {
  const start = asDate(firstDay(period));
  const end = asDate(lastDay(period));
  return start && end ? { start, end } : null;
}

function dayAt(target: EventTarget): ISODate | null {
  if (!(target instanceof Element)) return null;
  return target.closest('button[data-date]:not([aria-disabled="true"])')?.getAttribute("data-date") ?? null;
}

type Props = { period: Period; onChange: (edits: Partial<Period>) => void; onEscape: () => void };

export function PeriodPicker({ period, onChange, onEscape }: Props) {
  const [picked, setPicked] = useState(period);
  const [timesCalendarForgot, setTimesCalendarForgot] = useState(0);
  const isChangedOutsideCalendar = picked.start !== period.start || picked.due !== period.due;
  if (isChangedOutsideCalendar) {
    setPicked(period);
    setTimesCalendarForgot(timesCalendarForgot + 1);
  }
  const pick = (next: Period) => {
    setPicked(next);
    onChange(next);
  };
  const pickOneDayUntilSecondClick = ({ target }: MouseEvent) => {
    const date = dayAt(target);
    if (date) pick({ start: date, due: date });
  };
  const escapeBeforeCalendarKeepsIt = (e: KeyboardEvent) => {
    if (e.key !== "Escape") return;
    e.preventDefault();
    e.stopPropagation();
    onEscape();
  };
  return (
    <>
      <Text weight="medium" justify="center" hasTabularNumbers>
        {periodLabel(period)}
      </Text>
      <Calendar
        key={timesCalendarForgot}
        mode="range"
        value={rangeOf(period)}
        onClickCapture={pickOneDayUntilSecondClick}
        onChange={({ start, end }) => pick({ start, due: end })}
        onKeyDownCapture={escapeBeforeCalendarKeepsIt}
      />
      <HStack gap={2}>
        {ENDS.map(({ end, label }) => (
          <Button
            key={end}
            label={label}
            size="sm"
            variant="ghost"
            width="100%"
            isDisabled={period[end] === null}
            onClick={() => onChange({ [end]: null })}
          />
        ))}
      </HStack>
    </>
  );
}
