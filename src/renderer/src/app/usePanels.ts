import { type ResizableRegion, useResizable } from "@astryxdesign/core/Resizable";
import { useEffect, useRef, useState } from "react";
import {
  COMPACT_ROWS_BELOW,
  type CenterView,
  DETAIL_SIZE,
  type PanelFit,
  SIDEBAR_SIZE,
  fitPanels,
} from "./panelLayout";
import { DETAIL_SIZE_KEY, SIDEBAR_SIZE_KEY, loadSidebarCollapsed, saveSidebarCollapsed } from "./uiPrefs";

export type Panels = {
  /** 사이드바·가운데 칸·상세 패널을 담는 Layout에 단다. 이 폭을 세 칸이 나눈다 */
  layoutRef: (el: HTMLDivElement | null) => void;
  sidebar: ResizableRegion;
  detail: ResizableRegion;
  fit: PanelFit;
  /** 사이드바가 보이는지(접지도, 좁아서 숨기지도 않음) */
  isSidebarShown: boolean;
  /** 왼쪽 막대의 사이드바 버튼: 보이면 접고, 접혔거나 숨겨졌으면 연다 */
  toggleSidebar: () => void;
  /** 가운데 칸이 좁아 줄 끝 라벨을 줄일지 */
  isCompactRows: boolean;
};

/** 사이드바·상세 패널의 폭 조절과 접기, 좁은 창에서 자리 내주기(app/panelLayout) */
export function usePanels(view: CenterView, isDetailOpen: boolean): Panels {
  // 콜백 ref: 데이터를 불러오기 전에는 Layout이 없어서, 생긴 뒤에 재기 시작한다
  const [layoutEl, layoutRef] = useState<HTMLDivElement | null>(null);
  const [available, setAvailable] = useState<number | null>(null);
  useEffect(() => {
    if (!layoutEl) return;
    const observer = new ResizeObserver(([entry]) => setAvailable(entry.contentRect.width));
    observer.observe(layoutEl);
    return () => observer.disconnect();
  }, [layoutEl]);

  const [isSidebarCollapsed, setSidebarCollapsed] = useState(loadSidebarCollapsed);
  const [isSidebarKept, setSidebarKept] = useState(false);
  // 접히거나 숨겨진 동안 훅의 size는 0이다. 넓어졌을 때 다시 펼칠지 정하려면 펼친 폭을 알아야 해서 따로 둔다
  const sidebarExpanded = useRef(SIDEBAR_SIZE.default);
  const detail = useResizable({
    defaultSize: DETAIL_SIZE.default,
    minSize: DETAIL_SIZE.min,
    maxSize: DETAIL_SIZE.max,
    autoSaveId: DETAIL_SIZE_KEY,
  });

  const input = {
    // 처음 재기 전에는 넉넉하다고 본다(첫 화면은 사이드바를 둔 채 그린다)
    available: available ?? Number.POSITIVE_INFINITY,
    view,
    // oxlint-disable-next-line react/refs -- lint 도입 전 코드. 고치면 사이드바 접기·펼치기와 폭 기억을 화면으로 확인한다
    sidebar: sidebarExpanded.current,
    isSidebarCollapsed,
    isSidebarKept,
    detail: isDetailOpen ? detail.size : null,
  };
  const fit = fitPanels(input);

  const setCollapsed = (value: boolean) => {
    setSidebarCollapsed(value);
    saveSidebarCollapsed(value);
  };
  // 사용자가 연 사이드바는 좁더라도 바로 다시 숨기지 않는다
  const open = () => {
    if (isSidebarCollapsed) setCollapsed(false);
    if (fitPanels({ ...input, isSidebarCollapsed: false }).isSqueezed) setSidebarKept(true);
  };
  const sidebar = useResizable({
    defaultSize: SIDEBAR_SIZE.default,
    minSize: SIDEBAR_SIZE.min,
    maxSize: SIDEBAR_SIZE.max,
    autoSaveId: SIDEBAR_SIZE_KEY,
    collapsible: true,
    // 접기는 앱이 쥔다: 사용자가 접은 것만 기억하고, 좁아서 숨긴 것은 기억하지 않는다
    isCollapsed: isSidebarCollapsed || fit.isSidebarHidden,
    onCollapseChange: (isCollapsed) => {
      if (isCollapsed) {
        setCollapsed(true);
        setSidebarKept(false);
      } else open();
    },
    onSizeChange: (size) => {
      if (size > 0) sidebarExpanded.current = size;
    },
  });
  // oxlint-disable-next-line react/refs -- lint 도입 전 코드. 고치면 사이드바 접기·펼치기와 폭 기억을 화면으로 확인한다
  if (sidebar.size > 0) sidebarExpanded.current = sidebar.size;

  // 다시 넓어지거나 상세 패널이 닫히면 "다시 연 사이드바"는 잊는다. 다음에 좁아지면 또 숨긴다
  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- lint 도입 전 코드. 고치면 좁은 창에서 사이드바를 다시 여는 동작을 화면으로 확인한다
    if (!fit.isSqueezed && isSidebarKept) setSidebarKept(false);
  }, [fit.isSqueezed, isSidebarKept]);

  const isSidebarShown = !isSidebarCollapsed && !fit.isSidebarHidden;
  return {
    layoutRef,
    sidebar,
    detail,
    fit,
    isSidebarShown,
    toggleSidebar: () => {
      if (!isSidebarShown) return open();
      setCollapsed(true);
      setSidebarKept(false);
    },
    isCompactRows: fit.center < COMPACT_ROWS_BELOW,
  };
}
