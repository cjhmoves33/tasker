import { type ResizableProps, type ResizableRegion, useResizable } from "@astryxdesign/core/Resizable";
import { type RefObject, useEffect, useRef, useState } from "react";
import {
  COMPACT_ROWS_BELOW,
  type CenterView,
  DETAIL_SIZE,
  type PanelFit,
  SIDEBAR_SIZE,
  fitPanels,
} from "./panelLayout";
import { slideWidth } from "./slideWidth";
import { DETAIL_SIZE_KEY, SIDEBAR_SIZE_KEY, loadSidebarCollapsed, saveSidebarCollapsed } from "./uiPrefs";

type Panels = {
  layoutRef: (el: HTMLDivElement | null) => void;
  sidebar: ResizableRegion;
  detailHandle: { resizable: ResizableProps; isDisabled: boolean };
  fit: PanelFit;
  isSidebarShown: boolean;
  hasSidebarDivider: boolean;
  sidebarWidth: number;
  sidebarRef: RefObject<HTMLDivElement | null>;
  toggleSidebar: () => void;
  isCompactRows: boolean;
};

export function usePanels(view: CenterView, isDetailOpen: boolean): Panels {
  const [layoutEl, layoutRef] = useState<HTMLDivElement | null>(null);
  const [available, setAvailable] = useState<number | null>(null);
  useEffect(() => {
    if (!layoutEl) return;
    const observer = new ResizeObserver(([entry]) => setAvailable(entry.contentRect.width));
    observer.observe(layoutEl);
    return () => observer.disconnect();
  }, [layoutEl]);

  const [isSidebarCollapsed, setSidebarCollapsed] = useState(loadSidebarCollapsed);
  const [isSidebarReopenedWhileNarrow, setSidebarReopenedWhileNarrow] = useState(false);
  const [lastExpandedSidebarWidth, setLastExpandedSidebarWidth] = useState(SIDEBAR_SIZE.default);
  const detail = useResizable({
    defaultSize: DETAIL_SIZE.default,
    minSize: DETAIL_SIZE.min,
    maxSize: DETAIL_SIZE.max,
    autoSaveId: DETAIL_SIZE_KEY,
  });

  const input = {
    available: available ?? Number.POSITIVE_INFINITY,
    view,
    sidebar: lastExpandedSidebarWidth,
    isSidebarCollapsed,
    isSidebarReopenedWhileNarrow,
    openDetailWidth: isDetailOpen ? detail.size : null,
  };
  const fit = fitPanels(input);
  const isDetailShrunk = isDetailOpen && fit.detailWidth < detail.size;
  const isDetailStuckAtMin = isDetailShrunk && fit.detailWidth === DETAIL_SIZE.min;
  const [hiddenDetailWidthAtPress, setHiddenDetailWidthAtPress] = useState<number | null>(null);
  const isResizingDetail = hiddenDetailWidthAtPress !== null;
  const detailHandleProps: ResizableProps = {
    ...detail.props,
    _size: fit.detailWidth,
    _onResizeStart: () => {
      setHiddenDetailWidthAtPress(detail.size - fit.detailWidth);
      detail.props._onResizeStart();
    },
    _onResizeMove: (delta) => {
      const hiddenWidth = hiddenDetailWidthAtPress ?? detail.size - fit.detailWidth;
      const isWideningShrunk = hiddenWidth > 0 && delta >= 0;
      detail.props._onResizeMove(isWideningShrunk ? 0 : delta - hiddenWidth);
    },
    _onResizeEnd: () => {
      setHiddenDetailWidthAtPress(null);
      detail.props._onResizeEnd();
    },
    _onResizeCancel: () => {
      setHiddenDetailWidthAtPress(null);
      detail.props._onResizeCancel?.();
    },
  };

  const setCollapsed = (value: boolean) => {
    setSidebarCollapsed(value);
    saveSidebarCollapsed(value);
  };
  const open = () => {
    if (isSidebarCollapsed) setCollapsed(false);
    if (fitPanels({ ...input, isSidebarCollapsed: false }).isTooNarrowForSidebar) setSidebarReopenedWhileNarrow(true);
  };
  const collapse = () => {
    setCollapsed(true);
    setSidebarReopenedWhileNarrow(false);
  };
  const sidebar = useResizable({
    defaultSize: SIDEBAR_SIZE.default,
    minSize: SIDEBAR_SIZE.min,
    maxSize: SIDEBAR_SIZE.max,
    autoSaveId: SIDEBAR_SIZE_KEY,
    collapsible: true,
    isCollapsed: isSidebarCollapsed || fit.isSidebarHidden,
    onCollapseChange: (isCollapsed) => {
      if (isCollapsed) collapse();
      else open();
    },
    onSizeChange: (size) => {
      if (size > 0) setLastExpandedSidebarWidth(size);
    },
  });
  if (sidebar.size > 0 && sidebar.size !== lastExpandedSidebarWidth) setLastExpandedSidebarWidth(sidebar.size);

  if (!fit.isTooNarrowForSidebar && isSidebarReopenedWhileNarrow && !isResizingDetail) {
    setSidebarReopenedWhileNarrow(false);
  }

  const isSidebarShown = !isSidebarCollapsed && !fit.isSidebarHidden;
  const sidebarRef = useRef<HTMLDivElement>(null);
  const [sidebarSlide, setSidebarSlide] = useState<Animation | null>(null);
  return {
    layoutRef,
    sidebar,
    detailHandle: { resizable: detailHandleProps, isDisabled: isDetailStuckAtMin },
    fit,
    isSidebarShown,
    hasSidebarDivider: isSidebarShown || sidebarSlide !== null,
    sidebarWidth: lastExpandedSidebarWidth,
    sidebarRef,
    toggleSidebar: () => {
      const slide = slideWidth(sidebarRef.current, isSidebarShown ? collapse : open);
      setSidebarSlide(slide);
      if (slide) slide.onfinish = slide.oncancel = () => setSidebarSlide((now) => (now === slide ? null : now));
    },
    isCompactRows: fit.center < COMPACT_ROWS_BELOW,
  };
}
