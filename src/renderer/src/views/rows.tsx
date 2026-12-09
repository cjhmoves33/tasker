import { Badge } from '@astryxdesign/core/Badge'
import { CheckboxInput } from '@astryxdesign/core/CheckboxInput'
import { HStack } from '@astryxdesign/core/HStack'
import { ListItem } from '@astryxdesign/core/List'
import { StatusDot } from '@astryxdesign/core/StatusDot'
import { Text } from '@astryxdesign/core/Text'
import type { ISODate, ProjectRow, Remaining, TaskRow } from '../../../shared/domain'
import { relativeDay, remainingText, shortDate } from '../app/format'

/** 남은 기간 표시. 마감 초과는 빨강 점, D-3 이내는 노랑 점. */
export function RemainingLabel({ remaining, size = 'sm' }: { remaining: Remaining; size?: 'sm' | 'xsm' }) {
  return (
    <HStack gap={1} align="center">
      {remaining.state === 'overdue' && <StatusDot variant="error" label="마감 초과" />}
      {remaining.state === 'soon' && <StatusDot variant="warning" label="마감 임박" />}
      <Text size={size} weight={remaining.state === 'normal' ? 'normal' : 'semibold'} hasTabularNumbers textWrap="nowrap">
        {remainingText(remaining)}
      </Text>
    </HStack>
  )
}

type TaskRowProps = {
  row: TaskRow
  today: ISODate
  /** 날짜별로 묶인 범위에서는 날짜를 다시 쓰지 않는다 */
  showDate: boolean
  /** 업무 범위 안에서는 업무 이름과 D-n을 다시 쓰지 않는다 */
  showProject: boolean
  isSelected: boolean
  onSelect: () => void
  onToggle: () => void
}

export function TaskRowItem({ row, today, showDate, showProject, isSelected, onSelect, onToggle }: TaskRowProps) {
  const meta = [
    showDate && row.scheduled ? relativeDay(row.scheduled, today) : null,
    row.time,
    showProject ? row.project?.name : null,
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
        <HStack gap={1} align="center">
          {row.slipped && row.scheduled && <Badge variant="error" label={`밀림 · ${shortDate(row.scheduled)}`} />}
          {row.afterDue && <Badge variant="warning" label="마감 뒤" />}
          {showProject && row.project && !row.done && <RemainingLabel remaining={row.project.remaining} size="xsm" />}
        </HStack>
      }
    />
  )
}

type ProjectRowProps = { row: ProjectRow; isSelected: boolean; onSelect: () => void }

export function ProjectRowItem({ row, isSelected, onSelect }: ProjectRowProps) {
  const period = `${row.start ? `${shortDate(row.start)} ~ ` : ''}${shortDate(row.due)} 마감`
  return (
    <ListItem
      itemKey={row.id}
      isSelected={isSelected}
      onClick={onSelect}
      label={
        <Text weight="medium" hasStrikethrough={row.done} maxLines={1}>
          {row.title}
        </Text>
      }
      description={`${row.area?.name ?? '미분류'} · ${period}`}
      endContent={
        <HStack gap={3} align="center">
          {!row.done && <RemainingLabel remaining={row.remaining} />}
          <Text size="sm" color="secondary" hasTabularNumbers>
            {row.progress.done}/{row.progress.total}
          </Text>
        </HStack>
      }
    />
  )
}
