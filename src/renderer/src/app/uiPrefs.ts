import { CALENDAR_PERIODS, type CalendarPeriod } from '../views/CalendarView'

// 화면 설정: 앱 데이터(Data)가 아니라 이 컴퓨터에서 마지막에 본 뷰 같은 보기 상태다.
// 실행 취소 대상이 아니고 data.json에 들어가지 않는다. 브라우저 저장소(localStorage, Electron의 userData 폴더 안)에 둔다.
const CALENDAR_PERIOD_KEY = 'tasker.calendarPeriod'

/** 마지막에 본 캘린더의 월·주·일 뷰. 처음이거나 읽을 수 없으면 월 뷰 */
export function loadCalendarPeriod(): CalendarPeriod {
  try {
    const saved = localStorage.getItem(CALENDAR_PERIOD_KEY)
    return CALENDAR_PERIODS.find((p) => p === saved) ?? 'month'
  } catch {
    return 'month'
  }
}

export function saveCalendarPeriod(period: CalendarPeriod): void {
  try {
    localStorage.setItem(CALENDAR_PERIOD_KEY, period)
  } catch {
    // 화면 설정을 못 남겨도 앱 데이터에는 영향이 없다. 다음에 월 뷰로 시작할 뿐이다
  }
}
