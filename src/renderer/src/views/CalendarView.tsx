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
import { addDays, parseISO } from 'date-fns'
import {
  type CalendarFilterKey,
  type Data,
  type DetailRef,
  FILTER_INBOX,
  FILTER_UNCLASSIFIED,
  type ISODate,
  calendar,
  toISODate,
} from '../../../shared/domain'
import { hueOf, remainingText } from '../app/format'
import type { Dispatch } from '../app/useTasker'
import './calendar.css'

/** 캘린더 화면의 사이드바: 범위 대신 리스트로 걸러 본다(명세 3.2). */
export function CalendarFilters({ data, hidden, onHidden }: { data: Data; hidden: CalendarFilterKey[]; onHidden: (keys: CalendarFilterKey[]) => void }) {
  const filters = [
    ...data.areas.map((a) => ({ key: a.id, label: a.name })),
    { key: FILTER_UNCLASSIFIED, label: '미분류' },
    { key: FILTER_INBOX, label: '기본함' },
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

type Props = {
  data: Data
  today: ISODate
  hidden: CalendarFilterKey[]
  onSelect: (ref: DetailRef) => void
  dispatch: Dispatch
}

export function CalendarView({ data, today, hidden, onSelect, dispatch }: Props) {
  const cal = calendar(data, { hidden }, today)

  const events = [
    ...cal.projects.map((p) => ({
      id: p.id,
      title: p.name,
      start: p.start,
      end: toISODate(addDays(parseISO(p.due), 1)), // FullCalendar의 end는 배타적
      allDay: true,
      display: 'block',
      order: 0,
      kind: 'project',
    })),
    ...cal.tasks.map((t) => ({
      id: t.id,
      title: t.title,
      start: t.time ? `${t.date}T${t.time}` : t.date,
      allDay: !t.time,
      display: 'block',
      order: 1,
      kind: 'task',
    })),
  ]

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
        eventOrder={['order', 'start']}
        eventOrderStrict
        events={events}
        dayCellTopContent={(arg) => arg.dayNumberText.replace(/일$/, '')}
        dayCellClass={(arg) => (arg.dow === 0 || arg.dow === 6 ? 'tk-weekend' : '')}
        eventClick={(info) => {
          // 칸 안 체크박스를 누른 것은 상세 열기가 아니다
          if ((info.jsEvent.target as HTMLElement | null)?.closest('.tk-check')) return
          onSelect({ kind: info.event.extendedProps.kind === 'project' ? 'project' : 'task', id: info.event.id })
        }}
        eventContent={(info) => {
          if (info.event.extendedProps.kind === 'project') {
            const p = cal.projects.find((x) => x.id === info.event.id)!
            // 막대는 FullCalendar가 잡은 칸 너비를 채워야 해서 직접 만든 요소로 그린다(calendar.css).
            return (
              <span className="tk-bar" data-hue={hueOf(data, p.filterKey)} data-tone={p.remaining.state}>
                <span className="tk-bar__name">{p.name}</span>
                {info.isEnd && <span className="tk-bar__due">{remainingText(p.remaining)}</span>}
              </span>
            )
          }
          const t = cal.tasks.find((x) => x.id === info.event.id)!
          return (
            <HStack gap={1} align="center" width="100%" style={{ minWidth: 0, overflow: 'hidden' }}>
              <span className="tk-dot" data-hue={hueOf(data, t.filterKey)} />
              {/* 체크박스 클릭이 항목 클릭(상세 열기)으로 번지지 않게 막는다. 토글은 onChange가 맡아 키보드로도 된다. */}
              <span className="tk-check" onClick={(e) => e.stopPropagation()}>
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
