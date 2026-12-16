export const SIDEBAR_SIZE = { default: 272, min: 200, max: 420 };
export const DETAIL_SIZE = { default: 360, min: 332, max: 560 };

export const CENTER_VIEWS = ["checklist", "calendar", "timeline"] as const;
export type CenterView = (typeof CENTER_VIEWS)[number];

const MONTH_DAY_CELL_MIN = 100;
const CALENDAR_SIDE_PADDING = 16;
const TIMELINE_NAME_COLUMN = 320;
const TIMELINE_DAY_CELL = 32;
const TIMELINE_MIN_DAYS = 14;

const CENTER_MIN: Record<CenterView, number> = {
  checklist: 440,
  calendar: 7 * MONTH_DAY_CELL_MIN + 2 * CALENDAR_SIDE_PADDING,
  timeline: TIMELINE_NAME_COLUMN + TIMELINE_MIN_DAYS * TIMELINE_DAY_CELL,
};

export const hasSidebar = (view: CenterView) => view !== "timeline";

export const COMPACT_ROWS_BELOW = 600;

type PanelFitInput = {
  available: number;
  view: CenterView;
  sidebar: number;
  isSidebarCollapsed: boolean;
  isSidebarReopenedWhileNarrow: boolean;
  openDetailWidth: number | null;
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
}: PanelFitInput): PanelFit {
  const min = CENTER_MIN[view];
  const isCollapsed = isSidebarCollapsed || !hasSidebar(view);
  const detailWanted = openDetailWidth ?? 0;
  const isTooNarrowForSidebar = !isCollapsed && available - sidebar - detailWanted < min;
  const isSidebarHidden = isTooNarrowForSidebar && !isSidebarReopenedWhileNarrow;
  const sidebarWidth = isCollapsed || isSidebarHidden ? 0 : sidebar;
  const detailWidth =
    openDetailWidth === null ? 0 : Math.min(openDetailWidth, Math.max(DETAIL_SIZE.min, available - sidebarWidth - min));
  return { isTooNarrowForSidebar, isSidebarHidden, detailWidth, center: available - sidebarWidth - detailWidth };
}
