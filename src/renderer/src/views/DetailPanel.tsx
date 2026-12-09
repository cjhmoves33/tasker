import { AlertDialog } from '@astryxdesign/core/AlertDialog'
import { Button } from '@astryxdesign/core/Button'
import { CheckboxInput } from '@astryxdesign/core/CheckboxInput'
import { DateInput } from '@astryxdesign/core/DateInput'
import { Divider } from '@astryxdesign/core/Divider'
import { HStack } from '@astryxdesign/core/HStack'
import { Markdown } from '@astryxdesign/core/Markdown'
import { ProgressBar } from '@astryxdesign/core/ProgressBar'
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'
import { Selector } from '@astryxdesign/core/Selector'
import { StackItem } from '@astryxdesign/core/Stack'
import { Text } from '@astryxdesign/core/Text'
import { TextArea } from '@astryxdesign/core/TextArea'
import { TextInput } from '@astryxdesign/core/TextInput'
import { TimeInput } from '@astryxdesign/core/TimeInput'
import { VStack } from '@astryxdesign/core/VStack'
import { useEffect, useState } from 'react'
import { type Command, type Data, type Detail, type DetailRef, type ISODate, detail } from '../../../shared/domain'
import { asDate, asTime, errorMessage, shortDate } from '../app/format'
import type { Dispatch } from '../app/useTasker'
import { ErrorText, RemainingLabel, StatusText, useProjectCompletion } from './common'

type ProjectPatch = Extract<Command, { type: 'project.update' }>['patch']
type TaskPatch = Extract<Command, { type: 'task.update' }>['patch']

type Props = {
  data: Data
  today: ISODate
  selected: DetailRef
  dispatch: Dispatch
  onClose: () => void
}

const INBOX = '__inbox'
const NO_AREA = '__none'

export function DetailPanel({ data, today, selected, dispatch, onClose }: Props) {
  const d = detail(data, selected, today)
  if (!d) return null
  return d.kind === 'project' ? (
    <ProjectDetail key={d.project.id} d={d} data={data} dispatch={dispatch} onClose={onClose} />
  ) : (
    <TaskDetail key={d.task.id} d={d} dispatch={dispatch} onClose={onClose} />
  )
}

/** 입력 중에는 로컬 값만 바꾸고, 포커스를 잃거나 Enter를 누를 때 저장한다. */
function useDraft(value: string, commit: (v: string) => string | null) {
  const [draft, setDraft] = useState(value)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => setDraft(value), [value])
  const save = () => {
    if (draft === value) return
    const e = commit(draft)
    setError(e)
    if (e) setDraft(value)
  }
  return { draft, setDraft, save, error }
}

function MemoEditor({ memo, onCommit }: { memo: string; onCommit: (v: string) => void }) {
  const [mode, setMode] = useState(memo ? 'view' : 'edit')
  const { draft, setDraft, save } = useDraft(memo, (v) => {
    onCommit(v)
    return null
  })
  return (
    <VStack gap={2}>
      <HStack justify="between" align="center">
        <Text type="label" color="secondary">
          메모
        </Text>
        <SegmentedControl
          label="메모 보기 방식"
          size="sm"
          value={mode}
          onChange={(m) => {
            save()
            setMode(m)
          }}
        >
          <SegmentedControlItem value="edit" label="편집" />
          <SegmentedControlItem value="view" label="보기" />
        </SegmentedControl>
      </HStack>
      {mode === 'edit' ? (
        <TextArea label="메모" isLabelHidden rows={10} placeholder="마크다운으로 적을 수 있습니다." value={draft} onChange={setDraft} onBlur={save} />
      ) : draft.trim() ? (
        <Markdown
          density="compact"
          contentWidth="100%"
          // 메모 속 링크는 앱 창에서 열지 않고 외부 브라우저로 넘긴다(main의 window open 처리 → shell.openExternal)
          onLinkClick={(href) => {
            window.open(href, '_blank', 'noopener')
            return false
          }}
        >
          {draft}
        </Markdown>
      ) : (
        <Text color="placeholder">메모가 없습니다.</Text>
      )}
    </VStack>
  )
}

function ProjectDetail({ d, data, dispatch, onClose }: { d: Extract<Detail, { kind: 'project' }>; data: Data; dispatch: Dispatch; onClose: () => void }) {
  const { project, row } = d
  const update = (patch: ProjectPatch) => {
    const code = dispatch({ type: 'project.update', id: project.id, patch })
    return code ? errorMessage(code) : null
  }
  const name = useDraft(project.name, (v) => update({ name: v }))
  const [dateError, setDateError] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const completion = useProjectCompletion(dispatch)
  const toggleDone = () => completion.toggle({ id: project.id, done: row.done, openTasks: row.progress.total - row.progress.done })

  return (
    <VStack gap={5}>
      <VStack gap={2}>
        <Text type="label" color="secondary">
          업무
        </Text>
        <TextInput label="업무 이름" isLabelHidden value={name.draft} onChange={name.setDraft} onBlur={name.save} onEnter={name.save} />
        <ErrorText text={name.error} />
      </VStack>

      {project.completedAt ? (
        <StatusText tone="success">{`${shortDate(project.completedAt.slice(0, 10))} 완료`}</StatusText>
      ) : (
        <VStack gap={2}>
          <RemainingLabel remaining={row.remaining} />
          <ProgressBar
            label="진행률"
            value={row.progress.done}
            max={Math.max(row.progress.total, 1)}
            hasValueLabel
            formatValueLabel={() => `${row.progress.done}/${row.progress.total}`}
            variant={row.remaining.state === 'overdue' ? 'error' : row.remaining.state === 'soon' ? 'warning' : 'accent'}
          />
        </VStack>
      )}

      <VStack gap={3}>
        <Selector
          label="리스트"
          value={project.areaId ?? NO_AREA}
          options={[{ value: NO_AREA, label: '미분류' }, ...data.areas.map((a) => ({ value: a.id, label: a.name }))]}
          onChange={(v) => update({ areaId: v === NO_AREA || v === null ? null : v })}
        />
        <DateInput label="시작일" value={asDate(project.start)} placeholder="없음" onChange={(v) => setDateError(update({ start: v ?? null }))} />
        <DateInput
          label="마감"
          value={asDate(project.due)}
          onChange={(v) => setDateError(v ? update({ due: v }) : errorMessage('due-required'))}
        />
        <ErrorText text={dateError} />
      </VStack>

      <Divider />
      <MemoEditor memo={project.memo} onCommit={(memo) => update({ memo })} />
      <Divider />

      <HStack gap={2} justify="between">
        <Button label={row.done ? '완료 되돌리기' : '업무 완료'} variant={row.done ? 'secondary' : 'primary'} onClick={toggleDone} />
        <Button label="삭제" variant="destructive" onClick={() => setConfirmDelete(true)} />
      </HStack>

      {completion.dialog}
      <AlertDialog
        isOpen={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={`'${project.name}' 업무를 삭제할까요?`}
        description={`이 업무의 할 일 ${row.progress.total}개도 함께 삭제됩니다. 되돌릴 수 없습니다.`}
        actionLabel="삭제"
        cancelLabel="취소"
        onAction={() => {
          dispatch({ type: 'project.delete', id: project.id })
          setConfirmDelete(false)
          onClose()
        }}
      />
    </VStack>
  )
}

function TaskDetail({ d, dispatch, onClose }: { d: Extract<Detail, { kind: 'task' }>; dispatch: Dispatch; onClose: () => void }) {
  const { task, row, projectOptions } = d
  const update = (patch: TaskPatch) => {
    const code = dispatch({ type: 'task.update', id: task.id, patch })
    return code ? errorMessage(code) : null
  }
  const title = useDraft(task.title, (v) => update({ title: v }))
  const [confirmDelete, setConfirmDelete] = useState(false)

  return (
    <VStack gap={5}>
      <VStack gap={2}>
        <Text type="label" color="secondary">
          할 일
        </Text>
        <HStack gap={2} align="center">
          <CheckboxInput label="완료" isLabelHidden value={row.done} onChange={() => dispatch({ type: 'task.toggle', id: task.id })} />
          <StackItem size="fill">
            <TextInput label="할 일 제목" isLabelHidden width="100%" value={title.draft} onChange={title.setDraft} onBlur={title.save} onEnter={title.save} />
          </StackItem>
        </HStack>
        <ErrorText text={title.error} />
      </VStack>

      {(row.slipped || row.afterDue || row.project) && (
        <HStack gap={3} align="center">
          {row.project && <RemainingLabel remaining={row.project.remaining} />}
          {row.slipped && <StatusText tone="error">밀린 할 일</StatusText>}
          {row.afterDue && <StatusText tone="warning">업무 마감 뒤에 예정됨</StatusText>}
        </HStack>
      )}

      <VStack gap={3}>
        <Selector
          label="업무"
          value={task.projectId ?? INBOX}
          hasSearch
          options={[
            { value: INBOX, label: '기본함 (업무 없음)' },
            ...projectOptions.map((p) => ({ value: p.id, label: p.name, description: `${shortDate(p.due)} 마감` })),
          ]}
          onChange={(v) => update({ projectId: v === INBOX || v === null ? null : v })}
        />
        <DateInput label="예정일" value={asDate(task.scheduled)} placeholder="없음" onChange={(v) => update({ scheduled: v ?? null })} />
        <TimeInput
          label="시각"
          placeholder="없음"
          value={asTime(task.time)}
          hasClear
          isDisabled={!task.scheduled}
          hourFormat="24h"
          onChange={(v) => update({ time: v ? v.slice(0, 5) : null })}
        />
      </VStack>

      <Divider />
      <MemoEditor memo={task.memo} onCommit={(memo) => update({ memo })} />
      <Divider />

      <HStack justify="end">
        <Button label="삭제" variant="destructive" onClick={() => setConfirmDelete(true)} />
      </HStack>
      <AlertDialog
        isOpen={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={`'${task.title}' 할 일을 삭제할까요?`}
        description="되돌릴 수 없습니다."
        actionLabel="삭제"
        cancelLabel="취소"
        onAction={() => {
          dispatch({ type: 'task.delete', id: task.id })
          setConfirmDelete(false)
          onClose()
        }}
      />
    </VStack>
  )
}
