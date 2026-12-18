import { Button } from "@astryxdesign/core/Button";
import { Calendar } from "@astryxdesign/core/Calendar";
import { HStack } from "@astryxdesign/core/HStack";
import { Text } from "@astryxdesign/core/Text";
import type { MouseEvent } from "react";
import { type ISODate, type Period, firstDay, lastDay, oneDay } from "../../../shared/domain";
import { asDate, periodLabel } from "../app/format";

type Picking = { firstClick: ISODate | null; month: ISODate };
export const freshPicking = (month: ISODate): Picking => ({ firstClick: null, month });

const CLEAR_BUTTONS = [
  { field: "start", label: "시작일 지우기" },
  { field: "due", label: "마감 지우기" },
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

type Props = {
  period: Period;
  picking: Picking;
  onPicking: (picking: Picking) => void;
  onChange: (edits: Partial<Period>) => void;
};

export function PeriodPicker({ period, picking, onPicking, onChange }: Props) {
  const { firstClick, month } = picking;
  const pickDayBeforeCalendarRemembersIt = (e: MouseEvent) => {
    const date = dayAt(e.target);
    if (date === null) return;
    e.stopPropagation();
    if (firstClick === null) {
      onPicking({ firstClick: date, month });
      onChange(oneDay(date));
      return;
    }
    onPicking(freshPicking(month));
    onChange(firstClick < date ? { start: firstClick, due: date } : { start: date, due: firstClick });
  };
  return (
    <>
      <Text weight="medium" justify="center" hasTabularNumbers>
        {periodLabel(period)}
      </Text>
      <Calendar
        mode="range"
        value={rangeOf(period)}
        focusDate={asDate(month)}
        onFocusDateChange={(shown) => onPicking({ firstClick, month: shown })}
        onClickCapture={pickDayBeforeCalendarRemembersIt}
      />
      <HStack gap={2}>
        {CLEAR_BUTTONS.map(({ field, label }) => (
          <Button
            key={field}
            label={label}
            size="sm"
            variant="ghost"
            width="100%"
            isDisabled={period[field] === null}
            onClick={() => {
              onPicking(freshPicking(month));
              onChange({ [field]: null });
            }}
          />
        ))}
      </HStack>
    </>
  );
}
