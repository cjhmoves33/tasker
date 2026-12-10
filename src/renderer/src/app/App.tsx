import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { useHotkeys } from '@astryxdesign/core/hooks'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { Layout, LayoutPanel } from '@astryxdesign/core/Layout'
import { Spinner } from '@astryxdesign/core/Spinner'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import { CalendarDays, ListChecks, Settings } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { type CalendarFilterKey, type DetailRef, type Scope, detail, homeScopeOf, nextTaskOf, resolveScope } from '../../../shared/domain'
import { CalendarFilters, type CalendarPeriod, CalendarView } from '../views/CalendarView'
import { ChecklistView } from '../views/ChecklistView'
import { DetailPanel } from '../views/DetailPanel'
import { SearchPalette } from '../views/SearchPalette'
import { SettingsDialog } from '../views/SettingsDialog'
import { Sidebar } from '../views/Sidebar'
import { KOREAN_HOLIDAYS } from './holidays'
import { type Dispatch, useTasker } from './useTasker'
import { loadCalendarPeriod, saveCalendarPeriod } from './uiPrefs'
import { useTrash } from './useTrash'
import { useUndoRedo } from './useUndoRedo'

type View = 'checklist' | 'calendar'
type UiState = { view: View; scope: Scope; selected: DetailRef | null; hidden: CalendarFilterKey[]; calendarPeriod: CalendarPeriod }

const DEFAULT_UI: Omit<UiState, 'calendarPeriod'> = { view: 'checklist', scope: { kind: 'today' }, selected: null, hidden: [] }

/** 개발·캡처용: main이 TASKER_STATE를 ?state=로 넘기면 첫 화면 상태로 쓴다(패키지 앱에서는 넘기지 않는다). */
function initialUi(): UiState {
  // 캘린더의 월·주·일 뷰는 마지막에 본 것으로 시작한다(화면 설정, app/uiPrefs)
  const base: UiState = { ...DEFAULT_UI, calendarPeriod: loadCalendarPeriod() }
  const raw = new URLSearchParams(location.search).get('state')
  if (!raw) return base
  try {
    return { ...base, ...(JSON.parse(raw) as Partial<UiState>) }
  } catch {
    return base
  }
}

/** 저장·불러오기 실패의 원인(시스템이 준 원문). 고치는 법 아래에 작게 둔다. 배너 안에서는 배너 글자색을 물려받는다 */
function CauseText({ message, color = 'secondary' }: { message: string; color?: 'secondary' | 'inherit' }) {
  return (
    <Text size="xsm" color={color}>
      원인: {message}
    </Text>
  )
}

export function App() {
  const { data, today, dispatch, undo, redo, current, problem, retrySave } = useTasker()
  const [ui, setUi] = useState<UiState>(initialUi)
  const [searchOpen, setSearchOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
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
  const setCalendarPeriod = (calendarPeriod: CalendarPeriod) => {
    saveCalendarPeriod(calendarPeriod)
    setUi((u) => ({ ...u, calendarPeriod }))
  }
  // 검색과 설정은 대화상자라 겹쳐 띄우지 않는다
  const openSearch = () => {
    setSettingsOpen(false)
    setSearchOpen(true)
  }
  const openSettings = () => {
    setSearchOpen(false)
    setSettingsOpen(true)
  }

  // 앱 메뉴 "설정…"(⌘,): main이 알리면 설정 화면을 띄운다. 새 창은 만들지 않는다
  useEffect(() => window.tasker.onOpenSettings(openSettings), [])

  // ⌘K: 검색, ⌘N: 빠른 추가 (입력 중에도 동작)
  useHotkeys([
    {
      keys: 'mod+k',
      allowInInputs: true,
      onPress: (e) => {
        e.preventDefault()
        openSearch()
      },
    },
    {
      // 메뉴 단축키와 같다. 화면이 먼저 받으면 메뉴 단축키는 불리지 않는다
      keys: 'mod+,',
      allowInInputs: true,
      onPress: (e) => {
        e.preventDefault()
        openSettings()
      },
    },
    {
      keys: 'mod+n',
      allowInInputs: true,
      onPress: (e) => {
        e.preventDefault()
        setView('checklist')
        setTimeout(() => quickAddRef.current?.focus(), 0)
      },
    },
  ])

  // ⌘Z·⇧⌘Z, 메뉴 막대 "편집"의 실행 취소·다시 실행
  useUndoRedo(undo, redo)
  // 업무·할 일 삭제: 휴지통으로 보내고 "삭제함 · [실행 취소]" 안내를 띄운다
  const moveToTrash = useTrash({ data, dispatch, undo, current })

  // 상세 패널이 연 반복 할 일을 체크해 다음 할 일이 생기면 패널을 다음 할 일로 옮긴다(2026-12-10 사용자 결정, 티켓 05 Comments).
  // 어디서 체크했든(상세 패널, 체크리스트 줄, 캘린더) 패널이 그 할 일을 열고 있을 때만이다. 다른 할 일을 체크하면 패널은 그대로다.
  // 그 뒤 실행 취소하면 다음 할 일이 사라져 패널이 닫힌다(아래 "지운 뒤 화면")
  const dispatchAndFollow: Dispatch = (command) => {
    const before = current()
    const message = dispatch(command)
    const after = current()
    if (message || command.type !== 'task.toggle' || !before || !after) return message
    const next = nextTaskOf(before, after, command.id)
    if (next) setUi((u) => (u.selected?.kind === 'task' && u.selected.id === command.id ? { ...u, selected: { kind: 'task', id: next } } : u))
    return null
  }

  // 상세 패널에 보여 줄 항목. 지워졌으면 null이 되어 패널이 닫힌다.
  const selected = useMemo(() => (data && ui.selected ? detail(data, ui.selected, today, KOREAN_HOLIDAYS) : null), [data, ui.selected, today])
  // 지워진 리스트·업무(휴지통 포함)를 보고 있었다면 오늘 범위로 돌아간다.
  const scope = data ? resolveScope(data, ui.scope) : ui.scope

  // 보고 있던 범위나 상세 대상이 사라지면(휴지통으로 삭제, 실행 취소) 오늘 범위로 옮기고 패널을 닫는다(v1 "지운 뒤 화면").
  // 위에서 계산한 대로 그리기만 하지 않고 화면 상태까지 옮겨 두어야, 다시 실행으로 되살아날 때 떠난 화면으로 튀지 않는다.
  // 렌더 중에 맞춘다: React가 이 렌더를 버리고 바뀐 상태로 바로 다시 그려서, 첫 화면부터 옮긴 상태로 그려진다.
  // 다시 그릴 때는 scope가 오늘 범위 그 객체이고(resolveScope가 그대로 돌려준다) selected가 null이라 한 번에 멈춘다.
  const kept = selected ? ui.selected : null
  if (data && (scope !== ui.scope || kept !== ui.selected)) setUi({ ...ui, scope, selected: kept })

  if (!data) {
    return (
      <VStack height="100vh" hAlign="center" vAlign="center">
        {problem?.kind === 'load' ? (
          // 제목은 무엇이 잘못됐는지, 설명은 고치는 법(버튼 이름과 맞춘다), 시스템이 준 원인은 맨 아래 작게
          <VStack gap={2} hAlign="center">
            <EmptyState
              title="데이터 파일을 읽지 못했습니다"
              description="data.json과 그 폴더의 읽기 권한을 확인하고 [다시 시도]를 누르세요."
              actions={<Button label="다시 시도" variant="primary" onClick={() => location.reload()} />}
            />
            <CauseText message={problem.message} />
          </VStack>
        ) : (
          <Spinner label="불러오는 중" />
        )}
      </VStack>
    )
  }

  // 검색에서 고른 항목: 그 항목이 속한 범위로 가서 상세를 연다.
  const pick = (ref: DetailRef) => setUi((u) => ({ ...u, view: 'checklist', scope: homeScopeOf(data, ref), selected: ref }))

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
          title="저장하지 못했습니다"
          description={
            <VStack gap={1}>
              {/* 고치는 법과 버튼 이름을 맞춘다. 저장 전에 닫으면 바꾼 내용이 사라진다는 것도 함께 알린다 */}
              <Text color="inherit">디스크 공간과 폴더 권한을 확인한 뒤, 앱을 닫기 전에 [다시 저장]을 누르세요.</Text>
              <CauseText message={problem.message} color="inherit" />
            </VStack>
          }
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
              <IconButton label="검색 (⌘K)" tooltip="검색 (⌘K)" icon={<Icon icon="search" />} variant="ghost" onClick={openSearch} />
              <IconButton label="설정 (⌘,)" tooltip="설정 (⌘,)" icon={<Icon icon={Settings} />} variant="ghost" onClick={openSettings} />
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
                  dispatch={dispatchAndFollow}
                  quickAddRef={quickAddRef}
                />
              ) : (
                <CalendarView
                  data={data}
                  today={today}
                  hidden={ui.hidden}
                  period={ui.calendarPeriod}
                  onPeriodChange={setCalendarPeriod}
                  onSelect={select}
                  dispatch={dispatchAndFollow}
                />
              )
            }
            end={
              selected ? (
                <LayoutPanel width={360} hasDivider padding={4} label="상세">
                  <DetailPanel d={selected} data={data} dispatch={dispatchAndFollow} onDelete={moveToTrash} />
                </LayoutPanel>
              ) : undefined
            }
          />
        }
      />
      <SearchPalette data={data} today={today} isOpen={searchOpen} onOpenChange={setSearchOpen} onPick={pick} />
      <SettingsDialog data={data} today={today} isOpen={settingsOpen} onOpenChange={setSettingsOpen} dispatch={dispatch} />
    </VStack>
  )
}
