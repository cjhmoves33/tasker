export const SIDEBAR_SIZE = { default: 272, min: 200, max: 420 };
export const DETAIL_SIZE = { default: 360, min: 332, max: 560 };

export const CENTER_VIEWS = ["checklist", "calendar", "timeline"] as const;
export type CenterView = (typeof CENTER_VIEWS)[number];

export const ICON_BAR = 56;
const CENTER_MIN = 384;
const CENTER_SEEN_FROM = 100;
const HANDLE_LINE = 1;
export const ICON_BAR_AT_BOTTOM_BELOW = ICON_BAR + CENTER_MIN;
const SIDEBAR_HIDDEN_BELOW = ICON_BAR + SIDEBAR_SIZE.min + CENTER_MIN;
const DETAIL_COVERS_CENTER_BELOW = 800;

const DRAG_THRESHOLD_PX = 5;
export const SIDEBAR_COLLAPSES_BELOW = 40;

export const COMPACT_ROWS_BELOW = 600;

const TIMELINE_NAME = { min: 200, max: 320 };
const TIMELINE_TWO_WEEKS = 14 * 32;
const TIMELINE_STATUS_AS_DOT_BELOW = 260;

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(value, max));

export const hasSidebar = (view: CenterView) => view !== "timeline";

export function timelineNames(center: number): { width: number; isStatusAsDot: boolean } {
  const width = clamp(center - TIMELINE_TWO_WEEKS, TIMELINE_NAME.min, TIMELINE_NAME.max);
  return { width, isStatusAsDot: width < TIMELINE_STATUS_AS_DOT_BELOW };
}

type PanelFitInput = {
  windowWidth: number;
  view: CenterView;
  sidebar: number;
  isSidebarCollapsed: boolean;
  openDetailWidth: number | null;
  isDetailWidenedWhileNarrow: boolean;
};

export type PanelFit = {
  isIconBarAtBottom: boolean;
  isTooNarrowForSidebar: boolean;
  detailCoversCenter: boolean;
  detailOverlapsCenter: boolean;
  sidebarWidth: number;
  sidebarRoom: number;
  sidebarDragRoom: number;
  detailWidth: number;
  detailRoom: number;
  center: number;
  visibleCenter: number;
  isCenterHidden: boolean;
};

export function fitPanels({
  windowWidth,
  view,
  sidebar,
  isSidebarCollapsed,
  openDetailWidth,
  isDetailWidenedWhileNarrow,
}: PanelFitInput): PanelFit {
  const isIconBarAtBottom = windowWidth < ICON_BAR_AT_BOTTOM_BELOW;
  const isTooNarrowForSidebar = windowWidth < SIDEBAR_HIDDEN_BELOW;
  const detailCoversCenter = windowWidth < DETAIL_COVERS_CENTER_BELOW;
  const area = windowWidth - (isIconBarAtBottom ? 0 : ICON_BAR);

  const besideCenter = openDetailWidth !== null && !detailCoversCenter ? DETAIL_SIZE.min : 0;
  const sidebarRoom = Math.max(SIDEBAR_SIZE.min, area - CENTER_MIN - besideCenter);
  const keptByDetail = besideCenter > 0 && isDetailWidenedWhileNarrow ? (openDetailWidth ?? 0) : besideCenter;
  const sidebarDragRoom = Math.max(SIDEBAR_SIZE.min, area - CENTER_MIN - keptByDetail);
  const isSidebarBeside = hasSidebar(view) && !isSidebarCollapsed && !isTooNarrowForSidebar;
  const sidebarWidth = isSidebarBeside ? Math.min(sidebar, sidebarRoom) : 0;

  const besideSidebar = area - sidebarWidth;
  const handleLines = [isSidebarBeside, !detailCoversCenter].filter(Boolean).length * HANDLE_LINE;
  const detailRoom = besideSidebar - handleLines;
  const fitting = Math.max(DETAIL_SIZE.min, besideSidebar - CENTER_MIN);
  const detailBeside = Math.min(openDetailWidth ?? 0, isDetailWidenedWhileNarrow ? detailRoom : fitting);
  const isCovered = openDetailWidth !== null && detailCoversCenter;
  const detailWidth = isCovered ? detailRoom : detailBeside;

  const visibleCenter = isCovered ? 0 : besideSidebar - detailWidth;
  const center = isCovered ? besideSidebar : Math.max(visibleCenter, Math.min(CENTER_MIN, besideSidebar));
  return {
    isIconBarAtBottom,
    isTooNarrowForSidebar,
    detailCoversCenter,
    detailOverlapsCenter: !isCovered && visibleCenter < center,
    sidebarWidth,
    sidebarRoom,
    sidebarDragRoom,
    detailWidth,
    detailRoom,
    center,
    visibleCenter,
    isCenterHidden: detailCoversCenter || visibleCenter < CENTER_SEEN_FROM,
  };
}

export function fitsWithoutWidening(input: PanelFitInput): boolean {
  const besideSidebar = { ...input, view: "checklist" as const, isSidebarCollapsed: false };
  const fit = fitPanels({ ...besideSidebar, isDetailWidenedWhileNarrow: false });
  return !fit.detailCoversCenter && fit.detailWidth === input.openDetailWidth;
}

export type WidthAtPress = { chosen: number; shown: number };

const movedUnlessShaky = ({ chosen, shown }: WidthAtPress, delta: number) => {
  const wouldLoseChosen = chosen !== shown;
  return wouldLoseChosen && Math.abs(delta) < DRAG_THRESHOLD_PX ? 0 : delta;
};

export function dragDetail({ room, from, delta }: { room: number; from: WidthAtPress; delta: number }): {
  chosen: number;
  isResized: boolean;
} {
  const max = Math.max(from.shown, Math.min(DETAIL_SIZE.max, room));
  const width = clamp(from.shown + movedUnlessShaky(from, delta), DETAIL_SIZE.min, max);
  const isResized = width !== from.shown;
  return { chosen: isResized ? width : from.chosen, isResized };
}

export function dragSidebar({ room, from, delta }: { room: number; from: WidthAtPress; delta: number }): number {
  const pulled = from.shown + movedUnlessShaky(from, delta);
  if (pulled < SIDEBAR_COLLAPSES_BELOW) return pulled;
  const limit = Math.max(from.shown, room);
  const width = clamp(pulled, SIDEBAR_SIZE.min, limit);
  const isStoppedByLimit = width === limit && from.chosen > limit;
  return width === from.shown || isStoppedByLimit ? from.chosen : width;
}
