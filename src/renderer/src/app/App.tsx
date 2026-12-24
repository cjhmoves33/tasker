import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { useHotkeys } from "@astryxdesign/core/hooks";
import { Drawer } from "@astryxdesign/core/Drawer";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { Layout, LayoutContent, LayoutFooter, LayoutPanel } from "@astryxdesign/core/Layout";
import { ResizeHandle } from "@astryxdesign/core/Resizable";
import { Spinner } from "@astryxdesign/core/Spinner";
import { Text } from "@astryxdesign/core/Text";
import { useToast } from "@astryxdesign/core/Toast";
import { Tooltip } from "@astryxdesign/core/Tooltip";
import { VStack } from "@astryxdesign/core/VStack";
import { CalendarDays, ChartNoAxesGantt, ListChecks, PanelLeftClose, PanelLeftOpen, Settings } from "lucide-react";
import { type ComponentProps, useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { flushSync } from "react-dom";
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
import { ChecklistView, focusFirstRow } from "../views/ChecklistView";
import { DetailPanel } from "../views/DetailPanel";
import { SearchPalette } from "../views/SearchPalette";
import { SettingsDialog } from "../views/SettingsDialog";
import { type NewNameDraft, Sidebar } from "../views/Sidebar";
import { TimelineView } from "../views/TimelineView";
import { useConfirm } from "../views/common";
import { errorMessage } from "./format";
import { KOREAN_HOLIDAYS } from "./holidays";
import { leaveFocusedText } from "./leaveFocusedField";
import { useAiConnection } from "./useAiConnection";
import { useExportImport } from "./useExportImport";
import { sameSpot, useFocusAcrossLayouts } from "./useFocusAcrossLayouts";
import { useMenuBar } from "./useMenuBar";
import { useSkipCovered } from "./useSkipCovered";
import { type Dispatch, useTasker } from "./useTasker";
import { CENTER_VIEWS, type CenterView, ICON_BAR, SIDEBAR_SIZE, hasSidebar, timelineNames } from "./panelLayout";
import { loadCalendarPeriod, saveCalendarPeriod } from "./uiPrefs";
import { usePanels } from "./usePanels";
import { useTrash } from "./useTrash";
import { useUndoRedo } from "./useUndoRedo";

type IconType = ComponentProps<typeof Icon>["icon"];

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

function initialUi(): UiState {
  const base: UiState = { ...DEFAULT_UI, calendarPeriod: loadCalendarPeriod() };
  const raw = new URLSearchParams(location.search).get("state");
  if (!raw) return base;
  const state: unknown = JSON.parse(raw);
  const asked = typeof state === "object" && state !== null && "view" in state ? state.view : undefined;
  const view = CENTER_VIEWS.find((v) => v === asked);
  if (!view) throw new Error(`첫 화면 상태의 view는 ${CENTER_VIEWS.join("·")} 가운데 하나여야 합니다: ${raw}`);
  return { ...base, view };
}

function CauseText({ message }: { message: string }) {
  return (
    <Text size="sm" color="secondary">
      원인: {message}
    </Text>
  );
}

export function App() {
  const { data, today, dispatch, undo, redo, readLatestData, importData, problem, saveNow } = useTasker();
  const [ui, setUi] = useState<UiState>(initialUi);
  const [searchOpen, setSearchOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [newList, setNewList] = useState<NewNameDraft>({ isOpen: false, name: "" });
  const [newTag, setNewTag] = useState<NewNameDraft>({ isOpen: false, name: "" });
  const quickAddRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const detailOpenedFrom = useRef<Element | null>(null);
  const confirm = useConfirm();

  const setView = (view: CenterView) => {
    panels.dropSidebarOverlay();
    const closesDetail = panels.isCenterHiddenIn(view);
    if (closesDetail) leaveFocusedText();
    setUi((u) => ({ ...u, view, selected: closesDetail ? null : u.selected }));
  };
  const setScope = (scope: Scope) => {
    detailOpenedFrom.current = document.activeElement;
    panels.setSidebarOverlayOpen(false);
    setUi((u) => ({
      ...u,
      view: "checklist",
      scope,
      selected: panels.isCenterHiddenIn("checklist")
        ? null
        : scope.kind === "project"
          ? { kind: "project", id: scope.projectId }
          : scope.kind === "area"
            ? { kind: "area", id: scope.areaId }
            : null,
    }));
  };
  const select = useCallback((selected: DetailRef, openedFrom = document.activeElement) => {
    detailOpenedFrom.current = openedFrom;
    setUi((u) => ({ ...u, selected }));
  }, []);
  const closeDetail = () => {
    flushSync(() => setUi((u) => ({ ...u, selected: null })));
    const hasLostFocus = () => document.activeElement === document.body;
    if (hasLostFocus() && detailOpenedFrom.current instanceof HTMLElement) sameSpot(detailOpenedFrom.current)?.focus();
    if (hasLostFocus()) focusFirstRow(listRef.current);
  };
  const setCalendarPeriod = (calendarPeriod: CalendarPeriod) => {
    saveCalendarPeriod(calendarPeriod);
    setUi((u) => ({ ...u, calendarPeriod }));
  };
  const openSearch = () => {
    setSettingsOpen(false);
    setSearchOpen(true);
  };
  const openSettings = () => {
    setSearchOpen(false);
    setSettingsOpen(true);
  };
  const goToday = () => {
    panels.dropSidebarOverlay();
    setSearchOpen(false);
    setSettingsOpen(false);
    setScope({ kind: "today" });
  };

  useEffect(() => window.tasker.onOpenSettings(openSettings), []);

  const [quickAddFocus, focusQuickAdd] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    if (quickAddFocus > 0) quickAddRef.current?.focus();
  }, [quickAddFocus]);
  const goToDeadlines = () => {
    setScope({ kind: "deadlines" });
    focusQuickAdd();
  };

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
      keys: "mod+l",
      onPress: (e) => {
        e.preventDefault();
        setView("checklist");
        setTimeout(() => focusFirstRow(listRef.current), 0);
      },
    },
  ]);

  useUndoRedo(undo, redo);
  const moveToTrash = useTrash({ data, dispatch, undo, readLatestData });
  useAiConnection({ data, dispatch, readLatestData, saveNow });

  const dispatchAndFollow: Dispatch = useCallback(
    (command, showRejection) => {
      const before = readLatestData();
      dispatch(command, (message) => {
        showRejection(message);
        const after = readLatestData();
        if (message || command.type !== "task.toggle" || !before || !after) return;
        const next = nextTaskOf(before, after, command.id);
        if (next)
          setUi((u) =>
            u.selected?.kind === "task" && u.selected.id === command.id
              ? { ...u, selected: { kind: "task", id: next } }
              : u,
          );
      });
    },
    [dispatch, readLatestData],
  );

  const showToast = useToast();
  useMenuBar(data, today, {
    onCheck: (id) =>
      dispatchAndFollow({ type: "task.toggle", id, done: true }, (message) => {
        if (message && message !== errorMessage("not-found"))
          showToast({ body: message, type: "error", uniqueID: "menu-bar-check" });
      }),
    afterWindowShown: (target) => {
      goToday();
      if (target === "quickAdd") focusQuickAdd();
    },
  });

  const importDialog = useExportImport({ readLatestData, importData, onImported: goToday });

  const selected = useMemo(
    () => (data && ui.selected ? detail(data, ui.selected, today, KOREAN_HOLIDAYS) : null),
    [data, ui.selected, today],
  );
  const panels = usePanels(ui.view, selected !== null);
  const skipCovered = useSkipCovered();
  useFocusAcrossLayouts(`${panels.fit.isIconBarAtBottom} ${panels.fit.detailCoversCenter}`);
  const scope = data ? resolveScope(data, ui.scope) : ui.scope;

  const kept = selected ? ui.selected : null;
  if (data && (scope !== ui.scope || kept !== ui.selected)) setUi({ ...ui, scope, selected: kept });

  if (!data) {
    return (
      <VStack height="100vh" hAlign="center" vAlign="center">
        {problem?.kind === "load" ? (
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

  const pick = (ref: DetailRef) => {
    panels.dropSidebarOverlay();
    detailOpenedFrom.current = null;
    setUi((u) => ({ ...u, view: "checklist", scope: homeScopeOf(data, ref), selected: ref }));
  };

  const isSidebarView = hasSidebar(ui.view);

  const { fit } = panels;
  const iconBarButton = (label: string, icon: IconType, onClick: () => void, isCurrent = false) => (
    <Tooltip content={label} placement={fit.isIconBarAtBottom ? "above" : "end"}>
      <IconButton
        label={label}
        icon={<Icon icon={icon} />}
        variant={isCurrent ? "secondary" : "ghost"}
        onClick={onClick}
      />
    </Tooltip>
  );
  const viewButton = (view: CenterView, label: string, icon: IconType) =>
    iconBarButton(label, icon, () => setView(view), ui.view === view);
  const iconBarButtons = (
    <>
      {viewButton("checklist", "체크리스트", ListChecks)}
      {viewButton("calendar", "캘린더", CalendarDays)}
      {viewButton("timeline", "타임라인", ChartNoAxesGantt)}
      {iconBarButton("검색 (⌘K)", "search", openSearch)}
      {iconBarButton("설정 (⌘,)", Settings, openSettings)}
      {isSidebarView &&
        iconBarButton(
          panels.isSidebarShown ? "사이드바 숨기기" : "사이드바 보이기",
          panels.isSidebarShown ? PanelLeftClose : PanelLeftOpen,
          panels.toggleSidebar,
        )}
    </>
  );
  const sidebarLabel = ui.view === "checklist" ? "범위" : "걸러 보기";
  const sidebarContent =
    ui.view === "checklist" ? (
      <Sidebar
        data={data}
        today={today}
        scope={scope}
        onScope={setScope}
        dispatch={dispatch}
        askConfirm={confirm.ask}
        newList={newList}
        onNewList={setNewList}
        newTag={newTag}
        onNewTag={setNewTag}
      />
    ) : (
      <CalendarFilters data={data} hidden={ui.hidden} onHidden={(hidden) => setUi((u) => ({ ...u, hidden }))} />
    );

  return (
    <VStack height="100vh">
      {problem?.kind === "save" && (
        <Banner
          status="error"
          container="section"
          title="저장하지 못했습니다"
          description="디스크 공간과 폴더 권한을 확인한 뒤, 앱을 닫기 전에 [다시 저장]을 누르세요."
          collapsible={{ defaultIsOpen: false }}
          endContent={<Button label="다시 저장" size="sm" onClick={() => void saveNow()} />}
        >
          <CauseText message={problem.message} />
        </Banner>
      )}
      <LayoutContent padding={0} isScrollable={false}>
        <Layout
          height="fill"
          start={
            fit.isIconBarAtBottom ? undefined : (
              <LayoutPanel width={ICON_BAR} hasDivider padding={2} label="뷰 전환" data-icon-bar="">
                <VStack gap={2} hAlign="center">
                  {iconBarButtons}
                </VStack>
              </LayoutPanel>
            )
          }
          footer={
            fit.isIconBarAtBottom ? (
              <LayoutFooter hasDivider padding={2} label="뷰 전환">
                <HStack justify="around" align="center">
                  {iconBarButtons}
                </HStack>
              </LayoutFooter>
            ) : undefined
          }
          content={
            <Layout
              height="fill"
              start={
                isSidebarView && !fit.isTooNarrowForSidebar ? (
                  <>
                    <HStack>
                      <LayoutPanel
                        ref={panels.sidebarRef}
                        width={fit.sidebarWidth}
                        padding={0}
                        isScrollable={false}
                        inert={!panels.isSidebarShown}
                      >
                        <LayoutPanel width={panels.sidebarInnerWidth} padding={3} label={sidebarLabel}>
                          {sidebarContent}
                        </LayoutPanel>
                      </LayoutPanel>
                    </HStack>
                    <ResizeHandle
                      hasDivider={panels.hasSidebarDivider}
                      isAlwaysVisible={panels.isSidebarShown || ui.view !== "calendar"}
                      resizable={panels.sidebarHandle}
                      label="사이드바 폭 조절"
                    />
                  </>
                ) : undefined
              }
              content={
                <LayoutContent
                  padding={0}
                  isScrollable={false}
                  inert={fit.visibleCenter === 0}
                  onFocus={skipCovered}
                  data-under-detail=""
                >
                  <VStack width={fit.visibleCenter < fit.center ? fit.center : "100%"} height="100%">
                    {ui.view === "checklist" ? (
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
                        names={timelineNames(fit.center)}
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
                    )}
                  </VStack>
                </LayoutContent>
              }
              end={
                selected ? (
                  <>
                    {!fit.detailCoversCenter && (
                      <ResizeHandle isReversed hasDivider label="상세 패널 폭 조절" resizable={panels.detailHandle} />
                    )}
                    <LayoutPanel
                      width={fit.detailWidth}
                      padding={0}
                      isScrollable={false}
                      label="상세"
                      data-overlaps={fit.detailOverlapsCenter}
                    >
                      <DetailPanel
                        d={selected}
                        today={today}
                        dispatch={dispatchAndFollow}
                        onDelete={moveToTrash}
                        onClose={closeDetail}
                      />
                    </LayoutPanel>
                  </>
                ) : undefined
              }
            />
          }
        />
      </LayoutContent>
      {isSidebarView && fit.isTooNarrowForSidebar && (
        <Drawer
          key={panels.sidebarOverlayKey}
          data-app-undo=""
          isOpen={panels.isSidebarOverlayOpen}
          onOpenChange={panels.setSidebarOverlayOpen}
          side="start"
          width={SIDEBAR_SIZE.default}
          padding={3}
          label={sidebarLabel}
        >
          {sidebarContent}
        </Drawer>
      )}
      <SearchPalette data={data} today={today} isOpen={searchOpen} onOpenChange={setSearchOpen} onPick={pick} />
      <SettingsDialog
        data={data}
        today={today}
        isOpen={settingsOpen}
        onOpenChange={setSettingsOpen}
        dispatch={dispatch}
      />
      {confirm.dialog}
      {importDialog}
    </VStack>
  );
}
