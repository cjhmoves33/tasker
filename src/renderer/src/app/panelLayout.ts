export const SIDEBAR_SIZE = { default: 272, min: 200, max: 420 };
export const DETAIL_SIZE = { default: 360, min: 300, max: 560 };

export const CENTER_VIEWS = ["checklist", "calendar", "timeline"] as const;
export type CenterView = (typeof CENTER_VIEWS)[number];

/**
 * 가운데 칸이 지킬 최소 폭. 체크리스트: 줄 끝 라벨을 줄인 뒤 할 일 이름이 300px 넘게 남는 폭.
 * 캘린더: 월 뷰 하루 칸 100px(7칸 + 좌우 여백 16px씩). 하루짜리 업무 막대에 이름과 D-n이 함께 들어가는 폭이다.
 * 타임라인: 업무 이름 칸(240) + 2주(하루 칸 32 × 14, views/timeline.css).
 */
const CENTER_MIN: Record<CenterView, number> = {
  checklist: 440,
  calendar: 7 * 100 + 32,
  timeline: 240 + 14 * 32,
};

export const hasSidebar = (view: CenterView) => view !== "timeline";

/** 가운데 칸이 이보다 좁으면 할 일·업무 줄 끝 라벨을 줄인다(우선순위는 아이콘만, 밀림은 날짜 없이, 남은 기간은 D-n만) */
export const COMPACT_ROWS_BELOW = 600;

type PanelFitInput = {
  /** 사이드바 · 가운데 칸 · 상세 패널이 나눌 폭 */
  available: number;
  view: CenterView;
  /** 사용자가 고른 사이드바 폭 */
  sidebar: number;
  /** 사용자가 사이드바를 접었는지 */
  isSidebarCollapsed: boolean;
  /** 좁아서 숨긴 사이드바를 사용자가 다시 열었는지 */
  isSidebarKept: boolean;
  /** 사용자가 고른 상세 패널 폭. 패널이 닫혀 있으면 null */
  detail: number | null;
};

export type PanelFit = {
  /** 사이드바를 접은 것이 아니라 좁아서 숨겨야 하는 폭인지(사용자가 다시 열었어도 true) */
  isSqueezed: boolean;
  /** 좁아서 사이드바를 숨겼는지 */
  isSidebarHidden: boolean;
  /** 그릴 상세 패널 폭. 패널이 닫혀 있으면 0 */
  detailWidth: number;
  /** 남는 가운데 칸 폭 */
  center: number;
};

export function fitPanels({
  available,
  view,
  sidebar,
  isSidebarCollapsed,
  isSidebarKept,
  detail,
}: PanelFitInput): PanelFit {
  const min = CENTER_MIN[view];
  const isCollapsed = isSidebarCollapsed || !hasSidebar(view);
  const detailWanted = detail ?? 0;
  const isSqueezed = !isCollapsed && available - sidebar - detailWanted < min;
  const isSidebarHidden = isSqueezed && !isSidebarKept;
  const sidebarWidth = isCollapsed || isSidebarHidden ? 0 : sidebar;
  const detailWidth = detail === null ? 0 : Math.min(detail, Math.max(DETAIL_SIZE.min, available - sidebarWidth - min));
  return { isSqueezed, isSidebarHidden, detailWidth, center: available - sidebarWidth - detailWidth };
}
