import { CheckboxInput } from '@astryxdesign/core/CheckboxInput'
import { HStack } from '@astryxdesign/core/HStack'
import { LayoutContent } from '@astryxdesign/core/Layout'
import { StatusDot } from '@astryxdesign/core/StatusDot'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import FullCalendar from '@fullcalendar/react'
import dayGridPlugin from '@fullcalendar/react/daygrid'
import koLocale from '@fullcalendar/react/locales/ko'
import classicThemePlugin from '@fullcalendar/react/themes/classic'
import timeGridPlugin from '@fullcalendar/react/timegrid'
import '@fullcalendar/react/skeleton.css'
import '@fullcalendar/react/themes/classic/theme.css'
import type { CSSProperties } from 'react'
import { useMemo } from 'react'
import {
  type CalendarDay,
  type CalendarFilterKey,
  type CalendarProject,
  type CalendarTask,
  type Data,
  type DetailRef,
  FILTER_INBOX,
  FILTER_UNCLASSIFIED,
  type ISODate,
  addISODays,
  calendar,
  toISODate,
} from '../../../shared/domain'
import { INBOX_LABEL, UNCLASSIFIED_LABEL, hueOf, remainingText } from '../app/format'
import { KOREAN_HOLIDAYS } from '../app/holidays'
import type { Dispatch } from '../app/useTasker'
import './calendar.css'

/** 캘린더 화면의 사이드바: 범위 대신 리스트로 걸러 본다(명세 3.2). */
export function CalendarFilters({ data, hidden, onHidden }: { data: Data; hidden: CalendarFilterKey[]; onHidden: (keys: CalendarFilterKey[]) => void }) {
  const filters = [
    ...data.areas.map((a) => ({ key: a.id, label: a.name })),
    { key: FILTER_UNCLASSIFIED, label: UNCLASSIFIED_LABEL },
    { key: FILTER_INBOX, label: INBOX_LABEL },
  ]
  const toggle = (key: CalendarFilterKey) => onHidden(hidden.includes(key) ? hidden.filter((k) => k !== key) : [...hidden, key])
  return (
    <VStack gap={3}>
      <Text type="label" color="secondary">
        보이는 리스트
      </Text>
      {filters.map((f) => (
        <CheckboxInput key={f.key} size="sm" label={f.label} value={!hidden.includes(f.key)} onChange={() => toggle(f.key)} />
      ))}
    </VStack>
  )
}

/** 리스트 색을 calendar.css의 변수로 넘긴다 */
function hueVars(data: Data, filterKey: CalendarFilterKey): CSSProperties {
  const hue = hueOf(data, filterKey)
  return {
    '--tk-hue-bg': `var(--color-background-${hue})`,
    '--tk-hue-edge': `var(--color-border-${hue})`,
    '--tk-hue-dot': `var(--color-icon-${hue})`,
  } as CSSProperties
}

const weekendClass = (arg: { dow: number }) => (arg.dow === 0 || arg.dow === 6 ? 'tk-weekend' : '')

type Item = { kind: 'project'; item: CalendarProject } | { kind: 'task'; item: CalendarTask }

/** 캘린더 뷰의 월·주·일 뷰. 마지막에 본 것을 기억한다(app/uiPrefs) */
export type CalendarPeriod = 'month' | 'week' | 'day'
export const CALENDAR_PERIODS: readonly CalendarPeriod[] = ['month', 'week', 'day']
const FC_VIEW: Record<CalendarPeriod, string> = { month: 'dayGridMonth', week: 'timeGridWeek', day: 'timeGridDay' }
const periodOf = (viewType: string): CalendarPeriod | undefined => CALENDAR_PERIODS.find((p) => FC_VIEW[p] === viewType)

type Props = {
  data: Data
  today: ISODate
  hidden: CalendarFilterKey[]
  period: CalendarPeriod
  onPeriodChange: (period: CalendarPeriod) => void
  onSelect: (ref: DetailRef) => void
  dispatch: Dispatch
}

export function CalendarView({ data, today, hidden, period, onPeriodChange, onSelect, dispatch }: Props) {
  // FullCalendar는 events 원소가 바뀌었는지를 객체 동일성으로 본다. 데이터가 그대로면 같은 배열을 넘긴다.
  const { events, days } = useMemo(() => {
    const cal = calendar(data, { hidden }, today, KOREAN_HOLIDAYS)
    // 쉬는 날·공휴일 표시는 날짜로 찾는다
    const days = new Map<ISODate, CalendarDay>(cal.days.map((d) => [d.date, d]))
    const events = [
      ...cal.projects.map((p) => ({
        id: p.id,
        title: p.name,
        start: p.start,
        end: addISODays(p.due, 1), // FullCalendar의 end는 배타적
        allDay: true,
        order: 0,
        entry: { kind: 'project', item: p } satisfies Item,
      })),
      // 같은 날 안의 순서는 도메인이 정한 순서(질의 결과의 순서)를 그대로 쓴다
      ...cal.tasks.map((t, i) => ({
        id: t.id,
        title: t.title,
        // 시각 있는 할 일은 주·일 뷰의 시간 칸에 30분 길이(defaultTimedEventDuration)로, 없는 것은 종일 줄에 놓인다
        start: t.time ? `${t.date}T${t.time}` : t.date,
        allDay: !t.time,
        durationEditable: false, // 할 일의 길이는 조절할 수 없다
        order: 1 + i,
        entry: { kind: 'task', item: t } satisfies Item,
      })),
    ]
    return { events, days }
  }, [data, hidden, today])

  const isTimeGrid = period !== 'month'
  // 주·일 뷰는 날짜 숫자가 머리글에 있어 쉬는 날 표시를 머리글에 붙인다. 월 뷰의 머리글은 요일뿐이고, 팝오버 머리글은 칸이 아니다
  const headerDay = (arg: { date: Date; inPopover: boolean }) => (isTimeGrid && !arg.inPopover ? days.get(toISODate(arg.date)) : undefined)

  return (
    <LayoutContent padding={4} className="tk-calendar" isScrollable={!isTimeGrid}>
      <FullCalendar
        plugins={[dayGridPlugin, timeGridPlugin, classicThemePlugin]}
        initialView={FC_VIEW[period]}
        initialDate={today}
        // now는 넘기지 않는다. 고정값을 주면 현재 시각 선이 그 날 0시에 붙는다(docs/research/fullcalendar-week-day-drag.md 1.4)
        locale={koLocale}
        firstDay={1}
        fixedWeekCount={false}
        headerToolbar={{ start: 'title', end: 'dayGridMonth,timeGridWeek,timeGridDay prev,today,next' }}
        // 월 뷰는 내용만큼 늘인다. 주·일 뷰는 높이를 정해야 시간 칸에 스크롤이 생기고 scrollTime이 듣는다(조사 1.5)
        height={isTimeGrid ? '100%' : 'auto'}
        datesSet={(info) => {
          const next = periodOf(info.view.type)
          if (next && next !== period) onPeriodChange(next)
        }}
        nowIndicator
        scrollTime="08:00:00"
        defaultTimedEventDuration="00:30:00"
        dayMaxEvents={5}
        eventDisplay="block"
        eventOrder={['order', 'start']}
        eventOrderStrict
        events={events}
        dayCellTopContent={(arg) => {
          const number = arg.dayNumberText.replace(/일$/, '')
          const holiday = days.get(toISODate(arg.date))?.holiday
          if (!holiday) return number
          // 공휴일 이름은 날짜 숫자 앞에 작게 붙인다. 좁으면 말줄임하고 툴팁으로 전체를 보인다
          return (
            <HStack gap={1} align="center" justify="end" style={{ minWidth: 0 }}>
              <Text size="2xs" color="inherit" maxLines={1}>
                {holiday}
              </Text>
              <Text color="inherit">{number}</Text>
            </HStack>
          )
        }}
        dayCellTopClass={(arg) => (days.get(toISODate(arg.date))?.dayOff ? 'tk-day-off' : '')}
        dayCellClass={weekendClass}
        dayLaneClass={weekendClass}
        dayHeaderContent={(arg) => {
          const holiday = headerDay(arg)?.holiday
          if (!holiday) return arg.text
          return (
            <HStack gap={1} align="center" justify="center" style={{ minWidth: 0 }}>
              <Text color="inherit">{arg.text}</Text>
              <Text size="2xs" color="inherit" maxLines={1}>
                {holiday}
              </Text>
            </HStack>
          )
        }}
        dayHeaderClass={(arg) => (headerDay(arg)?.dayOff ? 'tk-day-off' : '')}
        eventClick={(info) => {
          // FullCalendar는 클릭을 자체 리스너로 받으므로, 칸 안 체크박스를 누른 경우는 여기서 걸러낸다
          if ((info.jsEvent.target as HTMLElement | null)?.closest('.tk-check')) return
          onSelect({ kind: (info.event.extendedProps.entry as Item).kind, id: info.event.id })
        }}
        eventContent={(info) => {
          const entry = info.event.extendedProps.entry as Item
          if (entry.kind === 'project') {
            const p = entry.item
            // 막대는 FullCalendar가 잡은 칸 너비를 채워야 해서 직접 만든 요소로 그린다(calendar.css)
            return (
              <span className="tk-bar" data-tone={p.remaining.state} style={hueVars(data, p.filterKey)}>
                <span className="tk-bar__name">{p.name}</span>
                {/* 남은 기간은 막대 끝에 붙인다. 일 뷰는 하루만 보여서 업무 중간 날에도 붙인다 */}
                {(info.isEnd || period === 'day') && <span className="tk-bar__due">{remainingText(p.remaining)}</span>}
              </span>
            )
          }
          const t = entry.item
          return (
            <HStack gap={1} align="center" width="100%" style={{ minWidth: 0, overflow: 'hidden' }}>
              <span className="tk-dot" style={hueVars(data, t.filterKey)} />
              <span
                className="tk-check"
                // FullCalendar의 일정 요소는 Enter·Space를 eventClick으로 바꾸고 기본 동작을 막는다(조사 4.1). 그래서 체크박스의 이 두 키는
                // 거기까지 올려 보내지 않는다(v1 버그). 다른 키(⌘Z·⌘K 등 window의 단축키)는 그대로 올려 보낸다
                onKeyDown={(e) => {
                  if (e.key === ' ' || e.key === 'Enter') e.stopPropagation()
                }}
              >
                <CheckboxInput size="sm" isLabelHidden label={`${t.title} 완료`} value={t.done} onChange={() => dispatch({ type: 'task.toggle', id: t.id })} />
              </span>
              {t.time && (
                <Text size="xsm" color="secondary" hasTabularNumbers>
                  {t.time}
                </Text>
              )}
              <Text size="xsm" maxLines={1} hasStrikethrough={t.done} color={t.done ? 'disabled' : 'primary'}>
                {t.title}
              </Text>
              {/* 칸이 좁아 상태는 점으로만 보여준다 */}
              {t.slipped && <StatusDot variant="error" label="밀린 할 일" tooltip="밀린 할 일" />}
              {t.afterDue && <StatusDot variant="warning" label="업무 마감 뒤에 예정됨" tooltip="업무 마감 뒤에 예정됨" />}
            </HStack>
          )
        }}
      />
    </LayoutContent>
  )
}
