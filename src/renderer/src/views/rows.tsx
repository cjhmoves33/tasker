import { Button } from "@astryxdesign/core/Button";
import { CheckboxInput } from "@astryxdesign/core/CheckboxInput";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { ListItem } from "@astryxdesign/core/List";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { CornerDownRight, Folder, Layers, ListTodo } from "lucide-react";
import type { ReactNode } from "react";
import {
  type AreaRow,
  type ISODate,
  type Outside,
  type ProjectRow,
  type RestorePlace,
  type Row,
  type Tag,
  type TaskRow,
  isOneDay,
} from "../../../shared/domain";
import {
  INBOX_LABEL,
  UNCLASSIFIED_LABEL,
  areaName,
  hasDate,
  outsideText,
  periodText,
  progressText,
  relativeDay,
  shortDate,
} from "../app/format";
import { TagChips } from "./TagChips";
import { PriorityLabel, RecurringMark, RemainingLabel, StatusText } from "./common";

type TaskRowProps = {
  row: TaskRow;
  today: ISODate;
  showDate: boolean;
  showProject: boolean;
  showSlipped: boolean;
  isCompact: boolean;
  isSelected: boolean;
  onSelect: () => void;
  onToggle: () => void;
};

function taskMeta(
  row: TaskRow,
  today: ISODate,
  { showDate, place }: { showDate: boolean; place: string | null | undefined },
) {
  const oneDay = isOneDay(row) ? row.start : null;
  const when = oneDay !== null ? showDate && relativeDay(oneDay, today) : hasDate(row) && periodText(row);
  const meta = [when, row.time, place].filter(Boolean);
  return withTags(row.tags, meta.length ? meta.join(" · ") : undefined);
}

function withTags(tags: Tag[], text: string | undefined): ReactNode {
  if (tags.length === 0) return text;
  return (
    <VStack gap={1}>
      {text && (
        <Text type="supporting" maxLines={1}>
          {text}
        </Text>
      )}
      <TagChips tags={tags} />
    </VStack>
  );
}

export function TaskRowItem({
  row,
  today,
  showDate,
  showProject,
  showSlipped,
  isCompact,
  isSelected,
  onSelect,
  onToggle,
}: TaskRowProps) {
  return (
    <ListItem
      itemKey={row.id}
      isSelected={isSelected}
      onClick={onSelect}
      startContent={
        <CheckboxInput size="sm" isLabelHidden label={`${row.title} 완료`} value={row.done} onChange={onToggle} />
      }
      label={
        <Text hasStrikethrough={row.done} color={row.done ? "secondary" : "primary"} maxLines={1}>
          {row.title}
        </Text>
      }
      description={taskMeta(row, today, { showDate, place: showProject ? row.project?.name : null })}
      endContent={
        <HStack gap={3} align="center">
          {row.recurring && <RecurringMark />}
          {!row.done && <PriorityLabel priority={row.priority} isIconOnly={isCompact} />}
          {showSlipped && row.slipped && row.due && (
            <StatusText tone="error">{isCompact ? "밀림" : `밀림 · ${shortDate(row.due)}`}</StatusText>
          )}
          {!row.done && <OutsideLabel outside={row.outside} parent="업무" isCompact={isCompact} />}
          {row.remaining && <RemainingLabel remaining={row.remaining} size="base" isShort={isCompact} />}
        </HStack>
      }
    />
  );
}

function OutsideLabel({
  outside,
  parent,
  isCompact,
}: {
  outside: Outside;
  parent: "업무" | "리스트";
  isCompact: boolean;
}) {
  const text = outsideText(outside);
  if (text === null) return null;
  return <StatusText tone="warning">{isCompact ? "기간 밖" : `${parent} ${text}`}</StatusText>;
}

export function AreaRowItem({ row, isCompact, isSelected, onSelect, onToggle }: ProjectRowProps<AreaRow>) {
  return (
    <ListItem
      itemKey={row.id}
      isSelected={isSelected}
      onClick={onSelect}
      startContent={
        <CheckboxInput
          size="sm"
          isLabelHidden
          label={`${row.title} 리스트 완료`}
          value={row.done}
          onChange={onToggle}
        />
      }
      label={
        <Text weight="semibold" hasStrikethrough={row.done} color={row.done ? "secondary" : "primary"} maxLines={1}>
          {row.title}
        </Text>
      }
      description={`리스트 · ${periodText(row)}`}
      endContent={
        <HStack gap={3} align="center">
          {!row.done && row.remaining && <RemainingLabel remaining={row.remaining} size="base" isShort={isCompact} />}
          <Text size="sm" color="secondary" hasTabularNumbers>
            {progressText(row.progress)}
          </Text>
        </HStack>
      }
    />
  );
}

type ProjectRowProps<R = ProjectRow> = {
  row: R;
  isCompact: boolean;
  isSelected: boolean;
  onSelect: () => void;
  onToggle: () => void;
};

export function ProjectRowItem({ row, isCompact, isSelected, onSelect, onToggle }: ProjectRowProps) {
  const period = periodText(row);
  return (
    <ListItem
      itemKey={row.id}
      isSelected={isSelected}
      onClick={onSelect}
      startContent={
        <CheckboxInput size="sm" isLabelHidden label={`${row.title} 업무 완료`} value={row.done} onChange={onToggle} />
      }
      label={
        <Text weight="medium" hasStrikethrough={row.done} color={row.done ? "secondary" : "primary"} maxLines={1}>
          {row.title}
        </Text>
      }
      description={`${areaName(row.area)} · ${period}`}
      endContent={
        <HStack gap={3} align="center">
          {!row.done && <OutsideLabel outside={row.outside} parent="리스트" isCompact={isCompact} />}
          {!row.done && row.remaining && <RemainingLabel remaining={row.remaining} size="base" isShort={isCompact} />}
          <Text size="sm" color="secondary" hasTabularNumbers>
            {progressText(row.progress)}
          </Text>
        </HStack>
      }
    />
  );
}

const placeName = (place: RestorePlace) =>
  place.kind === "inbox" ? INBOX_LABEL : place.kind === "unclassified" ? UNCLASSIFIED_LABEL : place.name;

export const TRASHED_TOGETHER: Record<Row["kind"], string | undefined> = {
  area: "업무와 할 일",
  project: "할 일",
  task: undefined,
};

function trashMeta(row: Row, today: ISODate, place: string | null): ReactNode {
  if (row.kind === "task") return taskMeta(row, today, { showDate: true, place });
  return [row.kind === "area" ? "리스트" : "업무", place, periodText(row)].filter(Boolean).join(" · ");
}

export function TrashRowItem({
  row,
  today,
  onRestore,
  onPurge,
}: {
  row: Row;
  today: ISODate;
  onRestore: () => void;
  onPurge: () => void;
}) {
  const bundled = (row.kind === "task" && row.deletedWithProject) || (row.kind === "project" && row.deletedWithArea);
  const place = row.kind !== "area" && row.restoreTo ? placeName(row.restoreTo) : null;
  const icon = bundled ? CornerDownRight : { area: Layers, project: Folder, task: ListTodo }[row.kind];
  return (
    <ListItem
      itemKey={row.id}
      startContent={<Icon icon={icon} size="sm" color="tertiary" />}
      label={
        <Text
          weight={{ area: "semibold" as const, project: "medium" as const, task: undefined }[row.kind]}
          hasStrikethrough={row.done}
          color={row.done ? "secondary" : "primary"}
          maxLines={1}
        >
          {row.title}
        </Text>
      }
      description={trashMeta(row, today, bundled ? null : place)}
      endContent={
        <HStack gap={3} align="center">
          {row.kind === "task" && row.recurring && <RecurringMark />}
          <Button
            label="복원"
            variant="secondary"
            size="sm"
            tooltip={
              bundled
                ? `${row.kind === "project" ? "이 업무와 할 일만" : "이 할 일만"} ${place}에 복원합니다`
                : TRASHED_TOGETHER[row.kind] && `함께 지운 ${TRASHED_TOGETHER[row.kind]}도 복원합니다`
            }
            onClick={onRestore}
          />
          <Button
            label="영구 삭제"
            variant="destructive"
            size="sm"
            tooltip={TRASHED_TOGETHER[row.kind] && `함께 지운 ${TRASHED_TOGETHER[row.kind]}도 영구 삭제합니다`}
            onClick={onPurge}
          />
        </HStack>
      }
    />
  );
}
