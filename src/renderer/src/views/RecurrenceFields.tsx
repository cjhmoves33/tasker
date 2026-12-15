import { DateInput } from "@astryxdesign/core/DateInput";
import { Field } from "@astryxdesign/core/Field";
import { NumberInput } from "@astryxdesign/core/NumberInput";
import { Selector } from "@astryxdesign/core/Selector";
import { Text } from "@astryxdesign/core/Text";
import { ToggleButton, ToggleButtonGroup } from "@astryxdesign/core/ToggleButton";
import { VStack } from "@astryxdesign/core/VStack";
import { useId, useState } from "react";
import {
  type ISODate,
  MAX_INTERVAL,
  RECURRENCE_KINDS,
  type Recurrence,
  type RecurrenceInput,
  WEEKDAY_NAMES,
} from "../../../shared/domain";
import { INTERVAL_UNIT, RECURRENCE_LABEL, anchorText, asDate } from "../app/format";
import { errorStatus } from "./common";

const NO_RECURRENCE = "none";

export function RecurrenceFields({
  input,
  rule,
  scheduled,
  onChange,
}: {
  input: RecurrenceInput | null;
  rule: Recurrence | null;
  scheduled: ISODate | null;
  onChange: (input: RecurrenceInput | null) => void;
}) {
  const [intervalError, setIntervalError] = useState<string | null>(null);
  const [intervalFieldKey, setIntervalFieldKey] = useState(0);
  const resetIntervalField = () => setIntervalFieldKey((k) => k + 1);
  const weekdaysId = useId();

  return (
    <VStack gap={3}>
      <Selector
        label="반복"
        isLabelHidden
        value={rule?.kind ?? NO_RECURRENCE}
        options={[
          { value: NO_RECURRENCE, label: "안 함" },
          ...RECURRENCE_KINDS.map((k) => ({ value: k, label: RECURRENCE_LABEL[k] })),
        ]}
        onChange={(v) => {
          if (v === rule?.kind) return;
          const kind = RECURRENCE_KINDS.find((k) => k === v);
          onChange(kind ? { kind, interval: 1, until: rule?.until ?? null } : null);
        }}
      />
      {input && rule && (
        <>
          <NumberInput
            key={intervalFieldKey}
            label="간격"
            value={rule.interval}
            min={1}
            max={MAX_INTERVAL}
            isIntegerOnly
            units={INTERVAL_UNIT[rule.kind]}
            status={errorStatus(intervalError)}
            // NumberInput은 포커스가 빠지거나 Enter일 때만 onChange를 부른다.
            onChange={(interval) => {
              setIntervalError(null);
              onChange({ ...input, interval });
            }}
            onEntryErrorChange={(entry) => {
              if (!entry) return;
              setIntervalError("간격은 정수로 입력해 주세요.");
              resetIntervalField();
            }}
          />
          {input.kind === "weekly" && rule.kind === "weekly" && (
            <Field label="요일" inputID={weekdaysId} isGroupLabel>
              <ToggleButtonGroup
                label="요일"
                type="multiple"
                size="sm"
                value={rule.weekdays.map(String)}
                onChange={(v) => {
                  const weekdays = v.map(Number);
                  if (weekdays.length) onChange({ ...input, weekdays });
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
            min={asDate(scheduled)}
            hasClear
            onChange={(v) => onChange({ ...input, until: v ?? null })}
          />
        </>
      )}
    </VStack>
  );
}
