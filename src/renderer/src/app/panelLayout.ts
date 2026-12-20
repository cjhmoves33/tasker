export const SIDEBAR_SIZE = { default: 272, min: 200, max: 420 };
export const DETAIL_SIZE = { default: 360, min: 332, max: 560 };

export const CENTER_VIEWS = ["checklist", "calendar", "timeline"] as const;
export type CenterView = (typeof CENTER_VIEWS)[number];

const MONTH_DAY_CELL_MIN = 100;
const TIMELINE_NAME_COLUMN = 320;
const TIMELINE_DAY_CELL = 32;
const TIMELINE_MIN_DAYS = 14;

const CENTER_MIN: Record<CenterView, number> = {
  checklist: 440,
  calendar: 7 * MONTH_DAY_CELL_MIN,
  timeline: TIMELINE_NAME_COLUMN + TIMELINE_MIN_DAYS * TIMELINE_DAY_CELL,
};

const CENTER_MIN_FOR_DRAGGED_DETAIL = CENTER_MIN.checklist;
const DRAG_THRESHOLD_PX = 5;

export const hasSidebar = (view: CenterView) => view !== "timeline";

export const COMPACT_ROWS_BELOW = 600;

type PanelFitInput = {
  available: number;
  view: CenterView;
  sidebar: number;
  isSidebarCollapsed: boolean;
  isSidebarReopenedWhileNarrow: boolean;
  openDetailWidth: number | null;
  isDetailWidenedWhileNarrow: boolean;
};

export type PanelFit = {
  isTooNarrowForSidebar: boolean;
  isSidebarHidden: boolean;
  detailWidth: number;
  center: number;
};

export function fitPanels({
  available,
  view,
  sidebar,
  isSidebarCollapsed,
  isSidebarReopenedWhileNarrow,
  openDetailWidth,
  isDetailWidenedWhileNarrow,
}: PanelFitInput): PanelFit {
  const min = CENTER_MIN[view];
  const isCollapsed = isSidebarCollapsed || !hasSidebar(view);
  const detailWanted = openDetailWidth ?? 0;
  const isTooNarrowForSidebar = !isCollapsed && available - sidebar - detailWanted < min;
  const isSidebarHidden = isTooNarrowForSidebar && !isSidebarReopenedWhileNarrow;
  const sidebarWidth = isCollapsed || isSidebarHidden ? 0 : sidebar;
  const minBesideDetail = isDetailWidenedWhileNarrow ? CENTER_MIN_FOR_DRAGGED_DETAIL : min;
  const detailWidth =
    openDetailWidth === null
      ? 0
      : Math.min(openDetailWidth, Math.max(DETAIL_SIZE.min, available - sidebarWidth - minBesideDetail));
  return { isTooNarrowForSidebar, isSidebarHidden, detailWidth, center: available - sidebarWidth - detailWidth };
}

export type DetailAtPress = { chosen: number; shown: number; isSidebarReopened: boolean };

export function dragDetail({
  available,
  sidebar,
  from,
  delta,
}: {
  available: number;
  sidebar: number;
  from: DetailAtPress;
  delta: number;
}): { chosen: number; isResized: boolean; isSidebarReopened: boolean } {
  const roomBeside = (sidebarWidth: number) => available - sidebarWidth - CENTER_MIN_FOR_DRAGGED_DETAIL;
  const isSidebarInTheWay = from.isSidebarReopened && roomBeside(sidebar) < DETAIL_SIZE.default;
  const room = roomBeside(from.isSidebarReopened && !isSidebarInTheWay ? sidebar : 0);
  const wouldLoseByShakyClick = isSidebarInTheWay || from.chosen !== from.shown;
  const moved = wouldLoseByShakyClick && Math.abs(delta) < DRAG_THRESHOLD_PX ? 0 : delta;
  const width = Math.min(Math.max(from.shown + moved, DETAIL_SIZE.min), Math.max(from.shown, room));
  const isResized = width !== from.shown;
  return {
    chosen: isResized ? width : from.chosen,
    isResized,
    isSidebarReopened: from.isSidebarReopened && !(isSidebarInTheWay && width > from.shown),
  };
}
