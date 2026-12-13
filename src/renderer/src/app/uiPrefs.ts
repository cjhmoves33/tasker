import { CALENDAR_PERIODS, type CalendarPeriod } from "../views/CalendarView";

// 화면 설정: 앱 데이터(Data)가 아니라 이 컴퓨터에서 마지막에 본 뷰 같은 보기 상태다.
// 실행 취소 대상이 아니고 data.json에 들어가지 않는다. 브라우저 저장소(localStorage, Electron의 userData 폴더 안)에 둔다.
const CALENDAR_PERIOD_KEY = "tasker.calendarPeriod";

/** 마지막에 본 캘린더의 월·주·일 뷰. 처음이거나 읽을 수 없으면 월 뷰 */
export function loadCalendarPeriod(): CalendarPeriod {
  try {
    const saved = localStorage.getItem(CALENDAR_PERIOD_KEY);
    return CALENDAR_PERIODS.find((p) => p === saved) ?? "month";
  } catch {
    return "month";
  }
}

export function saveCalendarPeriod(period: CalendarPeriod): void {
  try {
    localStorage.setItem(CALENDAR_PERIOD_KEY, period);
  } catch {
    // 화면 설정을 못 남겨도 앱 데이터에는 영향이 없다. 다음에 월 뷰로 시작할 뿐이다
  }
}

// 사이드바·상세 패널 폭은 Astryx useResizable의 autoSaveId가 같은 localStorage에 둔다(키 `astryx-resizable:` + 아래 값).
// 사이드바를 접었는지는 앱이 따로 둔다: 좁아서 잠시 숨긴 것(app/panelLayout)과 섞이지 않게 접기를 앱이 쥐고(controlled) 있어서다
export const SIDEBAR_SIZE_KEY = "tasker.sidebar";
export const DETAIL_SIZE_KEY = "tasker.detailPanel";
const SIDEBAR_COLLAPSED_KEY = "tasker.sidebarCollapsed";

/** 사용자가 사이드바를 접어 두었는지. 처음이거나 읽을 수 없으면 펼친 채 */
export function loadSidebarCollapsed(): boolean {
  try {
    return localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === "true";
  } catch {
    return false;
  }
}

export function saveSidebarCollapsed(isCollapsed: boolean): void {
  try {
    localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(isCollapsed));
  } catch {
    // 못 남기면 다음에 펼친 채로 시작할 뿐이다
  }
}
