import { CheckboxInput } from '@astryxdesign/core/CheckboxInput'
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { ListItem } from '@astryxdesign/core/List'
import { Text } from '@astryxdesign/core/Text'
import { Repeat } from 'lucide-react'
import type { ISODate, ProjectRow, TaskRow } from '../../../shared/domain'
import { UNCLASSIFIED_LABEL, progressText, relativeDay, shortDate, tagsText } from '../app/format'
import { PriorityLabel, RemainingLabel, StatusText } from './common'

type TaskRowProps = {
  row: TaskRow
  today: ISODate
  /** 날짜별로 묶인 범위에서는 날짜를 다시 쓰지 않는다 */
  showDate: boolean
  /** 업무 범위 안에서는 업무 이름을 다시 쓰지 않는다 */
  showProjectName: boolean
  isSelected: boolean
  onSelect: () => void
  onToggle: () => void
}

export function TaskRowItem({ row, today, showDate, showProjectName, isSelected, onSelect, onToggle }: TaskRowProps) {
  const meta = [
    showDate && row.scheduled ? relativeDay(row.scheduled, today) : null,
    row.time,
    showProjectName ? row.project?.name : null,
    // 붙은 태그 이름 (spec-v2 "화면에 보이는 것")
    row.tags.length ? tagsText(row.tags) : null,
  ].filter(Boolean)
  return (
    <ListItem
      itemKey={row.id}
      isSelected={isSelected}
      onClick={onSelect}
      startContent={<CheckboxInput size="sm" isLabelHidden label={`${row.title} 완료`} value={row.done} onChange={onToggle} />}
      label={
        <Text hasStrikethrough={row.done} color={row.done ? 'disabled' : 'primary'} maxLines={1}>
          {row.title}
        </Text>
      }
      description={meta.length ? meta.join(' · ') : undefined}
      endContent={
        <HStack gap={3} align="center">
          {/* 반복 표시 (spec-v2 "화면에 보이는 것"). 완료한 할 일은 반복 규칙을 다음 할 일로 넘겨서 붙지 않는다 */}
          {row.recurring && <Icon icon={Repeat} size="xsm" color="secondary" label="반복 할 일" />}
          {/* 완료한 할 일 줄에는 D-n처럼 우선순위도 붙이지 않는다 */}
          {!row.done && <PriorityLabel priority={row.priority} size="xsm" />}
          {row.slipped && row.scheduled && <StatusText tone="error">{`밀림 · ${shortDate(row.scheduled)}`}</StatusText>}
          {row.afterDue && <StatusText tone="warning">마감 뒤</StatusText>}
          {/* 명세 2장: D-n은 업무에 속한 할 일 줄에도 붙는다 */}
          {row.project && !row.done && <RemainingLabel remaining={row.project.remaining} size="xsm" />}
        </HStack>
      }
    />
  )
}

type ProjectRowProps = { row: ProjectRow; isSelected: boolean; onSelect: () => void; onToggle: () => void }

export function ProjectRowItem({ row, isSelected, onSelect, onToggle }: ProjectRowProps) {
  const period = `${row.start ? `${shortDate(row.start)} ~ ` : ''}${shortDate(row.due)} 마감`
  return (
    <ListItem
      itemKey={row.id}
      isSelected={isSelected}
      onClick={onSelect}
      startContent={<CheckboxInput size="sm" isLabelHidden label={`${row.title} 업무 완료`} value={row.done} onChange={onToggle} />}
      label={
        <Text weight="medium" hasStrikethrough={row.done} color={row.done ? 'disabled' : 'primary'} maxLines={1}>
          {row.title}
        </Text>
      }
      description={`${row.area?.name ?? UNCLASSIFIED_LABEL} · ${period}`}
      endContent={
        <HStack gap={3} align="center">
          {!row.done && <RemainingLabel remaining={row.remaining} />}
          <Text size="sm" color="secondary" hasTabularNumbers>
            {progressText(row.progress)}
          </Text>
        </HStack>
      }
    />
  )
}
