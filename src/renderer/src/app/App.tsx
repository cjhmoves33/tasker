import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { useHotkeys } from "@astryxdesign/core/hooks";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { Layout, LayoutPanel } from "@astryxdesign/core/Layout";
import { ResizeHandle } from "@astryxdesign/core/Resizable";
import { Spinner } from "@astryxdesign/core/Spinner";
import { Text } from "@astryxdesign/core/Text";
import { useToast } from "@astryxdesign/core/Toast";
import { VStack } from "@astryxdesign/core/VStack";
import { CalendarDays, ChartNoAxesGantt, ListChecks, PanelLeftClose, PanelLeftOpen, Settings } from "lucide-react";
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import {
  type CalendarFilterKey,
  type DetailRef,
  type Scope,
  detail,
  homeScopeOf,
  nextTaskOf,
  resolveScope,
} from "../../../shared/domain";
import { CalendarFilters, type CalendarPeriod, CalendarView } from "../views/CalendarView";
import { ChecklistView } from "../views/ChecklistView";
import { DetailPanel } from "../views/DetailPanel";
import { SearchPalette } from "../views/SearchPalette";
import { SettingsDialog } from "../views/SettingsDialog";
import { Sidebar } from "../views/Sidebar";
import { TimelineView } from "../views/TimelineView";
import { errorMessage } from "./format";
import { KOREAN_HOLIDAYS } from "./holidays";
import { useExportImport } from "./useExportImport";
import { useMenuBar } from "./useMenuBar";
import { type Dispatch, useTasker } from "./useTasker";
import { CENTER_VIEWS, type CenterView, hasSidebar } from "./panelLayout";
import { loadCalendarPeriod, saveCalendarPeriod } from "./uiPrefs";
import { usePanels } from "./usePanels";
import { useTrash } from "./useTrash";
import { useUndoRedo } from "./useUndoRedo";

type UiState = {
  view: CenterView;
  scope: Scope;
  selected: DetailRef | null;
  hidden: CalendarFilterKey[];
  calendarPeriod: CalendarPeriod;
};

const DEFAULT_UI: Omit<UiState, "calendarPeriod"> = {
  view: "checklist",
  scope: { kind: "today" },
  selected: null,
  hidden: [],
};

/** 개발 실행에서 main이 TASKER_STATE를 ?state=로 넘기면 그 view로 시작한다(패키지 앱에서는 넘기지 않는다). */
function initialUi(): UiState {
  // 캘린더의 월·주·일 뷰는 마지막에 본 것으로 시작한다(화면 설정, app/uiPrefs)
  const base: UiState = { ...DEFAULT_UI, calendarPeriod: loadCalendarPeriod() };
  const raw = new URLSearchParams(location.search).get("state");
  if (!raw) return base;
  const state: unknown = JSON.parse(raw);
  const asked = typeof state === "object" && state !== null && "view" in state ? state.view : undefined;
  const view = CENTER_VIEWS.find((v) => v === asked);
  if (!view) throw new Error(`첫 화면 상태의 view는 ${CENTER_VIEWS.join("·")} 가운데 하나여야 합니다: ${raw}`);
  return { ...base, view };
}

/** 저장·불러오기 실패의 원인(시스템이 준 원문). 고치는 법 아래에 작게 둔다. 저장 실패 배너에서는 접힌 칸 안에 둔다 */
function CauseText({ message }: { message: string }) {
  return (
    <Text size="sm" color="secondary">
      원인: {message}
    </Text>
  );
}

export function App() {
  const { data, today, dispatch, undo, redo, current, importData, problem, retrySave } = useTasker();
  const [ui, setUi] = useState<UiState>(initialUi);
  const [searchOpen, setSearchOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const quickAddRef = useRef<HTMLInputElement | null>(null);
  // ⌘L로 포커스를 옮길 체크리스트 목록 자리
  const listRef = useRef<HTMLDivElement | null>(null);

  const setView = (view: CenterView) => setUi((u) => ({ ...u, view }));
  const setScope = (scope: Scope) =>
    setUi((u) => ({
      ...u,
      view: "checklist",
      scope,
      // 업무를 열면 오른쪽에 업무 상세를 함께 보여준다.
      selected: scope.kind === "project" ? { kind: "project", id: scope.projectId } : null,
    }));
  // 같은 함수로 남겨 타임라인 줄(memo)이 데이터가 그대로일 때 다시 그려지지 않게 한다
  const select = useCallback((selected: DetailRef | null) => setUi((u) => ({ ...u, selected })), []);
  const setCalendarPeriod = (calendarPeriod: CalendarPeriod) => {
    saveCalendarPeriod(calendarPeriod);
    setUi((u) => ({ ...u, calendarPeriod }));
  };
  // 검색과 설정은 대화상자라 겹쳐 띄우지 않는다
  const openSearch = () => {
    setSettingsOpen(false);
    setSearchOpen(true);
  };
  const openSettings = () => {
    setSearchOpen(false);
    setSettingsOpen(true);
  };
  // 대화상자를 닫고 체크리스트 뷰의 오늘 범위로 간다(사이드바에서 오늘을 누른 것과 같다. 상세 패널 닫힘).
  // 메뉴 막대 아이콘의 "n개 더 보기"·"빠른 추가…"와 가져온 뒤가 쓴다
  const goToday = () => {
    setSearchOpen(false);
    setSettingsOpen(false);
    setScope({ kind: "today" });
  };

  // 앱 메뉴 "설정…"(⌘,): main이 알리면 설정 화면을 띄운다. 새 창은 만들지 않는다
  useEffect(() => window.tasker.onOpenSettings(openSettings), []);

  // 빠른 추가 입력칸에 포커스를 둔다. 바꾼 뷰·범위가 그려진 뒤에 둔다(범위가 바뀌면 입력칸이 새로 생긴다).
  // ⌘N과 메뉴 막대 아이콘의 "빠른 추가…"가 쓴다
  const [quickAddFocus, focusQuickAdd] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    if (quickAddFocus > 0) quickAddRef.current?.focus();
  }, [quickAddFocus]);
  // 빈 타임라인의 [마감 임박으로 가기]: 마감과 함께 업무를 추가하는 범위로 가서 바로 입력하게 한다(2026-12-11 v3 UI 점검 H6)
  const goToDeadlines = () => {
    setScope({ kind: "deadlines" });
    focusQuickAdd();
  };

  // ⌘K: 검색, ⌘N: 빠른 추가 (입력 중에도 동작)
  useHotkeys([
    {
      keys: "mod+k",
      allowInInputs: true,
      onPress: (e) => {
        e.preventDefault();
        openSearch();
      },
    },
    {
      // 메뉴 단축키와 같다. 화면이 먼저 받으면 메뉴 단축키는 불리지 않는다
      keys: "mod+,",
      allowInInputs: true,
      onPress: (e) => {
        e.preventDefault();
        openSettings();
      },
    },
    {
      keys: "mod+n",
      allowInInputs: true,
      onPress: (e) => {
        e.preventDefault();
        setView("checklist");
        focusQuickAdd();
      },
    },
    {
      // 목록으로 바로 가기(2026-12-11 UI 점검 D3): 왼쪽 막대·사이드바·빠른 추가를 Tab으로 지나지 않고 첫 줄에 포커스를 둔다.
      // 입력칸 안에서는 듣지 않는다(⌘L은 기존 단축키·메뉴와 겹치지 않는다)
      keys: "mod+l",
      onPress: (e) => {
        e.preventDefault();
        setView("checklist");
        // 줄을 여는 단추(ListItem이 그린다). 체크박스는 input이라 걸리지 않는다. 휴지통 줄은 [복원]에 간다
        setTimeout(() => listRef.current?.querySelector<HTMLElement>("li button")?.focus(), 0);
      },
    },
  ]);

  // ⌘Z·⇧⌘Z, 메뉴 막대 "편집"의 실행 취소·다시 실행
  useUndoRedo(undo, redo);
  // 업무·할 일 삭제: 휴지통으로 보내고 "삭제함 · [실행 취소]" 안내를 띄운다
  const moveToTrash = useTrash({ data, dispatch, undo, current });

  // 상세 패널이 연 반복 할 일을 체크해 다음 할 일이 생기면 패널을 다음 할 일로 옮긴다(2026-12-10 사용자 결정, 티켓 05 Comments).
  // 어디서 체크했든(상세 패널, 체크리스트 줄, 캘린더) 패널이 그 할 일을 열고 있을 때만이다. 다른 할 일을 체크하면 패널은 그대로다.
  // 그 뒤 실행 취소하면 다음 할 일이 사라져 패널이 닫힌다(아래 "지운 뒤 화면")
  // useCallback: 같은 함수로 남겨 타임라인 줄(memo)이 데이터가 그대로일 때 다시 그려지지 않게 한다
  const dispatchAndFollow: Dispatch = useCallback(
    (command) => {
      const before = current();
      const message = dispatch(command);
      const after = current();
      if (message || command.type !== "task.toggle" || !before || !after) return message;
      const next = nextTaskOf(before, after, command.id);
      if (next)
        setUi((u) =>
          u.selected?.kind === "task" && u.selected.id === command.id
            ? { ...u, selected: { kind: "task", id: next } }
            : u,
        );
      return null;
    },
    [dispatch, current],
  );

  // 메뉴 막대 아이콘(spec-v3): 화면이 메뉴 내용을 계산해 main에 보내고, 메뉴에서 한 일을 받아 처리한다.
  // 체크는 체크리스트에서 체크한 것과 같은 명령에 "완료로"(done: true)를 붙여 보낸다. 실행 취소 한 단계로 남고, 반복 할 일이면 다음 할 일이 생긴다.
  // 메뉴가 만들어진 뒤 창에서 이미 끝낸 할 일이면 도메인이 그대로 두어(단계도 없음) 다시 열린 할 일로 되돌리지 않는다.
  // 그사이 휴지통에 간 할 일(not-found)은 지금처럼 조용히 넘긴다. 그 밖의 거부(가져오는 중 등)는 오류 안내를 띄운다.
  // 메뉴 막대 아이콘의 메뉴에서 한 일이라 화면에 다른 표시가 없다.
  // "n개 더 보기"·"빠른 추가…"는 지금 보던 범위와 상관없이 오늘 범위로 간다(goToday)
  const showToast = useToast();
  useMenuBar(data, today, {
    onCheck: (id) => {
      const message = dispatchAndFollow({ type: "task.toggle", id, done: true });
      if (message && message !== errorMessage("not-found"))
        showToast({ body: message, type: "error", uniqueID: "menu-bar-check" });
    },
    onOpen: (target) => {
      goToday();
      if (target === "quickAdd") focusQuickAdd();
    },
  });

  // 파일 메뉴의 내보내기·가져오기(spec-v3). 가져온 뒤에는 메뉴 막대 아이콘의 "빠른 추가…"처럼 오늘 범위로 간다(goToday).
  // 실행 취소 이력과 휴지통 정리는 useTasker가 한다.
  // 메뉴 막대 아이콘은 데이터가 바뀌어 useMenuBar가 새 내용을 보내므로 따로 할 것이 없다
  const importDialog = useExportImport({ current, importData, onImported: goToday });

  // 상세 패널에 보여 줄 항목. 지워졌으면 null이 되어 패널이 닫힌다.
  const selected = useMemo(
    () => (data && ui.selected ? detail(data, ui.selected, today, KOREAN_HOLIDAYS) : null),
    [data, ui.selected, today],
  );
  // 사이드바·상세 패널 폭 조절과 접기. 좁은 창에서는 가운데 칸 최소 폭을 지키려고 사이드바를 숨기고 상세 패널을 줄인다(app/panelLayout)
  const panels = usePanels(ui.view, selected !== null);
  // 지워진 리스트·업무(휴지통 포함)를 보고 있었다면 오늘 범위로 돌아간다.
  const scope = data ? resolveScope(data, ui.scope) : ui.scope;

  // 보고 있던 범위나 상세 대상이 사라지면(휴지통으로 삭제, 실행 취소) 오늘 범위로 옮기고 패널을 닫는다(v1 "지운 뒤 화면").
  // 위에서 계산한 대로 그리기만 하지 않고 화면 상태까지 옮겨 두어야, 다시 실행으로 되살아날 때 떠난 화면으로 튀지 않는다.
  // 렌더 중에 맞춘다: React가 이 렌더를 버리고 바뀐 상태로 바로 다시 그려서, 첫 화면부터 옮긴 상태로 그려진다.
  // 다시 그릴 때는 scope가 오늘 범위 그 객체이고(resolveScope가 그대로 돌려준다) selected가 null이라 한 번에 멈춘다.
  const kept = selected ? ui.selected : null;
  if (data && (scope !== ui.scope || kept !== ui.selected)) setUi({ ...ui, scope, selected: kept });

  if (!data) {
    return (
      <VStack height="100vh" hAlign="center" vAlign="center">
        {problem?.kind === "load" ? (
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
    );
  }

  // 검색에서 고른 항목: 그 항목이 속한 범위로 가서 상세를 연다.
  const pick = (ref: DetailRef) =>
    setUi((u) => ({ ...u, view: "checklist", scope: homeScopeOf(data, ref), selected: ref }));

  // 타임라인 뷰에는 걸러 보기 사이드바가 없다(spec-v3 "타임라인 뷰 화면")
  const isSidebarView = hasSidebar(ui.view);

  const railButton = (view: CenterView, label: string, icon: React.ComponentType) => (
    <IconButton
      label={label}
      tooltip={label}
      icon={<Icon icon={icon} />}
      variant={ui.view === view ? "secondary" : "ghost"}
      onClick={() => setView(view)}
    />
  );

  return (
    <VStack height="100vh">
      {problem?.kind === "save" && (
        <Banner
          status="error"
          container="section"
          title="저장하지 못했습니다"
          // 고치는 법과 버튼 이름을 맞춘다. 저장 전에 닫으면 바꾼 내용이 사라진다는 것도 함께 알린다
          description="디스크 공간과 폴더 권한을 확인한 뒤, 앱을 닫기 전에 [다시 저장]을 누르세요."
          // 시스템이 준 원인은 접어 둔다(펼치기 단추). 배너가 화면을 덜 밀게 한다
          collapsible={{ defaultIsOpen: false }}
          endContent={<Button label="다시 저장" size="sm" onClick={retrySave} />}
        >
          <CauseText message={problem.message} />
        </Banner>
      )}
      {/* 명세 3장: 왼쪽 세로 막대에서 체크리스트 뷰 · 캘린더 뷰 · 타임라인 뷰(spec-v3) · 검색을 오간다 */}
      <Layout
        height="fill"
        start={
          <LayoutPanel width={56} hasDivider padding={2} label="화면 전환">
            <VStack gap={2} hAlign="center">
              {railButton("checklist", "체크리스트", ListChecks)}
              {railButton("calendar", "캘린더", CalendarDays)}
              {railButton("timeline", "타임라인", ChartNoAxesGantt)}
              <IconButton
                label="검색 (⌘K)"
                tooltip="검색 (⌘K)"
                icon={<Icon icon="search" />}
                variant="ghost"
                onClick={openSearch}
              />
              <IconButton
                label="설정 (⌘,)"
                tooltip="설정 (⌘,)"
                icon={<Icon icon={Settings} />}
                variant="ghost"
                onClick={openSettings}
              />
              {/* 접었거나 좁아서 숨긴 사이드바를 다시 연다. 끌어서 접고 펼 수도 있다(사이드바 오른쪽 가장자리).
                  타임라인 뷰는 사이드바가 없어(리스트별로 묶여 있음) 버튼도 두지 않는다 */}
              {isSidebarView && (
                <IconButton
                  label={panels.isSidebarShown ? "사이드바 숨기기" : "사이드바 보이기"}
                  tooltip={panels.isSidebarShown ? "사이드바 숨기기" : "사이드바 보이기"}
                  icon={<Icon icon={panels.isSidebarShown ? PanelLeftClose : PanelLeftOpen} />}
                  variant="ghost"
                  onClick={panels.toggleSidebar}
                />
              )}
            </VStack>
          </LayoutPanel>
        }
        content={
          <Layout
            ref={panels.layoutRef}
            height="fill"
            start={
              isSidebarView ? (
                <>
                  <LayoutPanel
                    resizable={panels.sidebar}
                    padding={3}
                    label={ui.view === "checklist" ? "범위" : "걸러 보기"}
                  >
                    {ui.view === "checklist" ? (
                      <Sidebar data={data} today={today} scope={scope} onScope={setScope} dispatch={dispatch} />
                    ) : (
                      <CalendarFilters
                        data={data}
                        hidden={ui.hidden}
                        onHidden={(hidden) => setUi((u) => ({ ...u, hidden }))}
                      />
                    )}
                  </LayoutPanel>
                  {/* 구분선은 손잡이가 그린다. 끝까지 왼쪽으로 끌면 사이드바를 접는다 */}
                  <ResizeHandle hasDivider resizable={panels.sidebar.props} label="사이드바 폭 조절" />
                </>
              ) : undefined
            }
            content={
              ui.view === "checklist" ? (
                <ChecklistView
                  data={data}
                  today={today}
                  scope={scope}
                  selected={ui.selected}
                  onSelect={select}
                  onScope={setScope}
                  dispatch={dispatchAndFollow}
                  quickAddRef={quickAddRef}
                  listRef={listRef}
                  isCompactRows={panels.isCompactRows}
                />
              ) : ui.view === "timeline" ? (
                <TimelineView
                  data={data}
                  today={today}
                  selected={ui.selected}
                  onSelect={select}
                  onGoToDeadlines={goToDeadlines}
                  dispatch={dispatchAndFollow}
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
                <>
                  {/* 좁아서 고른 폭보다 줄여 그리는 동안에는 폭 조절을 막는다(끌어도 그리는 폭이 따라오지 않는다) */}
                  <ResizeHandle
                    isReversed
                    hasDivider
                    resizable={panels.detail.props}
                    label="상세 패널 폭 조절"
                    isDisabled={panels.fit.detailWidth < panels.detail.size}
                  />
                  <LayoutPanel width={panels.fit.detailWidth} padding={4} label="상세">
                    <DetailPanel d={selected} data={data} dispatch={dispatchAndFollow} onDelete={moveToTrash} />
                  </LayoutPanel>
                </>
              ) : undefined
            }
          />
        }
      />
      <SearchPalette data={data} today={today} isOpen={searchOpen} onOpenChange={setSearchOpen} onPick={pick} />
      <SettingsDialog
        data={data}
        today={today}
        isOpen={settingsOpen}
        onOpenChange={setSettingsOpen}
        dispatch={dispatch}
      />
      {importDialog}
    </VStack>
  );
}
