import { format } from 'date-fns'
import type { ISODate } from './types'

/** Date → 'yyyy-MM-dd' (로컬 날짜) */
export const toISODate = (date: Date): ISODate => format(date, 'yyyy-MM-dd')
