import { addDays, differenceInCalendarDays, isWeekend, parseISO } from 'date-fns'
import type { ISODate, Remaining } from './types'

/** 이 날 수 안으로 마감이 다가오면 임박으로 본다 */
export const SOON_DAYS = 3

/** 남은 기간(D-n)과 남은 영업일. 영업일은 오늘 다음 날부터 마감까지의 평일 수다. */
export function remaining(due: ISODate, today: ISODate): Remaining {
  const days = differenceInCalendarDays(parseISO(due), parseISO(today))
  let businessDays = 0
  for (let d = addDays(parseISO(today), 1); d <= parseISO(due); d = addDays(d, 1)) {
    if (!isWeekend(d)) businessDays++
  }
  return {
    days,
    label: days > 0 ? `D-${days}` : days === 0 ? 'D-Day' : `D+${-days}`,
    businessDays,
    state: days < 0 ? 'overdue' : days <= SOON_DAYS ? 'soon' : 'normal',
  }
}
