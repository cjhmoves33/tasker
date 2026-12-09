import { IconButton } from '@astryxdesign/core/IconButton'
import { Icon } from '@astryxdesign/core/Icon'
import { HStack } from '@astryxdesign/core/HStack'
import { Layout, LayoutPanel } from '@astryxdesign/core/Layout'
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'
import { Spinner } from '@astryxdesign/core/Spinner'
import { VStack } from '@astryxdesign/core/VStack'
import { CalendarDays, ListChecks } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { DetailRef, Scope } from '../../../shared/domain'
import { CalendarView } from '../views/CalendarView'
import { ChecklistView } from '../views/ChecklistView'
import { DetailPanel } from '../views/DetailPanel'
import { SearchPalette } from '../views/SearchPalette'
import { Sidebar } from '../views/Sidebar'
import { useTasker } from './useTasker'

type View = 'checklist' | 'calendar'
type UiState = { view: View; scope: Scope; selected: DetailRef | null; hidden: string[] }

const DEFAULT_UI: UiState = { view: 'checklist', scope: { kind: 'today' }, selected: null, hidden: [] }

/** 개발·캡처용: ?state={...}로 첫 화면 상태를 줄 수 있다. */
function initialUi(): UiState {
  const raw = new URLSearchParams(location.search).get('state')
  if (!raw) return DEFAULT_UI
  try {
    return { ...DEFAULT_UI, ...(JSON.parse(raw) as Partial<UiState>) }
  } catch {
    return DEFAULT_UI
  }
}

export function App() {
  const { data, today, dispatch } = useTasker()
  const [ui, setUi] = useState<UiState>(initialUi)
  const [searchOpen, setSearchOpen] = useState(false)
  const quickAddRef = useRef<HTMLInputElement | null>(null)

  const setScope = (scope: Scope) =>
    setUi((u) => ({
      ...u,
      view: 'checklist',
      scope,
      // 업무를 열면 오른쪽에 업무 상세를 함께 보여준다.
      selected: scope.kind === 'project' ? { kind: 'project', id: scope.projectId } : null,
    }))
  const select = (selected: DetailRef | null) => setUi((u) => ({ ...u, selected }))

  // ⌘N: 빠른 추가, ⌘K: 검색
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.metaKey) return
      if (e.key === 'k') {
        e.preventDefault()
        setSearchOpen(true)
      }
      if (e.key === 'n') {
        e.preventDefault()
        setUi((u) => ({ ...u, view: 'checklist' }))
        setTimeout(() => quickAddRef.current?.focus(), 0)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  if (!data) {
    return (
      <VStack height="100vh" hAlign="center" vAlign="center">
        <Spinner label="불러오는 중" />
      </VStack>
    )
  }

  // 검색에서 고른 항목: 업무면 그 업무 범위로, 할 일이면 소속 업무(없으면 기본함) 범위로 간다.
  const pick = (ref: DetailRef) => {
    if (ref.kind === 'project') return setScope({ kind: 'project', projectId: ref.id })
    const task = data.tasks.find((t) => t.id === ref.id)
    setUi((u) => ({
      ...u,
      view: 'checklist',
      scope: task?.projectId ? { kind: 'project', projectId: task.projectId } : { kind: 'inbox' },
      selected: ref,
    }))
  }

  return (
    <VStack height="100vh">
      <Layout
        height="fill"
        start={
          <LayoutPanel width={272} hasDivider padding={3} label="사이드바">
            <VStack gap={4}>
              <HStack gap={2} align="center">
                <SegmentedControl label="보기 방식" size="sm" layout="fill" value={ui.view} onChange={(v) => setUi((u) => ({ ...u, view: v as View }))}>
                  <SegmentedControlItem value="checklist" label="체크리스트" icon={<Icon icon={ListChecks} size="sm" />} />
                  <SegmentedControlItem value="calendar" label="캘린더" icon={<Icon icon={CalendarDays} size="sm" />} />
                </SegmentedControl>
                <IconButton label="검색" tooltip="검색 (⌘K)" icon={<Icon icon="search" size="sm" />} variant="ghost" size="sm" onClick={() => setSearchOpen(true)} />
              </HStack>
              <Sidebar data={data} today={today} scope={ui.scope} onScope={setScope} dispatch={dispatch} />
            </VStack>
          </LayoutPanel>
        }
        content={
          ui.view === 'checklist' ? (
            <ChecklistView
              data={data}
              today={today}
              scope={ui.scope}
              selected={ui.selected}
              onSelect={select}
              onScope={setScope}
              dispatch={dispatch}
              quickAddRef={quickAddRef}
            />
          ) : (
            <CalendarView
              data={data}
              today={today}
              hidden={ui.hidden}
              onHidden={(hidden) => setUi((u) => ({ ...u, hidden }))}
              onSelect={select}
              dispatch={dispatch}
            />
          )
        }
        end={
          ui.selected ? (
            <LayoutPanel width={360} hasDivider padding={4} label="상세">
              <DetailPanel data={data} today={today} selected={ui.selected} dispatch={dispatch} onClose={() => select(null)} />
            </LayoutPanel>
          ) : undefined
        }
      />
      <SearchPalette data={data} today={today} isOpen={searchOpen} onOpenChange={setSearchOpen} onPick={pick} />
    </VStack>
  )
}
