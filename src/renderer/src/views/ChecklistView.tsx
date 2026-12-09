import { AlertDialog } from '@astryxdesign/core/AlertDialog'
import { Button } from '@astryxdesign/core/Button'
import { DateInput } from '@astryxdesign/core/DateInput'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { Heading } from '@astryxdesign/core/Heading'
import { HStack } from '@astryxdesign/core/HStack'
import { Layout, LayoutContent, LayoutHeader } from '@astryxdesign/core/Layout'
import { List } from '@astryxdesign/core/List'
import { StackItem } from '@astryxdesign/core/Stack'
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { VStack } from '@astryxdesign/core/VStack'
import { type RefObject, useState } from 'react'
import {
  type Data,
  type DetailRef,
  type ISODate,
  type QuickAddSpec,
  type Scope,
  detail,
  scopeView,
} from '../../../shared/domain'
import { asDate, errorMessage, groupTitle, remainingText, scopeTitle } from '../app/format'
import type { Dispatch } from '../app/useTasker'
import { ErrorText, useProjectCompletion } from './common'
import { ProjectRowItem, TaskRowItem } from './rows'

type Props = {
  data: Data
  today: ISODate
  scope: Scope
  selected: DetailRef | null
  onSelect: (ref: DetailRef) => void
  onScope: (scope: Scope) => void
  dispatch: Dispatch
  quickAddRef: RefObject<HTMLInputElement | null>
}

export function ChecklistView({ data, today, scope, selected, onSelect, onScope, dispatch, quickAddRef }: Props) {
  const view = scopeView(data, scope, today)
  const isSel = (ref: DetailRef) => selected?.kind === ref.kind && selected.id === ref.id
  const dateGrouped = scope.kind === 'next7'
  const completion = useProjectCompletion(dispatch)

  return (
    <Layout
      height="fill"
      header={
        <LayoutHeader hasDivider padding={4}>
          {/* 범위가 바뀌면 이름 바꾸기·삭제 상태를 새로 시작한다(다른 리스트로 번지지 않게) */}
          <ScopeHeader key={JSON.stringify(scope)} data={data} today={today} scope={scope} dispatch={dispatch} onScope={onScope} />
        </LayoutHeader>
      }
      content={
        <LayoutContent padding={4}>
          <VStack gap={5}>
            {view.quickAdd && <QuickAdd key={JSON.stringify(scope)} scope={scope} spec={view.quickAdd} dispatch={dispatch} inputRef={quickAddRef} />}
            {view.groups.length === 0 && (
              <EmptyState title="비어 있습니다" description={view.quickAdd ? '위 입력창으로 추가해 보세요.' : undefined} isCompact />
            )}
            {view.groups.map((g) => (
              <VStack key={`${g.kind}-${g.date ?? ''}`} gap={1}>
                <Text type="label" color={g.kind === 'slipped' || g.kind === 'overdue' ? 'accent' : 'secondary'}>
                  {groupTitle(g, today)} · {g.rows.length}
                </Text>
                <List density="compact" hasDividers>
                  {g.rows.map((row) =>
                    row.kind === 'task' ? (
                      <TaskRowItem
                        key={row.id}
                        row={row}
                        today={today}
                        showDate={!dateGrouped && g.kind !== 'scheduled'}
                        showProjectName={scope.kind !== 'project'}
                        isSelected={isSel({ kind: 'task', id: row.id })}
                        onSelect={() => onSelect({ kind: 'task', id: row.id })}
                        onToggle={() => dispatch({ type: 'task.toggle', id: row.id })}
                      />
                    ) : (
                      <ProjectRowItem
                        key={row.id}
                        row={row}
                        isSelected={isSel({ kind: 'project', id: row.id })}
                        onSelect={() => onScope({ kind: 'project', projectId: row.id })}
                        onToggle={() =>
                          completion.toggle({ id: row.id, done: row.done, openTasks: row.progress.total - row.progress.done })
                        }
                      />
                    ),
                  )}
                </List>
              </VStack>
            ))}
          </VStack>
          {completion.dialog}
        </LayoutContent>
      }
    />
  )
}

function ScopeHeader({ data, today, scope, dispatch, onScope }: { data: Data; today: ISODate; scope: Scope; dispatch: Dispatch; onScope: (s: Scope) => void }) {
  const [renaming, setRenaming] = useState(false)
  const [name, setName] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const title = scopeTitle(scope, data)

  if (scope.kind === 'area') {
    const count = data.projects.filter((p) => p.areaId === scope.areaId).length
    return (
      <HStack justify="between" align="center" gap={3}>
        {renaming ? (
          <TextInput
            label="리스트 이름"
            isLabelHidden
            value={name}
            onChange={setName}
            onEnter={() => {
              if (!dispatch({ type: 'area.rename', id: scope.areaId, name })) setRenaming(false)
            }}
            hasAutoFocus
          />
        ) : (
          <Heading level={3}>{title}</Heading>
        )}
        <HStack gap={2}>
          <Button
            label={renaming ? '취소' : '이름 바꾸기'}
            variant="ghost"
            size="sm"
            onClick={() => {
              setName(title)
              setRenaming(!renaming)
            }}
          />
          <Button label="리스트 삭제" variant="ghost" size="sm" onClick={() => setConfirmDelete(true)} />
        </HStack>
        <AlertDialog
          isOpen={confirmDelete}
          onOpenChange={setConfirmDelete}
          title={`'${title}' 리스트를 삭제할까요?`}
          description={`리스트만 삭제됩니다. 이 리스트의 업무 ${count}개는 미분류로 옮겨 갑니다.`}
          actionLabel="삭제"
          cancelLabel="취소"
          onAction={() => {
            dispatch({ type: 'area.delete', id: scope.areaId })
            setConfirmDelete(false)
            onScope({ kind: 'unclassified' })
          }}
        />
      </HStack>
    )
  }

  if (scope.kind === 'project') {
    const d = detail(data, { kind: 'project', id: scope.projectId }, today)
    if (d?.kind !== 'project') return <Heading level={3}>{title}</Heading>
    const { row } = d
    return (
      <VStack gap={1}>
        <Heading level={3}>{title}</Heading>
        <Text size="sm" color="secondary">
          {row.area?.name ?? '미분류'} · {row.done ? '완료됨' : remainingText(row.remaining)} · 진행 {row.progress.done}/
          {row.progress.total}
        </Text>
      </VStack>
    )
  }

  return <Heading level={3}>{title}</Heading>
}


function QuickAdd({ scope, spec, dispatch, inputRef }: { scope: Scope; spec: QuickAddSpec; dispatch: Dispatch; inputRef: RefObject<HTMLInputElement | null> }) {
  const [title, setTitle] = useState('')
  const [due, setDue] = useState<string | undefined>(undefined)
  const [error, setError] = useState<string | null>(null)
  const what = spec.creates === 'task' ? '할 일' : '업무'

  const submit = () => {
    if (!title.trim()) return
    const code = dispatch({ type: 'quickAdd', scope, title, due })
    if (code) return setError(errorMessage(code))
    setTitle('')
    setError(null)
  }

  return (
    <VStack gap={1}>
      <HStack gap={2} align="end">
        <StackItem size="fill">
        <TextInput
          ref={inputRef}
          label={`${what} 추가`}
          isLabelHidden
          width="100%"
          placeholder={`${what} 추가 (⌘N)${spec.needsDue ? ' · 마감을 함께 고르세요' : ''}`}
          value={title}
          onChange={setTitle}
          onEnter={submit}
        />
        </StackItem>
        {spec.needsDue && <DateInput label="마감" isLabelHidden placeholder="마감" value={asDate(due)} onChange={setDue} />}
        <Button label="추가" variant="secondary" onClick={submit} />
      </HStack>
      <ErrorText text={error} />
    </VStack>
  )
}
