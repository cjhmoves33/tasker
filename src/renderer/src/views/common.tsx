import { AlertDialog } from '@astryxdesign/core/AlertDialog'
import { HStack } from '@astryxdesign/core/HStack'
import { StatusDot } from '@astryxdesign/core/StatusDot'
import { Text } from '@astryxdesign/core/Text'
import { type ReactNode, useState } from 'react'
import type { Remaining } from '../../../shared/domain'
import { remainingText } from '../app/format'
import type { Dispatch } from '../app/useTasker'

type Tone = 'error' | 'warning' | 'success'

const TONE_COLOR: Record<Tone, string> = {
  error: 'var(--color-text-error)',
  warning: 'var(--color-text-warning)',
  success: 'var(--color-text-success)',
}

/** 상태 하나를 점과 글자로 보여준다. Badge는 개수 전용이라 상태 표시에 쓰지 않는다(AGENTS.md). */
export function StatusText({ tone, children, size = 'sm' }: { tone: Tone; children: string; size?: 'sm' | 'xsm' }) {
  return (
    <HStack gap={1} align="center" style={{ color: TONE_COLOR[tone] }}>
      <StatusDot variant={tone} label={children} />
      <Text size={size} color="inherit" weight="medium" textWrap="nowrap">
        {children}
      </Text>
    </HStack>
  )
}

export function ErrorText({ text }: { text: string | null }) {
  return text ? (
    <Text size="sm" color="inherit" style={{ color: TONE_COLOR.error }}>
      {text}
    </Text>
  ) : null
}

/** 남은 기간: 마감 초과는 빨강, D-3 이내는 노랑 (명세 2장) */
export function RemainingLabel({ remaining, size = 'sm' }: { remaining: Remaining; size?: 'sm' | 'xsm' }) {
  if (remaining.state === 'overdue') return <StatusText tone="error" size={size}>{remainingText(remaining)}</StatusText>
  if (remaining.state === 'soon') return <StatusText tone="warning" size={size}>{remainingText(remaining)}</StatusText>
  return (
    <Text size={size} color="secondary" hasTabularNumbers textWrap="nowrap">
      {remainingText(remaining)}
    </Text>
  )
}

/**
 * 업무 완료 (명세 4.3): 남은 할 일이 있으면 "남은 할 일 n개도 완료 처리할까요?"를 묻고,
 * 확인하면 업무와 남은 할 일을 함께 완료한다. 취소하면 아무것도 바꾸지 않는다.
 * 완료된 업무를 다시 누르면 되돌린다.
 */
export function useProjectCompletion(dispatch: Dispatch): {
  toggle: (project: { id: string; done: boolean; openTasks: number }) => void
  dialog: ReactNode
} {
  const [pending, setPending] = useState<{ id: string; openTasks: number } | null>(null)
  const toggle = (p: { id: string; done: boolean; openTasks: number }) => {
    if (p.done) dispatch({ type: 'project.reopen', id: p.id })
    else if (p.openTasks > 0) setPending({ id: p.id, openTasks: p.openTasks })
    else dispatch({ type: 'project.complete', id: p.id })
  }
  const dialog = (
    <AlertDialog
      isOpen={pending !== null}
      onOpenChange={(open) => !open && setPending(null)}
      title={`남은 할 일 ${pending?.openTasks ?? 0}개도 완료 처리할까요?`}
      description="확인하면 업무와 남은 할 일을 함께 완료합니다. 취소하면 아무것도 바뀌지 않습니다."
      actionLabel="완료 처리"
      actionVariant="primary"
      cancelLabel="취소"
      onAction={() => {
        if (pending) dispatch({ type: 'project.complete', id: pending.id })
        setPending(null)
      }}
    />
  )
  return { toggle, dialog }
}
