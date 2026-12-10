import { addDays, differenceInBusinessDays, differenceInCalendarDays, parseISO } from 'date-fns'
import type { DaysOffIndex } from './daysOff'
import type { ISODate, Remaining } from './types'

/** 이 날 수 안으로 마감이 다가오면 임박으로 본다 */
export const SOON_DAYS = 3

/** 남은 기간(D-n)과 남은 영업일. 영업일은 오늘 다음 날부터 마감까지의 날 중 주말과 쉬는 날을 뺀 수다. */
export function remaining(due: ISODate, today: ISODate, off: DaysOffIndex): Remaining {
  const dueDate = parseISO(due)
  const todayDate = parseISO(today)
  const days = differenceInCalendarDays(dueDate, todayDate)
  // (오늘, 마감] 구간의 평일 수 = [내일, 마감+1) 구간의 평일 수
  const weekdays = Math.max(0, differenceInBusinessDays(addDays(dueDate, 1), addDays(todayDate, 1)))
  const weekdaysOff = off.weekdaysOff.filter((d) => d > today && d <= due).length
  return {
    days,
    label: days > 0 ? `D-${days}` : days === 0 ? 'D-Day' : `D+${-days}`,
    businessDays: weekdays - weekdaysOff,
    state: days < 0 ? 'overdue' : days <= SOON_DAYS ? 'soon' : 'normal',
    noHolidayInfo: days > 0 && !off.covers(dueDate.getFullYear()),
  }
}
