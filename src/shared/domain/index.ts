// 도메인 모듈의 공개 인터페이스 (docs/design/modules.md 1장)
export * from "./types";
export {
  apply,
  DomainError,
  periodProblem,
  shiftedPeriod,
  TRASH_KEEP_DAYS,
  type Command,
  type DomainErrorCode,
  type Period,
} from "./apply";
export { dataProblem } from "./dataCheck";
export { addISODays, dateParts, isISODate, isTime, toISODate, toLocalDateTime, yearOf } from "./dates";
export { daysOffYear, isWeekend, type CalendarDay, type DayOffEntry } from "./daysOff";
export { purgeExpiredTrash, record, redo, startHistory, undo, type UndoHistory } from "./history";
export { MAX_INTERVAL } from "./recurrence";
export { SOON_DAYS } from "./remaining";
export {
  homeScopeOf,
  resolveScope,
  scopeView,
  type Group,
  type ProjectRow,
  type QuickAddSpec,
  type RestorePlace,
  type Row,
  type Scope,
  type TaskRow,
} from "./scopes";
export {
  calendar,
  dataCounts,
  detail,
  menuBar,
  MENU_BAR_LIMIT,
  nextTaskOf,
  search,
  sidebar,
  timeline,
  FILTER_INBOX,
  FILTER_UNCLASSIFIED,
  type CalendarFilterKey,
  type CalendarProject,
  type CalendarRange,
  type CalendarTask,
  type CalendarUpcoming,
  type DataCounts,
  type Detail,
  type DetailRef,
  type MenuBarGroup,
  type MenuBarTask,
  type MenuBarView,
  type ProjectNav,
  type Sidebar,
  type TimelineGroup,
  type TimelineRow,
  type TimelineView,
} from "./queries";
export { parseQuickAdd, type ParsedQuickAdd, type QuickAddRecurrence, type TextSpan } from "./quickAddSentence";
