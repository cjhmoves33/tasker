import { Button } from "@astryxdesign/core/Button";
import { Calendar } from "@astryxdesign/core/Calendar";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { SegmentedControl, SegmentedControlItem } from "@astryxdesign/core/SegmentedControl";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { CalendarRange } from "lucide-react";
import { useState } from "react";
import type { ISODate, Period, Project } from "../../../shared/domain";
import { asDate, periodLabel, shortDate } from "../app/format";
import type { Dispatch } from "../app/useTasker";
import { PickerButton } from "./PickerButton";
import { StatusText } from "./common";

type PeriodEnd = keyof Period;

export function PeriodButton({ project, dispatch }: { project: Project; dispatch: Dispatch }) {
  const text = periodLabel(project);
  return (
    <PickerButton
      windowLabel="업무 기간"
      button={
        <Button
          label={`업무 기간, ${text}`}
          variant="ghost"
          size="sm"
          icon={<Icon icon={CalendarRange} size="sm" color="secondary" />}
        >
          <Text textWrap="nowrap" hasTabularNumbers>
            {text}
          </Text>
        </Button>
      }
    >
      {(close) => <PeriodWindow project={project} dispatch={dispatch} onClose={close} />}
    </PickerButton>
  );
}

function PeriodWindow({ project, dispatch, onClose }: { project: Project; dispatch: Dispatch; onClose: () => void }) {
  const [edits, setEdits] = useState<Partial<Period>>({});
  const period: Period = { start: project.start, due: project.due, ...edits };
  const [picking, setPicking] = useState<PeriodEnd>("start");
  const [shownMonth, setShownMonth] = useState<ISODate>(project.start ?? project.due);
  const [error, setError] = useState<string | null>(null);

  const pickEnd = (end: PeriodEnd) => {
    setPicking(end);
    setShownMonth(period[end] ?? period.due);
  };
  const change = (patch: Partial<Period>) => {
    setEdits({ ...edits, ...patch });
    setError(null);
  };
  const pickDate = (date: ISODate) => {
    change({ [picking]: date });
    if (picking === "start") setPicking("due");
  };
  const confirm = () =>
    dispatch({ type: "project.update", id: project.id, patch: edits }, (message) =>
      message ? setError(message) : onClose(),
    );

  return (
    <VStack gap={3} width="18rem">
      <SegmentedControl
        label="고칠 날짜"
        layout="fill"
        value={picking}
        onChange={(v) => pickEnd(v === "start" ? "start" : "due")}
      >
        <SegmentedControlItem value="start" label={`시작일 ${period.start ? shortDate(period.start) : "없음"}`} />
        <SegmentedControlItem value="due" label={`마감 ${shortDate(period.due)}`} />
      </SegmentedControl>
      <Calendar
        value={asDate(period[picking]) ?? null}
        onChange={pickDate}
        focusDate={asDate(shownMonth)}
        onFocusDateChange={setShownMonth}
      />
      {error && <StatusText tone="error">{error}</StatusText>}
      <HStack gap={2}>
        <Button
          label="시작일 지우기"
          variant="secondary"
          width="100%"
          isDisabled={period.start === null}
          onClick={() => change({ start: null })}
        />
        <Button label="확인" variant="primary" width="100%" onClick={confirm} />
      </HStack>
    </VStack>
  );
}
