// 도메인 모듈의 공개 인터페이스 (docs/design/modules.md 1장)
export * from './types'
export { apply, DomainError, TRASH_KEEP_DAYS, type Command, type DomainErrorCode } from './apply'
export { addISODays, toISODate, toLocalDateTime } from './dates'
export { daysOffYear, type CalendarDay, type DayOffEntry, type DaysOffYear } from './daysOff'
export { purgeExpiredTrash, record, redo, startHistory, undo, type UndoHistory } from './history'
export { MAX_INTERVAL } from './recurrence'
export { SOON_DAYS } from './remaining'
export {
  homeScopeOf,
  resolveScope,
  scopeView,
  type Group,
  type GroupKind,
  type ProjectRow,
  type QuickAddSpec,
  type Row,
  type Scope,
  type ScopeView,
  type TaskRow,
} from './scopes'
export {
  calendar,
  detail,
  search,
  sidebar,
  FILTER_INBOX,
  FILTER_UNCLASSIFIED,
  type CalendarFilterKey,
  type CalendarProject,
  type CalendarQuery,
  type CalendarRange,
  type CalendarTask,
  type CalendarUpcoming,
  type CalendarView,
  type Detail,
  type DetailRef,
  type ProjectNav,
  type Sidebar,
} from './queries'
