import { Button } from "@astryxdesign/core/Button";
import { Icon } from "@astryxdesign/core/Icon";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { CalendarRange } from "lucide-react";
import { useState } from "react";
import { type Command, type ISODate, type Period, firstDay } from "../../../shared/domain";
import { NO_PERIOD_LABEL, hasDate, periodLabel } from "../app/format";
import type { Dispatch } from "../app/useTasker";
import { PeriodPicker, freshPicking } from "./PeriodPicker";
import { PickerButton } from "./PickerButton";
import { StatusText } from "./common";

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
  const [picking, setPicking] = useState(() => freshPicking(firstDay(saved) ?? today));
  const [error, setError] = useState<string | null>(null);
  const confirm = () => dispatch(toCommand(edits), (message) => (message ? setError(message) : onClose()));

  return (
    <VStack gap={3} width="18rem">
      <PeriodPicker
        period={period}
        picking={picking}
        onPicking={setPicking}
        onChange={(patch) => {
          setEdits({ ...edits, ...patch });
          setError(null);
        }}
      />
      {error && <StatusText tone="error">{error}</StatusText>}
      <Button label="확인" variant="primary" width="100%" onClick={confirm} />
    </VStack>
  );
}
