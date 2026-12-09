import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { List, ListItem } from '@astryxdesign/core/List'
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { VStack } from '@astryxdesign/core/VStack'
import { CalendarRange, CheckCircle2, Flame, Folder, Inbox, Plus, Sun } from 'lucide-react'
import { useState } from 'react'
import { type Data, type ISODate, type ProjectNav, type Scope, sidebar } from '../../../shared/domain'
import { errorMessage } from '../app/format'
import type { Dispatch } from '../app/useTasker'
import { RemainingLabel } from './rows'

type Props = {
  data: Data
  today: ISODate
  scope: Scope
  onScope: (scope: Scope) => void
  dispatch: Dispatch
}

const same = (a: Scope, b: Scope) => JSON.stringify(a) === JSON.stringify(b)

function Count({ n }: { n: number }) {
  return n > 0 ? (
    <Text size="sm" color="secondary" hasTabularNumbers>
      {n}
    </Text>
  ) : null
}

export function Sidebar({ data, today, scope, onScope, dispatch }: Props) {
  const nav = sidebar(data, today)
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)

  const item = (target: Scope, label: string, icon: React.ComponentType, count?: number) => (
    <ListItem
      key={JSON.stringify(target)}
      label={label}
      startContent={<Icon icon={icon} size="sm" color="secondary" />}
      endContent={count !== undefined ? <Count n={count} /> : undefined}
      isSelected={same(scope, target)}
      onClick={() => onScope(target)}
    />
  )

  const projectItems = (projects: ProjectNav[]) =>
    projects.map((p) => (
      <ListItem
        key={p.id}
        label={<Text maxLines={1}>{p.name}</Text>}
        startContent={<Icon icon={Folder} size="xsm" color="tertiary" />}
        endContent={<RemainingLabel remaining={p.remaining} size="xsm" />}
        isSelected={same(scope, { kind: 'project', projectId: p.id })}
        onClick={() => onScope({ kind: 'project', projectId: p.id })}
      />
    ))

  const submitArea = () => {
    const code = dispatch({ type: 'area.create', name })
    if (code) return setError(errorMessage(code))
    setName('')
    setError(null)
    setAdding(false)
  }

  return (
    <VStack gap={4}>
      <List density="compact">
        {item({ kind: 'today' }, '오늘', Sun, nav.counts.today)}
        {item({ kind: 'next7' }, '다음 7일', CalendarRange, nav.counts.next7)}
        {item({ kind: 'deadlines' }, '마감 임박', Flame, nav.counts.deadlines)}
        {item({ kind: 'inbox' }, '기본함', Inbox, nav.counts.inbox)}
      </List>

      <VStack gap={1}>
        <HStack justify="between" align="center" paddingInline={2}>
          <Text type="label" color="secondary">
            리스트
          </Text>
          <IconButton label="리스트 추가" icon={<Icon icon={Plus} size="sm" />} variant="ghost" size="sm" onClick={() => setAdding(!adding)} />
        </HStack>
        {adding && (
          <VStack gap={1} paddingInline={2}>
            <TextInput
              label="새 리스트 이름"
              isLabelHidden
              size="sm"
              placeholder="새 리스트 이름 (예: 샵바이)"
              value={name}
              onChange={setName}
              onEnter={submitArea}
              hasAutoFocus
            />
            {error && (
              <Text size="xsm" color="secondary">
                {error}
              </Text>
            )}
          </VStack>
        )}
        <List density="compact">
          {nav.areas.map((a) => [
            <ListItem
              key={a.id}
              label={<Text weight="semibold">{a.name}</Text>}
              endContent={<Count n={a.projects.length} />}
              isSelected={same(scope, { kind: 'area', areaId: a.id })}
              onClick={() => onScope({ kind: 'area', areaId: a.id })}
            />,
            ...projectItems(a.projects),
          ])}
          <ListItem
            key="unclassified"
            label={<Text weight="semibold">미분류</Text>}
            endContent={<Count n={nav.unclassified.length} />}
            isSelected={same(scope, { kind: 'unclassified' })}
            onClick={() => onScope({ kind: 'unclassified' })}
          />
          {projectItems(nav.unclassified)}
        </List>
      </VStack>

      <List density="compact">{item({ kind: 'completed' }, '완료 목록', CheckCircle2)}</List>
    </VStack>
  )
}
