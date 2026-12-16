export const SIDEBAR_SIZE = { default: 272, min: 200, max: 420 };
export const DETAIL_SIZE = { default: 360, min: 332, max: 560 };

export const CENTER_VIEWS = ["checklist", "calendar", "timeline"] as const;
export type CenterView = (typeof CENTER_VIEWS)[number];

const MONTH_DAY_CELL_MIN = 100;
const CALENDAR_SIDE_PADDING = 16;
const TIMELINE_NAME_COLUMN = 240;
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
  openDetailWidth: number | null;
};

export type PanelFit = {
  isSidebarShown: boolean;
  sidebarWidth: number;
  sidebarMax: number;
  detailWidth: number;
  center: number;
};

export function fitPanels({ available, view, sidebar, openDetailWidth }: PanelFitInput): PanelFit {
  const min = CENTER_MIN[view];
  const isDetailOpen = openDetailWidth !== null;
  const room = Math.floor(available - (openDetailWidth ?? 0) - min);
  const sidebarLimit = isDetailOpen ? room : Math.max(SIDEBAR_SIZE.default, room);
  const isSidebarShown = hasSidebar(view) && (!isDetailOpen || sidebar <= room);
  const isSidebarShrunk = isSidebarShown && sidebar > sidebarLimit;
  const sidebarWidth = isSidebarShrunk ? sidebarLimit : sidebar;
  const besideSidebar = available - (isSidebarShown ? sidebarWidth : 0);
  const detailWidth = isDetailOpen ? Math.min(openDetailWidth, Math.max(DETAIL_SIZE.min, besideSidebar - min)) : 0;
  return {
    isSidebarShown,
    sidebarWidth,
    sidebarMax: isSidebarShown && !isSidebarShrunk ? Math.min(SIDEBAR_SIZE.max, sidebarLimit) : SIDEBAR_SIZE.max,
    detailWidth,
    center: besideSidebar - detailWidth,
  };
}
