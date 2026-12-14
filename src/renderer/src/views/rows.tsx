import { Button } from "@astryxdesign/core/Button";
import { CheckboxInput } from "@astryxdesign/core/CheckboxInput";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { ListItem } from "@astryxdesign/core/List";
import { Text } from "@astryxdesign/core/Text";
import { CornerDownRight, Folder, ListTodo } from "lucide-react";
import type { ISODate, ProjectRow, RestorePlace, Row, TaskRow } from "../../../shared/domain";
import {
  INBOX_LABEL,
  UNCLASSIFIED_LABEL,
  areaName,
  periodText,
  progressText,
  relativeDay,
  shortDate,
  tagsText,
} from "../app/format";
import { PriorityLabel, RecurringMark, RemainingLabel, StatusText } from "./common";

type TaskRowProps = {
  row: TaskRow;
  today: ISODate;
  showDate: boolean;
  showProject: boolean;
  showSlipped: boolean;
  /** 가운데 칸이 좁을 때: 이름이 먼저 자리를 갖게 줄 끝 라벨을 줄인다(우선순위는 아이콘만, 밀림은 날짜 없이, 남은 기간은 D-n만) */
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
  const meta = [
    showDate && row.scheduled ? relativeDay(row.scheduled, today) : null,
    row.time,
    place,
    tagsText(row.tags),
  ].filter(Boolean);
  return meta.length ? meta.join(" · ") : undefined;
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
          {showSlipped && row.slipped && row.scheduled && (
            <StatusText tone="error">{isCompact ? "밀림" : `밀림 · ${shortDate(row.scheduled)}`}</StatusText>
          )}
          {row.afterDue && <StatusText tone="warning">마감 뒤</StatusText>}
          {showProject && row.project && !row.done && (
            <RemainingLabel remaining={row.project.remaining} size="base" isShort={isCompact} />
          )}
        </HStack>
      }
    />
  );
}

type ProjectRowProps = {
  row: ProjectRow;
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
          {!row.done && <RemainingLabel remaining={row.remaining} size="base" isShort={isCompact} />}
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
  const bundled = row.kind === "task" && row.deletedWithProject;
  const place = row.restoreTo ? placeName(row.restoreTo) : null;
  const description =
    row.kind === "project"
      ? `업무 · ${place} · ${periodText(row)}`
      : taskMeta(row, today, { showDate: true, place: bundled ? null : place });
  const icon = row.kind === "project" ? Folder : bundled ? CornerDownRight : ListTodo;
  return (
    <ListItem
      itemKey={row.id}
      startContent={<Icon icon={icon} size="sm" color="tertiary" />}
      label={
        <Text
          weight={row.kind === "project" ? "medium" : undefined}
          hasStrikethrough={row.done}
          color={row.done ? "secondary" : "primary"}
          maxLines={1}
        >
          {row.title}
        </Text>
      }
      description={description}
      endContent={
        <HStack gap={3} align="center">
          {row.kind === "task" && row.recurring && <RecurringMark />}
          <Button
            label="복원"
            variant="secondary"
            size="sm"
            tooltip={
              row.kind === "project"
                ? "함께 지운 할 일도 복원합니다"
                : bundled
                  ? `이 할 일만 ${place}으로 복원합니다`
                  : undefined
            }
            onClick={onRestore}
          />
          <Button
            label="영구 삭제"
            variant="destructive"
            size="sm"
            tooltip={row.kind === "project" ? "함께 지운 할 일도 영구 삭제합니다" : undefined}
            onClick={onPurge}
          />
        </HStack>
      }
    />
  );
}
