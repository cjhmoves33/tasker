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

type Item = { kind: 'project'; item: CalendarProject } | { kind: 'task'; item: CalendarTask }

type Props = {
  data: Data
  today: ISODate
  hidden: CalendarFilterKey[]
  onSelect: (ref: DetailRef) => void
  dispatch: Dispatch
}

export function CalendarView({ data, today, hidden, onSelect, dispatch }: Props) {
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
      ...cal.tasks.map((t) => ({
        id: t.id,
        title: t.title,
        start: t.time ? `${t.date}T${t.time}` : t.date,
        allDay: !t.time,
        order: 1,
        entry: { kind: 'task', item: t } satisfies Item,
      })),
    ]
    return { events, days }
  }, [data, hidden, today])

  return (
    <LayoutContent padding={4} className="tk-calendar">
      <FullCalendar
        plugins={[dayGridPlugin, classicThemePlugin]}
        initialView="dayGridMonth"
        initialDate={today}
        now={today}
        locale={koLocale}
        firstDay={1}
        fixedWeekCount={false}
        headerToolbar={{ start: 'title', end: 'prev,today,next' }}
        height="auto"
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
        dayCellClass={(arg) => (arg.dow === 0 || arg.dow === 6 ? 'tk-weekend' : '')}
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
                {info.isEnd && <span className="tk-bar__due">{remainingText(p.remaining)}</span>}
              </span>
            )
          }
          const t = entry.item
          return (
            <HStack gap={1} align="center" width="100%" style={{ minWidth: 0, overflow: 'hidden' }}>
              <span className="tk-dot" style={hueVars(data, t.filterKey)} />
              <span className="tk-check">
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
