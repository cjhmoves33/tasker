import { differenceInCalendarDays, parseISO } from 'date-fns'
import { type CalendarRange, type ISODate, addISODays } from '../../../shared/domain'

// 타임라인의 시간축(spec-v3 "타임라인 뷰 화면"): 한 칸이 하루다. 날짜와 가로 위치를 바꾸는 계산은 모두 여기에 둔다.
// 화면은 칸 번호(보이는 기간 첫날이 0)로 자리를 정하고, 칸 번호를 CSS 위치로 바꾸는 것도 여기서 한다(cellOffset·cellSpan).
// 하루 폭은 timeline.css의 --tk-tl-day(토큰)이다. 픽셀이 필요한 곳(처음 스크롤, 티켓 05의 끌기)은 그려진 칸을 재서 dayWidth로 넘긴다.
// 끌기에서 픽셀을 날짜로 되돌리는 계산(하루 단위로 붙이기)도 이 파일에 더한다.

export type TimelineScale = {
  /** 보이는 기간의 첫날(칸 0) */
  from: ISODate
  /** 칸 수(보이는 기간의 날 수) */
  days: number
  /** 날짜의 칸 번호. 기간 밖이면 음수이거나 days 이상이다 */
  indexOf: (date: ISODate) => number
  /** 칸 번호의 날짜 */
  dateAt: (index: number) => ISODate
}

export function timelineScale(range: CalendarRange): TimelineScale {
  const start = parseISO(range.from)
  const indexOf = (date: ISODate) => differenceInCalendarDays(parseISO(date), start)
  return { from: range.from, days: indexOf(range.to) + 1, indexOf, dateAt: (index) => addISODays(range.from, index) }
}

/** 업무 하나가 시간축에서 차지하는 칸: 시작 칸과 칸 수. 시작일이 없으면 마감 칸 하나다(막대 없이 표시만) */
export function barCells(scale: TimelineScale, start: ISODate | null, due: ISODate): { index: number; span: number } {
  const index = scale.indexOf(start ?? due)
  return { index, span: scale.indexOf(due) - index + 1 }
}

/** 칸 번호 → 시간축 안의 가로 위치(CSS). 0.5처럼 칸 가운데도 된다 */
export const cellOffset = (index: number) => `calc(var(--tk-tl-day) * ${index})`

/** 칸 수 → 폭(CSS) */
export const cellSpan = (span: number) => `calc(var(--tk-tl-day) * ${span})`

/** 칸 번호 → 시간축 안의 가로 위치(px). dayWidth는 그려진 하루 칸의 폭이다 */
export const offsetPx = (index: number, dayWidth: number) => index * dayWidth
