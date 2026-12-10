import type { ISODateString } from '@astryxdesign/core/Calendar'
import type { ISOTimeString } from '@astryxdesign/core/TimeInput'
import { format, parseISO } from 'date-fns'
import { ko } from 'date-fns/locale'
import {
  type Data,
  type DomainErrorCode,
  type Group,
  type ISODate,
  type Priority,
  type Progress,
  type Recurrence,
  type Remaining,
  SOON_DAYS,
  type Scope,
  addISODays,
} from '../../../shared/domain'

export const UNCLASSIFIED_LABEL = '미분류'
export const INBOX_LABEL = '기본함'

/** 붙은 태그 이름: #회의 #대기 중 */
export const tagsText = (tags: { name: string }[]) => tags.map((t) => `#${t.name}`).join(' ')

/** 반복 규칙의 종류 이름과 간격의 단위 */
export const RECURRENCE_LABEL: Record<Recurrence['kind'], string> = { daily: '매일', weekly: '매주', monthly: '매월', yearly: '매년' }
export const INTERVAL_UNIT: Record<Recurrence['kind'], string> = { daily: '일마다', weekly: '주마다', monthly: '개월마다', yearly: '년마다' }
/** 요일 이름. 1=월 … 7=일 순서다 */
export const WEEKDAY_LABEL = ['월', '화', '수', '목', '금', '토', '일'] as const

/** 매월·매년 반복이 기억하는 날짜: 매월 31일 · 그 날짜가 없는 달은 말일 */
export function anchorText(rule: Extract<Recurrence, { kind: 'monthly' | 'yearly' }>): string {
  if (rule.kind === 'monthly') return `매월 ${rule.monthDay}일${rule.monthDay > 28 ? ' · 그 날짜가 없는 달은 말일' : ''}`
  return `매년 ${rule.month}월 ${rule.monthDay}일${rule.month === 2 && rule.monthDay === 29 ? ' · 평년에는 2월 28일' : ''}`
}

/** 우선순위 이름 */
export const PRIORITY_LABEL: Record<Priority, string> = { high: '높음', medium: '보통', low: '낮음', none: '없음' }

/** 도메인의 날짜·시각 문자열을 Astryx 입력 컴포넌트의 타입으로 넘긴다. 형식은 도메인이 보장한다. */
export const asDate = (iso: string | null | undefined) => (iso ?? undefined) as ISODateString | undefined
export const asTime = (hhmm: string | null | undefined) => (hhmm ?? undefined) as ISOTimeString | undefined

/** 12월 10일 (목) */
export const dayLabel = (iso: ISODate) => format(parseISO(iso), 'M월 d일 (EEE)', { locale: ko })
/** 12/10 */
export const shortDate = (iso: ISODate) => format(parseISO(iso), 'M/d')

export function relativeDay(iso: ISODate, today: ISODate): string {
  if (iso === today) return '오늘'
  if (iso === addISODays(today, 1)) return '내일'
  return dayLabel(iso)
}

/** 3/10 */
export const progressText = (p: Progress) => `${p.done}/${p.total}`

/** D-5 · 영업일 3 (마감이 지났거나 오늘이면 D 표기만). 마감이 있는 해의 공휴일 목록이 없으면 뒤에 알린다 */
export function remainingText(r: Remaining): string {
  if (r.days <= 0) return r.label
  return `${r.label} · 영업일 ${r.businessDays}${r.noHolidayInfo ? ' · 공휴일 정보 없음' : ''}`
}

export function groupTitle(group: Group, today: ISODate): string {
  switch (group.kind) {
    case 'slipped':
      return '밀린 할 일'
    case 'scheduled':
      return '오늘'
    case 'date':
      return group.date === today ? `${dayLabel(group.date!)} · 오늘` : dayLabel(group.date!)
    case 'done':
      return '완료'
    case 'overdue':
      return '마감 초과'
    case 'soon':
      return `D-${SOON_DAYS} 이내`
    case 'later':
      return '그 뒤'
    case 'open':
      return '진행 중'
    case 'completedOn':
      return `${dayLabel(group.date!)} 완료`
    case 'deletedOn':
      return `${dayLabel(group.date!)} 삭제`
  }
}

export function scopeTitle(scope: Scope, data: Data): string {
  switch (scope.kind) {
    case 'today':
      return '오늘'
    case 'next7':
      return '다음 7일'
    case 'deadlines':
      return '마감 임박'
    case 'inbox':
      return INBOX_LABEL
    case 'unclassified':
      return UNCLASSIFIED_LABEL
    case 'completed':
      return '완료 목록'
    case 'trash':
      return '휴지통'
    case 'area':
      return data.areas.find((a) => a.id === scope.areaId)?.name ?? '리스트'
    case 'project':
      return data.projects.find((p) => p.id === scope.projectId)?.name ?? '업무'
    case 'tag':
      return tagsText([data.tags.find((t) => t.id === scope.tagId) ?? { name: '태그' }])
  }
}

export function errorMessage(code: DomainErrorCode): string {
  switch (code) {
    case 'name-required':
      return '이름을 입력해 주세요.'
    case 'due-required':
      return '업무에는 마감이 필요합니다.'
    case 'start-after-due':
      return '시작일이 마감보다 늦을 수 없습니다.'
    case 'not-found':
      return '대상을 찾을 수 없습니다.'
    case 'not-allowed':
      return '여기서는 추가할 수 없습니다.'
    case 'invalid-date':
      return '달력에 없는 날짜입니다.'
    case 'project-completed':
      return '완료된 업무에는 할 일을 넣을 수 없습니다. 업무를 먼저 되돌려 주세요.'
    case 'invalid-priority':
      return '우선순위는 높음·보통·낮음·없음 중 하나입니다.'
    case 'tag-exists':
      return '같은 이름의 태그가 이미 있습니다.'
    case 'invalid-recurrence':
      return '반복 규칙이 올바르지 않습니다.'
    case 'recurrence-needs-date':
      return '반복 할 일에는 예정일이 필요합니다. 예정일을 지우려면 반복을 먼저 꺼 주세요.'
    case 'task-completed':
      return '완료한 할 일에는 반복 규칙을 정할 수 없습니다.'
    case 'not-movable':
      return '완료한 것은 끌어 옮길 수 없습니다.'
  }
}

/** 리스트별 색. 리스트 순서대로 돌려 쓴다. 미분류·기본함은 회색. */
const HUES = ['blue', 'green', 'purple', 'orange', 'teal', 'pink', 'cyan', 'yellow', 'red'] as const
export type Hue = (typeof HUES)[number] | 'gray'
export function hueOf(data: Data, areaId: string | null): Hue {
  const i = data.areas.findIndex((a) => a.id === areaId)
  return i < 0 ? 'gray' : HUES[i % HUES.length]
}
