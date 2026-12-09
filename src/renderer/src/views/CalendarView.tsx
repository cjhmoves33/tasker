import { CheckboxInput } from '@astryxdesign/core/CheckboxInput'
import { HStack } from '@astryxdesign/core/HStack'
import { Layout, LayoutContent, LayoutHeader } from '@astryxdesign/core/Layout'
import { Text } from '@astryxdesign/core/Text'
import FullCalendar from '@fullcalendar/react'
import dayGridPlugin from '@fullcalendar/react/daygrid'
import koLocale from '@fullcalendar/react/locales/ko'
import classicThemePlugin from '@fullcalendar/react/themes/classic'
import '@fullcalendar/react/skeleton.css'
import '@fullcalendar/react/themes/classic/theme.css'
import { addDays, format, parseISO } from 'date-fns'
import { type Data, type DetailRef, type ISODate, calendar } from '../../../shared/domain'
import { hueOf, remainingText } from '../app/format'
import type { Dispatch } from '../app/useTasker'
import './calendar.css'

type Props = {
  data: Data
  today: ISODate
  hidden: string[]
  onHidden: (keys: string[]) => void
  onSelect: (ref: DetailRef) => void
  dispatch: Dispatch
}

export function CalendarView({ data, today, hidden, onHidden, onSelect, dispatch }: Props) {
  const cal = calendar(data, { hidden }, today)
  const filters = [
    ...data.areas.map((a) => ({ key: a.id, label: a.name })),
    { key: 'unclassified', label: '미분류' },
    { key: 'inbox', label: '기본함' },
  ]
  const toggle = (key: string) => onHidden(hidden.includes(key) ? hidden.filter((k) => k !== key) : [...hidden, key])
  const hueOfKey = (key: string) => hueOf(data, key)

  const events = [
    ...cal.projects.map((p) => ({
      id: p.id,
      title: p.name,
      start: p.start,
      end: format(addDays(parseISO(p.due), 1), 'yyyy-MM-dd'), // end는 배타적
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
    <Layout
      height="fill"
      header={
        <LayoutHeader hasDivider padding={3}>
          <HStack gap={4} align="center">
            <Text type="label" color="secondary">
              보이는 리스트
            </Text>
            {filters.map((f) => (
              <CheckboxInput key={f.key} size="sm" label={f.label} value={!hidden.includes(f.key)} onChange={() => toggle(f.key)} />
            ))}
          </HStack>
        </LayoutHeader>
      }
      content={
        <LayoutContent padding={4}>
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
            eventClick={(info) => onSelect({ kind: info.event.extendedProps.kind === 'project' ? 'project' : 'task', id: info.event.id })}
            eventContent={(info) => {
              if (info.event.extendedProps.kind === 'project') {
                const p = cal.projects.find((x) => x.id === info.event.id)!
                return (
                  <span className="tk-bar" data-hue={hueOfKey(p.filterKey)} data-tone={p.remaining.state}>
                    <span className="tk-bar__name">{p.name}</span>
                    {info.isEnd && <span className="tk-bar__due">{remainingText(p.remaining)}</span>}
                  </span>
                )
              }
              const t = cal.tasks.find((x) => x.id === info.event.id)!
              return (
                <span className="tk-task" data-slipped={t.slipped || undefined}>
                  <span className="tk-task__dot" data-hue={hueOfKey(t.filterKey)} />
                  <span
                    className="tk-task__check"
                    onClick={(e) => {
                      e.stopPropagation()
                      dispatch({ type: 'task.toggle', id: t.id })
                    }}
                  >
                    <CheckboxInput size="sm" isLabelHidden label={`${t.title} 완료`} value={t.done} onChange={() => {}} />
                  </span>
                  {t.time && <span className="tk-task__time">{t.time}</span>}
                  <Text size="xsm" maxLines={1} hasStrikethrough={t.done} color={t.done ? 'disabled' : 'primary'}>
                    {t.title}
                  </Text>
                  {t.afterDue && <span className="tk-task__warn">마감 뒤</span>}
                </span>
              )
            }}
          />
        </LayoutContent>
      }
    />
  )
}
