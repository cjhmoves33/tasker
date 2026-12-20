import { type ResizableProps, useResizable } from "@astryxdesign/core/Resizable";
import { type RefObject, useReducer, useRef, useState, useSyncExternalStore } from "react";
import {
  COMPACT_ROWS_BELOW,
  type CenterView,
  DETAIL_SIZE,
  type PanelFit,
  SIDEBAR_COLLAPSES_BELOW,
  SIDEBAR_SIZE,
  type WidthAtPress,
  dragDetail,
  dragSidebar,
  fitPanels,
} from "./panelLayout";
import { slideWidth } from "./slideWidth";
import { DETAIL_SIZE_KEY, SIDEBAR_SIZE_KEY, loadSidebarCollapsed, saveSidebarCollapsed } from "./uiPrefs";

type Panels = {
  sidebarHandle: ResizableProps;
  detailHandle: ResizableProps;
  fit: PanelFit;
  isSidebarShown: boolean;
  hasSidebarDivider: boolean;
  sidebarInnerWidth: number;
  sidebarRef: RefObject<HTMLDivElement | null>;
  toggleSidebar: () => void;
  isSidebarOverlayOpen: boolean;
  setSidebarOverlayOpen: (isOpen: boolean) => void;
  sidebarOverlayKey: number;
  dropSidebarOverlay: () => void;
  isCompactRows: boolean;
};

type DetailAtPress = WidthAtPress & { isWidened: boolean };
type SidebarAtPress = WidthAtPress & { size: number };

function onWindowResize(listener: () => void): () => void {
  window.addEventListener("resize", listener);
  return () => window.removeEventListener("resize", listener);
}

export function usePanels(view: CenterView, isDetailOpen: boolean): Panels {
  const windowWidth = useSyncExternalStore(onWindowResize, () => window.innerWidth);

  const [isSidebarCollapsed, setSidebarCollapsed] = useState(loadSidebarCollapsed);
  const [isSidebarOverlayOpen, setSidebarOverlayOpen] = useState(false);
  const [sidebarOverlayKey, remountSidebarOverlay] = useReducer((n: number) => n + 1, 0);
  const [isDetailWidened, setDetailWidened] = useState(false);
  const [lastExpandedSidebarWidth, setLastExpandedSidebarWidth] = useState(SIDEBAR_SIZE.default);
  const detail = useResizable({
    defaultSize: DETAIL_SIZE.default,
    minSize: DETAIL_SIZE.min,
    maxSize: DETAIL_SIZE.max,
    autoSaveId: DETAIL_SIZE_KEY,
  });

  const input = {
    windowWidth,
    view,
    sidebar: lastExpandedSidebarWidth,
    isSidebarCollapsed,
    openDetailWidth: isDetailOpen ? detail.size : null,
    isDetailWidenedWhileNarrow: isDetailWidened,
  };
  const fit = fitPanels(input);

  const [detailAtPress, setDetailAtPress] = useState<DetailAtPress | null>(null);
  const detailNow: DetailAtPress = { chosen: detail.size, shown: fit.detailWidth, isWidened: isDetailWidened };
  const detailHandle: ResizableProps = {
    ...detail.props,
    _size: fit.detailWidth,
    _onResizeStart: () => {
      setDetailAtPress(detailNow);
      detail.props._onResizeStart();
    },
    _onResizeMove: (delta) => {
      const from = detailAtPress ?? detailNow;
      const dragged = dragDetail({ room: fit.detailRoom, from, delta });
      setDetailWidened(dragged.isResized || from.isWidened);
      detail.props._onResizeMove(dragged.chosen - from.chosen);
    },
    _onResizeEnd: () => {
      setDetailAtPress(null);
      detail.props._onResizeEnd();
    },
    _onResizeCancel: () => {
      setDetailAtPress(null);
      detail.props._onResizeCancel?.();
    },
  };

  const setCollapsed = (value: boolean) => {
    setSidebarCollapsed(value);
    saveSidebarCollapsed(value);
  };
  const [sidebarAtPress, setSidebarAtPress] = useState<SidebarAtPress | null>(null);
  const chosenBeforeCollapsing = sidebarAtPress?.chosen ?? lastExpandedSidebarWidth;
  const sidebar = useResizable({
    defaultSize: SIDEBAR_SIZE.default,
    minSize: SIDEBAR_SIZE.min,
    maxSize: SIDEBAR_SIZE.max,
    autoSaveId: SIDEBAR_SIZE_KEY,
    collapsible: true,
    collapsedSize: SIDEBAR_COLLAPSES_BELOW,
    isCollapsed: isSidebarCollapsed,
    onCollapseChange: (isCollapsed) => {
      setCollapsed(isCollapsed);
      if (isCollapsed) setLastExpandedSidebarWidth(chosenBeforeCollapsing);
    },
    onSizeChange: (size) => {
      if (size > 0) setLastExpandedSidebarWidth(size);
    },
  });
  if (sidebar.size > 0 && sidebar.size !== lastExpandedSidebarWidth) setLastExpandedSidebarWidth(sidebar.size);

  const isSidebarBeside = !isSidebarCollapsed && !fit.isTooNarrowForSidebar;
  const sidebarNow: SidebarAtPress = {
    chosen: lastExpandedSidebarWidth,
    shown: isSidebarBeside ? fit.sidebarWidth : 0,
    size: sidebar.size,
  };
  const sidebarHandleWithinRoom: ResizableProps = {
    ...sidebar.props,
    _size: sidebarNow.shown,
    _minSizePx: isSidebarCollapsed ? lastExpandedSidebarWidth : SIDEBAR_SIZE.min,
    _onResizeStart: () => {
      setSidebarAtPress(sidebarNow);
      sidebar.props._onResizeStart();
    },
    _onResizeMove: (delta) => {
      const from = sidebarAtPress ?? sidebarNow;
      sidebar.props._onResizeMove(dragSidebar({ room: fit.sidebarRoom, from, delta }) - from.size);
    },
    _onResizeEnd: () => {
      setSidebarAtPress(null);
      sidebar.props._onResizeEnd();
    },
    _onResizeCancel: () => {
      setSidebarAtPress(null);
      sidebar.props._onResizeCancel?.();
    },
  };
  const isSidebarFreeToResize = fit.sidebarRoom >= SIDEBAR_SIZE.max;

  if (!fit.isTooNarrowForSidebar && isSidebarOverlayOpen) setSidebarOverlayOpen(false);

  const inViewWithSidebar = { ...input, view: "checklist" as const };
  const fitsWithoutWidening =
    fitPanels({ ...inViewWithSidebar, isDetailWidenedWhileNarrow: false }).detailWidth === detail.size;
  if (isDetailWidened && detailAtPress === null && (!isDetailOpen || fitsWithoutWidening)) setDetailWidened(false);

  const sidebarRef = useRef<HTMLDivElement>(null);
  const [sidebarSlide, setSidebarSlide] = useState<Animation | null>(null);
  return {
    sidebarHandle: isSidebarFreeToResize ? sidebar.props : sidebarHandleWithinRoom,
    detailHandle,
    fit,
    isSidebarShown: isSidebarBeside || isSidebarOverlayOpen,
    hasSidebarDivider: isSidebarBeside || sidebarSlide !== null,
    sidebarInnerWidth: fit.isTooNarrowForSidebar
      ? lastExpandedSidebarWidth
      : Math.min(lastExpandedSidebarWidth, fit.sidebarRoom),
    sidebarRef,
    toggleSidebar: () => {
      if (fit.isTooNarrowForSidebar) return setSidebarOverlayOpen(!isSidebarOverlayOpen);
      const slide = slideWidth(sidebarRef.current, () => setCollapsed(isSidebarBeside));
      setSidebarSlide(slide);
      if (slide) slide.onfinish = slide.oncancel = () => setSidebarSlide((now) => (now === slide ? null : now));
    },
    isSidebarOverlayOpen,
    setSidebarOverlayOpen,
    sidebarOverlayKey,
    dropSidebarOverlay: () => {
      setSidebarOverlayOpen(false);
      remountSidebarOverlay();
    },
    isCompactRows: fit.center < COMPACT_ROWS_BELOW,
  };
}
