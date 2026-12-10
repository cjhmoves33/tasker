import { getDay, parseISO } from 'date-fns'
import type { Data, DaysOff, HolidayList, ISODate } from './types'

/** 캘린더에 표시할 날. 공휴일이거나 쉬는 날이다 */
export type CalendarDay = {
  date: ISODate
  /** 쉬는 날이다(날짜 숫자를 빨갛게). 직접 뺀 공휴일은 false */
  dayOff: boolean
  /** 공휴일 이름. 같은 날 공휴일이 겹치면 함께 적는다. 직접 더한 날은 null */
  holiday: string | null
}

/** 쉬는 날 색인. 공휴일 목록과 데이터의 직접 입력을 합친 것이다(docs/spec-v2.md "공휴일과 쉬는 날") */
export type DaysOffIndex = {
  /** 공휴일 목록이 있는 해 */
  covers: (year: number) => boolean
  /** 쉬는 날 가운데 평일인 것, 날짜 순. 남은 영업일에서 뺄 날이다 */
  weekdaysOff: ISODate[]
  /** 공휴일이거나 쉬는 날인 날, 날짜 순 */
  days: CalendarDay[]
}

const isWeekend = (date: ISODate) => {
  const dow = getDay(parseISO(date))
  return dow === 0 || dow === 6
}

// 공휴일 목록은 앱이 켜져 있는 동안 그대로이고, daysOff는 apply가 바꿀 때만 새 객체가 된다. 둘을 키로 기억해 둔다.
const indexes = new WeakMap<HolidayList, WeakMap<DaysOff, DaysOffIndex>>()

export function daysOffOf(data: Data, holidays: HolidayList): DaysOffIndex {
  let byDaysOff = indexes.get(holidays)
  if (!byDaysOff) indexes.set(holidays, (byDaysOff = new WeakMap()))
  const cached = byDaysOff.get(data.daysOff)
  if (cached) return cached

  const names = new Map<ISODate, string>()
  for (const h of holidays.holidays) names.set(h.date, names.has(h.date) ? `${names.get(h.date)}, ${h.name}` : h.name)
  const added = new Set(data.daysOff.added)
  const removed = new Set(data.daysOff.removed)
  // 쉬는 날 = 공휴일 + 직접 더한 날 − 직접 뺀 날. 주말에 걸린 날도 쉬는 날이고, 영업일 계산에는 평일만 영향을 준다
  const isDayOff = (date: ISODate) => (names.has(date) || added.has(date)) && !removed.has(date)
  // 공휴일이거나 쉬는 날인 날. 더했다가 뺀 날처럼 둘 다 아니면 표시할 것이 없다
  const marked = [...new Set([...names.keys(), ...added])].filter((d) => names.has(d) || isDayOff(d)).sort()
  const years = new Set(holidays.years)

  const index: DaysOffIndex = {
    covers: (year) => years.has(year),
    weekdaysOff: marked.filter((d) => isDayOff(d) && !isWeekend(d)),
    days: marked.map((date) => ({ date, dayOff: isDayOff(date), holiday: names.get(date) ?? null })),
  }
  byDaysOff.set(data.daysOff, index)
  return index
}
