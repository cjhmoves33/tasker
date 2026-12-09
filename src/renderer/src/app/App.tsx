import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { Layout, LayoutPanel } from '@astryxdesign/core/Layout'
import { Spinner } from '@astryxdesign/core/Spinner'
import { VStack } from '@astryxdesign/core/VStack'
import { CalendarDays, ListChecks } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { type CalendarFilterKey, type DetailRef, type Scope, resolveScope } from '../../../shared/domain'
import { CalendarFilters, CalendarView } from '../views/CalendarView'
import { ChecklistView } from '../views/ChecklistView'
import { DetailPanel } from '../views/DetailPanel'
import { SearchPalette } from '../views/SearchPalette'
import { Sidebar } from '../views/Sidebar'
import { useTasker } from './useTasker'

type View = 'checklist' | 'calendar'
type UiState = { view: View; scope: Scope; selected: DetailRef | null; hidden: CalendarFilterKey[] }

const DEFAULT_UI: UiState = { view: 'checklist', scope: { kind: 'today' }, selected: null, hidden: [] }

/** 개발·캡처용: main이 TASKER_STATE를 ?state=로 넘기면 첫 화면 상태로 쓴다(패키지 앱에서는 넘기지 않는다). */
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
  const { data, today, dispatch, problem, retrySave } = useTasker()
  const [ui, setUi] = useState<UiState>(initialUi)
  const [searchOpen, setSearchOpen] = useState(false)
  const quickAddRef = useRef<HTMLInputElement | null>(null)

  const setView = (view: View) => setUi((u) => ({ ...u, view }))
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
        setView('checklist')
        setTimeout(() => quickAddRef.current?.focus(), 0)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  if (!data) {
    return (
      <VStack height="100vh" hAlign="center" vAlign="center">
        {problem?.kind === 'load' ? (
          <EmptyState
            title="데이터를 불러오지 못했습니다"
            description={problem.message}
            actions={<Button label="다시 시도" variant="primary" onClick={() => location.reload()} />}
          />
        ) : (
          <Spinner label="불러오는 중" />
        )}
      </VStack>
    )
  }

  // 지워진 리스트·업무를 보고 있었다면 오늘 범위로 돌아간다.
  const scope = resolveScope(data, ui.scope)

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

  const railButton = (view: View, label: string, icon: React.ComponentType) => (
    <IconButton
      label={label}
      tooltip={label}
      icon={<Icon icon={icon} />}
      variant={ui.view === view ? 'secondary' : 'ghost'}
      onClick={() => setView(view)}
    />
  )

  return (
    <VStack height="100vh">
      {problem?.kind === 'save' && (
        <Banner
          status="error"
          container="section"
          title="저장하지 못했습니다. 지금 바꾼 내용은 앱을 닫으면 사라질 수 있습니다."
          description={problem.message}
          endContent={<Button label="다시 저장" size="sm" onClick={retrySave} />}
        />
      )}
      {/* 명세 3장: 왼쪽 세로 막대에서 체크리스트 뷰 · 캘린더 뷰 · 검색을 오간다 */}
      <Layout
        height="fill"
        start={
          <LayoutPanel width={56} hasDivider padding={2} label="화면 전환">
            <VStack gap={2} hAlign="center">
              {railButton('checklist', '체크리스트', ListChecks)}
              {railButton('calendar', '캘린더', CalendarDays)}
              <IconButton label="검색 (⌘K)" tooltip="검색 (⌘K)" icon={<Icon icon="search" />} variant="ghost" onClick={() => setSearchOpen(true)} />
            </VStack>
          </LayoutPanel>
        }
        content={
          <Layout
            height="fill"
            start={
              <LayoutPanel width={272} hasDivider padding={3} label={ui.view === 'checklist' ? '범위' : '걸러 보기'}>
                {ui.view === 'checklist' ? (
                  <Sidebar data={data} today={today} scope={scope} onScope={setScope} dispatch={dispatch} />
                ) : (
                  <CalendarFilters data={data} hidden={ui.hidden} onHidden={(hidden) => setUi((u) => ({ ...u, hidden }))} />
                )}
              </LayoutPanel>
            }
            content={
              ui.view === 'checklist' ? (
                <ChecklistView
                  data={data}
                  today={today}
                  scope={scope}
                  selected={ui.selected}
                  onSelect={select}
                  onScope={setScope}
                  dispatch={dispatch}
                  quickAddRef={quickAddRef}
                />
              ) : (
                <CalendarView data={data} today={today} hidden={ui.hidden} onSelect={select} dispatch={dispatch} />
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
        }
      />
      <SearchPalette data={data} today={today} isOpen={searchOpen} onOpenChange={setSearchOpen} onPick={pick} />
    </VStack>
  )
}
