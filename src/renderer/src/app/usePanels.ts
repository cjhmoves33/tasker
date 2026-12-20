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
  fitsWithoutWidening,
} from "./panelLayout";
import { slideWidth } from "./slideWidth";
import {
  DETAIL_SIZE_KEY,
  SIDEBAR_SIZE_KEY,
  loadSavedSidebarWidth,
  loadSidebarCollapsed,
  saveSidebarCollapsed,
} from "./uiPrefs";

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
  isCenterHiddenIn: (view: CenterView) => boolean;
  isCompactRows: boolean;
};

type DetailAtPress = WidthAtPress & { isWidened: boolean };
type SidebarAtPress = WidthAtPress & { startSize: number };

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
  const sidebar = useResizable({
    defaultSize: SIDEBAR_SIZE.default,
    minSize: SIDEBAR_SIZE.min,
    maxSize: SIDEBAR_SIZE.max,
    autoSaveId: SIDEBAR_SIZE_KEY,
    collapsible: true,
    collapsedSize: SIDEBAR_COLLAPSES_BELOW,
    isCollapsed: isSidebarCollapsed,
    onCollapseChange: setCollapsed,
    onSizeChange: (size) => {
      if (size > 0) setLastExpandedSidebarWidth(size);
    },
  });
  if (sidebar.size > 0 && sidebar.size !== lastExpandedSidebarWidth) setLastExpandedSidebarWidth(sidebar.size);

  const isSidebarBeside = !isSidebarCollapsed && !fit.isTooNarrowForSidebar;
  const sidebarAtPress = useRef<SidebarAtPress | null>(null);
  const moveSidebar = (delta: number) => {
    const opening = () => ({ chosen: loadSavedSidebarWidth(), shown: 0, startSize: 0 });
    const from = (sidebarAtPress.current ??= opening());
    const room = Math.max(fit.sidebarDragRoom, Math.min(from.chosen, fit.sidebarRoom));
    sidebar.props._onResizeMove(dragSidebar({ room, from, delta }) - from.startSize);
  };
  const sidebarHandleWithinRoom: ResizableProps = {
    ...sidebar.props,
    _size: fit.sidebarWidth,
    _onResizeStart: () => {
      sidebarAtPress.current = { chosen: sidebar.size, shown: fit.sidebarWidth, startSize: sidebar.size };
      sidebar.props._onResizeStart();
    },
    _onResizeMove: moveSidebar,
    _onResizeEnd: () => {
      const isOpenedInOneMove = sidebarAtPress.current === null;
      if (isOpenedInOneMove) moveSidebar(sidebar.size);
      sidebarAtPress.current = null;
      sidebar.props._onResizeEnd();
    },
    _onResizeCancel: () => {
      sidebarAtPress.current = null;
      sidebar.props._onResizeCancel?.();
    },
  };
  const isSidebarLimited = !isSidebarCollapsed && fit.sidebarDragRoom < SIDEBAR_SIZE.max;

  if (!fit.isTooNarrowForSidebar && isSidebarOverlayOpen) setSidebarOverlayOpen(false);

  const fitsBesideSettledSidebar = () => fitsWithoutWidening({ ...input, sidebar: loadSavedSidebarWidth() });
  if (isDetailWidened && detailAtPress === null && (!isDetailOpen || fitsBesideSettledSidebar()))
    setDetailWidened(false);

  const sidebarRef = useRef<HTMLDivElement>(null);
  const [sidebarSlide, setSidebarSlide] = useState<Animation | null>(null);
  return {
    sidebarHandle: isSidebarLimited ? sidebarHandleWithinRoom : sidebar.props,
    detailHandle,
    fit,
    isSidebarShown: isSidebarBeside || isSidebarOverlayOpen,
    hasSidebarDivider: isSidebarBeside || sidebarSlide !== null,
    sidebarInnerWidth: Math.min(lastExpandedSidebarWidth, fit.sidebarRoom),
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
    isCenterHiddenIn: (next) => fitPanels({ ...input, view: next }).isCenterHidden,
    isCompactRows: fit.center < COMPACT_ROWS_BELOW,
  };
}
