/** 'yyyy-MM-dd' 로컬 날짜 */
export type ISODate = string
/** 'yyyy-MM-ddTHH:mm:ss' 로컬 시각 */
export type LocalDateTime = string

/** 리스트 */
export type Area = { id: string; name: string; createdAt: LocalDateTime }

/** 업무 */
export type Project = {
  id: string
  name: string
  areaId: string | null
  start: ISODate | null
  due: ISODate
  memo: string
  completedAt: LocalDateTime | null
  createdAt: LocalDateTime
}

/** 할 일 */
export type Task = {
  id: string
  title: string
  projectId: string | null
  scheduled: ISODate | null
  time: string | null
  memo: string
  completedAt: LocalDateTime | null
  createdAt: LocalDateTime
}

export type Data = { version: 1; areas: Area[]; projects: Project[]; tasks: Task[] }

export const emptyData = (): Data => ({ version: 1, areas: [], projects: [], tasks: [] })

/** 시계와 ID 생성기. 바깥에서 넣는다. */
export type Ctx = { today: ISODate; now: LocalDateTime; newId: () => string }

export type Remaining = {
  days: number
  label: string
  businessDays: number
  state: 'overdue' | 'soon' | 'normal'
}

export type Progress = { done: number; total: number }
