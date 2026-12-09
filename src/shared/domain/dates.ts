import { addDays, format, parseISO } from 'date-fns'
import type { ISODate, LocalDateTime } from './types'

/** Date → 'yyyy-MM-dd' (로컬 날짜) */
export const toISODate = (date: Date): ISODate => format(date, 'yyyy-MM-dd')

/** Date → 'yyyy-MM-ddTHH:mm:ss' (로컬 시각) */
export const toLocalDateTime = (date: Date): LocalDateTime => format(date, "yyyy-MM-dd'T'HH:mm:ss")

/** 'yyyy-MM-dd'에 n일을 더한 'yyyy-MM-dd' */
export const addISODays = (iso: ISODate, n: number): ISODate => toISODate(addDays(parseISO(iso), n))
