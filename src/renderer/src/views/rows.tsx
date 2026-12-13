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
  /** 날짜별로 묶인 범위에서는 날짜를 다시 쓰지 않는다 */
  showDate: boolean;
  /** 업무 범위 안에서는 업무 이름을 다시 쓰지 않는다 */
  showProjectName: boolean;
  /** 업무 범위 안에서는 업무의 D-n을 다시 쓰지 않는다. 범위 머리글에 있다 */
  showRemaining: boolean;
  /**
   * "밀림 · 원래 날짜" 라벨. 밀린 할 일 묶음에서 줄 설명에 원래 날짜를 쓸 때는 머리글("밀린 할 일")과 설명이 같은 것을 말하므로 뺀다.
   * 날짜를 쓰지 않는 범위(다음 7일)나 다른 범위에서는 붙인다
   */
  showSlipped: boolean;
  /** 가운데 칸이 좁을 때: 제목이 먼저 자리를 갖게 줄 끝 라벨을 줄인다(우선순위는 아이콘만, 밀림은 날짜 없이, 남은 기간은 D-n만) */
  isCompact: boolean;
  isSelected: boolean;
  onSelect: () => void;
  onToggle: () => void;
};

/**
 * 할 일 줄의 설명: 날짜 · 시각 · 자리(업무 이름, 휴지통에서는 복원하면 갈 자리) · 태그. 쓸 것이 없으면 undefined.
 * 날짜별로 묶인 범위에서는 날짜를(showDate), 업무 범위 안에서는 업무 이름을 다시 쓰지 않는다(place가 null).
 */
function taskMeta(
  row: TaskRow,
  today: ISODate,
  { showDate, place }: { showDate: boolean; place: string | null | undefined },
) {
  const meta = [
    showDate && row.scheduled ? relativeDay(row.scheduled, today) : null,
    row.time,
    place,
    // 붙은 태그 이름 (spec-v2 "화면에 보이는 것")
    row.tags.length ? tagsText(row.tags) : null,
  ].filter(Boolean);
  return meta.length ? meta.join(" · ") : undefined;
}

export function TaskRowItem({
  row,
  today,
  showDate,
  showProjectName,
  showRemaining,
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
      description={taskMeta(row, today, { showDate, place: showProjectName ? row.project?.name : null })}
      endContent={
        <HStack gap={3} align="center">
          {/* 완료한 할 일은 반복 규칙을 다음 할 일로 넘겨서 반복 표시가 붙지 않는다 */}
          {row.recurring && <RecurringMark />}
          {/* 완료한 할 일 줄에는 D-n처럼 우선순위도 붙이지 않는다 */}
          {!row.done && <PriorityLabel priority={row.priority} isIconOnly={isCompact} />}
          {showSlipped && row.slipped && row.scheduled && (
            <StatusText tone="error">{isCompact ? "밀림" : `밀림 · ${shortDate(row.scheduled)}`}</StatusText>
          )}
          {row.afterDue && <StatusText tone="warning">마감 뒤</StatusText>}
          {/* 명세 2장: D-n은 업무에 속한 할 일 줄에도 붙는다 */}
          {showRemaining && row.project && !row.done && (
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
      description={`${row.area?.name ?? UNCLASSIFIED_LABEL} · ${period}`}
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

/** 복원하면 갈 자리의 이름 */
const placeName = (place: RestorePlace) =>
  place.kind === "inbox" ? INBOX_LABEL : place.kind === "unclassified" ? UNCLASSIFIED_LABEL : place.name;

/**
 * 휴지통 범위의 줄 (spec-v2 "범위와 사이드바"). 체크하거나 열 수 없고, 복원하거나 영구 삭제만 한다.
 * 설명에는 복원하면 갈 자리(질의 결과의 restoreTo)를 쓴다.
 * 업무와 함께 지운 할 일은 바로 위 업무 줄에 묶여 들여 보이므로 설명에 자리를 쓰지 않고, 복원 버튼의 도움말로 알린다.
 */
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
          {/* 반복 할 일은 복원하면 반복도 돌아온다 */}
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
          {/* 확인창은 부르는 쪽이 띄운다(spec-v2: 영구 삭제와 휴지통 비우기만 확인창) */}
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
