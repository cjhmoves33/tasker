// 좁은 창의 틀 (2026-12-11 UI 점검 D1·D2). 왼쪽 막대(56) 오른쪽 자리를 사이드바 · 가운데 칸 · 상세 패널이 나눈다.
// 사이드바와 상세 패널은 끌어서 폭을 바꾸고(useResizable, 크기는 화면 설정으로 기억), 사이드바는 접을 수 있다.
// 가운데 칸이 뷰마다 정한 최소 폭보다 좁아지면 아래 순서로 자리를 내준다. 사용자가 고른 폭은 바꾸지 않고 그리는 폭만 줄인다.
//   1. 사이드바를 잠시 숨긴다(사용자가 접은 것과 따로 둔다. 넓어지거나 상세 패널이 닫히면 돌아온다)
//   2. 그래도 좁으면 상세 패널을 최소 폭까지 줄여 그린다
// 사용자가 숨겨진 사이드바를 다시 열면(왼쪽 막대 버튼이나 끌기) 그대로 둔다. 그때 모자란 폭은 상세 패널이 최소 폭까지 내준다.
// 타임라인 뷰는 사이드바가 없어(spec-v3 "타임라인 뷰 화면") 2만 한다.

export const SIDEBAR_SIZE = { default: 272, min: 200, max: 420 }
export const DETAIL_SIZE = { default: 360, min: 300, max: 560 }

export type CenterView = 'checklist' | 'calendar' | 'timeline'

/**
 * 가운데 칸이 지킬 최소 폭. 체크리스트: 줄 끝 라벨을 줄인 뒤 할 일 제목이 300px 넘게 남는 폭.
 * 캘린더: 월 뷰 하루 칸 100px(7칸 + 좌우 여백 16px씩). 하루짜리 업무 막대에 이름과 D-n이 함께 들어가는 폭이다.
 * 960px 창에서 상세 패널을 열면 사이드바를 숨기고 패널을 최소 폭(300)으로 그려도 604px(하루 칸 약 81px)까지만 닿는다.
 * 타임라인: 업무 이름 칸(240) + 2주(하루 칸 32 × 14, views/timeline.css). 960px 창에서 상세 패널을 열면 604px(시간축 약 11일)까지만 닿는다
 */
export const CENTER_MIN: Record<CenterView, number> = { checklist: 440, calendar: 7 * 100 + 32, timeline: 240 + 14 * 32 }

/** 사이드바(범위·걸러 보기)가 있는 뷰. 타임라인은 리스트별로 묶여 있어 걸러 보기 사이드바가 없다 */
export const hasSidebar = (view: CenterView) => view !== 'timeline'

/** 가운데 칸이 이보다 좁으면 할 일·업무 줄 끝 라벨을 줄인다(우선순위는 아이콘만, 밀림은 날짜 없이, 남은 기간은 D-n만) */
export const COMPACT_ROWS_BELOW = 600

export type PanelFitInput = {
  /** 사이드바 · 가운데 칸 · 상세 패널이 나눌 폭 */
  available: number
  view: CenterView
  /** 사용자가 고른 사이드바 폭 */
  sidebar: number
  /** 사용자가 사이드바를 접었는지 */
  isSidebarCollapsed: boolean
  /** 좁아서 숨긴 사이드바를 사용자가 다시 열었는지 */
  isSidebarKept: boolean
  /** 사용자가 고른 상세 패널 폭. 패널이 닫혀 있으면 null */
  detail: number | null
}

export type PanelFit = {
  /** 사이드바를 접은 것이 아니라 좁아서 숨겨야 하는 폭인지(사용자가 다시 열었어도 true) */
  isSqueezed: boolean
  /** 좁아서 사이드바를 숨겼는지 */
  isSidebarHidden: boolean
  /** 그릴 상세 패널 폭. 패널이 닫혀 있으면 0 */
  detailWidth: number
  /** 남는 가운데 칸 폭 */
  center: number
}

export function fitPanels({ available, view, sidebar, isSidebarCollapsed, isSidebarKept, detail }: PanelFitInput): PanelFit {
  const min = CENTER_MIN[view]
  // 사이드바가 없는 뷰는 숨길 사이드바도 없다. 사용자가 접어 둔 것(다른 뷰에서 쓴다)도 그대로 둔다
  if (!hasSidebar(view)) {
    const detailWidth = detail === null ? 0 : Math.min(detail, Math.max(DETAIL_SIZE.min, available - min))
    return { isSqueezed: false, isSidebarHidden: false, detailWidth, center: available - detailWidth }
  }
  const detailWanted = detail ?? 0
  const isSqueezed = !isSidebarCollapsed && available - sidebar - detailWanted < min
  const isSidebarHidden = isSqueezed && !isSidebarKept
  const sidebarWidth = isSidebarCollapsed || isSidebarHidden ? 0 : sidebar
  const detailWidth = detail === null ? 0 : Math.min(detail, Math.max(DETAIL_SIZE.min, available - sidebarWidth - min))
  return { isSqueezed, isSidebarHidden, detailWidth, center: available - sidebarWidth - detailWidth }
}
