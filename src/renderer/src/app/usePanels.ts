import { type ResizableRegion, useResizable } from "@astryxdesign/core/Resizable";
import { useEffect, useState } from "react";
import {
  COMPACT_ROWS_BELOW,
  type CenterView,
  DETAIL_SIZE,
  type PanelFit,
  SIDEBAR_SIZE,
  fitPanels,
} from "./panelLayout";
import { DETAIL_SIZE_KEY, SIDEBAR_SIZE_KEY } from "./uiPrefs";

type Panels = {
  layoutRef: (el: HTMLDivElement | null) => void;
  sidebar: ResizableRegion;
  detail: ResizableRegion;
  fit: PanelFit;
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

  const [sidebarMax, setSidebarMax] = useState(SIDEBAR_SIZE.max);
  const sidebar = useResizable({
    defaultSize: SIDEBAR_SIZE.default,
    minSize: SIDEBAR_SIZE.min,
    maxSize: sidebarMax,
    autoSaveId: SIDEBAR_SIZE_KEY,
  });
  const detail = useResizable({
    defaultSize: DETAIL_SIZE.default,
    minSize: DETAIL_SIZE.min,
    maxSize: DETAIL_SIZE.max,
    autoSaveId: DETAIL_SIZE_KEY,
  });

  const fit = fitPanels({
    available: available ?? Number.POSITIVE_INFINITY,
    view,
    sidebar: sidebar.size,
    openDetailWidth: isDetailOpen ? detail.size : null,
  });
  if (fit.sidebarMax !== sidebarMax) setSidebarMax(fit.sidebarMax);

  return { layoutRef, sidebar, detail, fit, isCompactRows: fit.center < COMPACT_ROWS_BELOW };
}
