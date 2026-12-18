import { Button } from "@astryxdesign/core/Button";
import { CheckboxInput } from "@astryxdesign/core/CheckboxInput";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { Layout, LayoutContent, LayoutHeader } from "@astryxdesign/core/Layout";
import { SegmentedControl, SegmentedControlItem } from "@astryxdesign/core/SegmentedControl";
import { StatusDot } from "@astryxdesign/core/StatusDot";
import { Heading, Text } from "@astryxdesign/core/Text";
import { useToast } from "@astryxdesign/core/Toast";
import { Tooltip } from "@astryxdesign/core/Tooltip";
import { VStack } from "@astryxdesign/core/VStack";
import { VisuallyHidden } from "@astryxdesign/core/VisuallyHidden";
import FullCalendar, {
  type CalendarController,
  type EventApi,
  type EventDropInfo,
  type EventResizeDoneInfo,
  useCalendarController,
} from "@fullcalendar/react";
import dayGridPlugin from "@fullcalendar/react/daygrid";
import interactionPlugin from "@fullcalendar/react/interaction";
import koLocale from "@fullcalendar/react/locales/ko";
import classicThemePlugin from "@fullcalendar/react/themes/classic";
import timeGridPlugin from "@fullcalendar/react/timegrid";
import "@fullcalendar/react/skeleton.css";
import "@fullcalendar/react/themes/classic/theme.css";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import { useMemo, useState } from "react";
import {
  type CalendarDay,
  type CalendarFilterKey,
  type CalendarProject,
  type CalendarRange,
  type CalendarTask,
  type CalendarUpcoming,
  type Command,
  type Data,
  type DetailRef,
  FILTER_INBOX,
  FILTER_UNCLASSIFIED,
  type ISODate,
  TIME_SLOT_MINUTES,
  addISODays,
  calendar,
  calendarAreas,
  dateParts,
  daysBetween,
  isWeekend,
  toISODate,
  toTime,
} from "../../../shared/domain";
import { INBOX_LABEL, NO_HOLIDAY_INFO_HINT, UNCLASSIFIED_LABEL, outsideText, remainingText } from "../app/format";
import { KOREAN_HOLIDAYS } from "../app/holidays";
import type { Dispatch } from "../app/useTasker";
import { RecurringMark, hueVars, useRejectionToast } from "./common";
import "./calendar.css";

export function CalendarFilters({
  data,
  hidden,
  onHidden,
}: {
  data: Data;
  hidden: CalendarFilterKey[];
  onHidden: (keys: CalendarFilterKey[]) => void;
}) {
  const filters = [
    ...calendarAreas(data).map((a) => ({ key: a.id, label: a.name })),
    { key: FILTER_UNCLASSIFIED, label: UNCLASSIFIED_LABEL },
    { key: FILTER_INBOX, label: INBOX_LABEL },
  ];
  const toggle = (key: CalendarFilterKey) =>
    onHidden(hidden.includes(key) ? hidden.filter((k) => k !== key) : [...hidden, key]);
  return (
    <VStack gap={3}>
      <Text type="label" color="secondary">
        보이는 리스트
      </Text>
      {filters.map((f) => (
        <span key={f.key} className="tk-hue-check" style={hueVars(data, f.key)}>
          <CheckboxInput size="sm" label={f.label} value={!hidden.includes(f.key)} onChange={() => toggle(f.key)} />
        </span>
      ))}
    </VStack>
  );
}

const dayClass = (arg: { date: Date; isToday: boolean }) =>
  [isWeekend(toISODate(arg.date)) ? "tk-weekend" : "", arg.isToday ? "tk-today" : ""].filter(Boolean).join(" ");

type Item =
  | { kind: "project"; item: CalendarProject }
  | { kind: "task"; item: CalendarTask }
  | { kind: "upcoming"; item: CalendarUpcoming };

// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- FullCalendar가 extendedProps를 Record<string, any>로 준다. 담긴 값은 이 파일이 dataEvents·upcoming에 넣은 Item뿐이다
const entryOf = (event: EventApi) => event.extendedProps.entry as Item;

const exclusiveEndAfter = (lastDay: ISODate): ISODate => addISODays(lastDay, 1);
const lastDayBefore = (exclusiveEnd: Date): ISODate => addISODays(toISODate(exclusiveEnd), -1);

const lastDayOf = (event: EventApi): ISODate | null => (event.end ? lastDayBefore(event.end) : null);

type Placed = { first: ISODate; last: ISODate; time: string | null };
const isSpan = ({ first, last }: Placed) => first !== last;

const placeOf = (placed: Placed) => ({
  start: placed.time ? `${placed.first}T${placed.time}` : placed.first,
  allDay: !placed.time,
  ...(isSpan(placed) && { end: exclusiveEndAfter(placed.last) }),
});

function dropCommand(event: EventApi, isTimeGrid: boolean): Command | null {
  const entry = entryOf(event);
  const start = event.start;
  if (!start) return null;
  switch (entry.kind) {
    case "project": {
      const days = daysBetween(entry.item.start, toISODate(start));
      return { type: "period.move", kind: "project", id: entry.item.id, days };
    }
    case "task":
      return {
        type: "task.move",
        id: entry.item.id,
        date: toISODate(start),
        // FullCalendar는 원래 시각에서 칸 길이만큼 옮긴다(09:15 → 09:45).
        ...(event.allDay ? { time: null } : { time: toTime(start), snapToSlotStart: isTimeGrid }),
      };
    case "upcoming":
      return null;
  }
}

function staysAllDay(event: EventApi): boolean {
  const entry = entryOf(event);
  return entry.kind === "project" || isSpan(entry.item);
}
const barsStayAllDay = (span: { allDay: boolean }, moving: EventApi | null) =>
  !moving || span.allDay || !staysAllDay(moving);

function resizeCommand(event: EventApi): Command | null {
  const entry = entryOf(event);
  const due = lastDayOf(event);
  if (due === null || entry.kind === "upcoming") return null;
  return { type: `${entry.kind}.update`, id: entry.item.id, patch: { due } };
}

function EventLine({
  isBar = false,
  hue,
  lead,
  time,
  title,
  isDone = false,
  children,
}: {
  isBar?: boolean;
  hue: CSSProperties;
  lead: ReactNode;
  time: string | null;
  title: string;
  isDone?: boolean;
  children?: ReactNode;
}) {
  return (
    <HStack
      gap={1}
      align="center"
      width="100%"
      className={isBar ? "tk-span" : undefined}
      style={{ ...hue, minWidth: 0, overflow: "hidden" }}
    >
      <span className="tk-dot" />
      {lead}
      {time && (
        <Text size="sm" color="secondary" hasTabularNumbers>
          {time}
        </Text>
      )}
      <Text size="sm" maxLines={1} hasStrikethrough={isDone} color={isDone ? "secondary" : "primary"}>
        {title}
      </Text>
      {children}
    </HStack>
  );
}

function WithHoliday({ text, holiday }: { text: string; holiday: string }) {
  return (
    <HStack gap={1} align="center" justify="center" style={{ minWidth: 0 }}>
      <Text color="inherit">{text}</Text>
      <Text size="sm" color="inherit" maxLines={1}>
        {holiday}
      </Text>
    </HStack>
  );
}

function MonthDate({
  date,
  isToday,
  holiday,
}: {
  date: ISODate;
  isToday: boolean;
  holiday: string | null | undefined;
}) {
  const { month, day } = dateParts(date);
  const monthText = day === 1 ? `${month}월 ` : "";
  const isNamedAfterDate = holiday === `${monthText}${day}일`;
  return (
    <HStack gap={1} align="center" style={{ minWidth: 0 }}>
      {holiday && !isNamedAfterDate && (
        <Text size="sm" color="inherit" maxLines={1}>
          {holiday}
        </Text>
      )}
      <span className="tk-date">
        {monthText}
        {isToday ? <span className="tk-date__today">{day}</span> : day}일
      </span>
    </HStack>
  );
}

function TaskCheck({ task, onToggle }: { task: CalendarTask; onToggle: () => void }) {
  return (
    <span
      className="tk-check"
      // FullCalendar는 일정 요소의 네이티브 mousedown으로 끌기를 시작한다. 체크박스를 누른 채 끌어도 옮겨지지 않게 여기서 멈춘다.
      // React 처리기 중 그보다 먼저 도는 것은 캡처 단계뿐이다
      onMouseDownCapture={(e) => e.stopPropagation()}
      // FullCalendar의 일정 요소는 Enter·Space를 eventClick으로 바꾸고 기본 동작을 막는다. 그래서 체크박스의 이 두 키는
      // 거기까지 올려 보내지 않는다. 다른 키(⌘Z·⌘K 등 window의 단축키)는 그대로 올려 보낸다
      onKeyDown={(e) => {
        if (e.key === " " || e.key === "Enter") e.stopPropagation();
      }}
    >
      <CheckboxInput size="sm" isLabelHidden label={`${task.title} 완료`} value={task.done} onChange={onToggle} />
    </span>
  );
}

type Segment = { isStart: boolean; isEnd: boolean };

function MonthLine({
  placed,
  segment,
  hue,
  lead,
  title,
  isDone = false,
  isSlipped = false,
  children,
}: {
  placed: Placed;
  segment: Segment;
  hue: CSSProperties;
  lead: ReactNode;
  title: string;
  isDone?: boolean;
  isSlipped?: boolean;
  children?: ReactNode;
}) {
  return (
    <span
      className="tk-line"
      data-span={isSpan(placed) || undefined}
      data-start={segment.isStart || undefined}
      data-end={segment.isEnd || undefined}
      style={hue}
    >
      <span className="tk-line__lead">{lead}</span>
      <span className="tk-line__title">
        <Text size="sm" maxLines={1} hasStrikethrough={isDone} color={isDone ? "secondary" : "primary"}>
          {title}
        </Text>
      </span>
      {children}
      {placed.time && (
        <span className="tk-line__time" data-slipped={isSlipped || undefined}>
          {placed.time}
          {isSlipped && <VisuallyHidden>밀린 할 일</VisuallyHidden>}
        </span>
      )}
      {isSlipped && !placed.time && <StatusDot variant="error" label="밀린 할 일" tooltip="밀린 할 일" />}
    </span>
  );
}

function ProjectBar({
  project: p,
  segment,
  isMonth,
  hue,
}: {
  project: CalendarProject;
  segment: Segment;
  isMonth: boolean;
  hue: CSSProperties;
}) {
  const due = p.remaining && remainingText(p.remaining);
  const hint = [p.name, due, p.remaining?.noHolidayInfo ? NO_HOLIDAY_INFO_HINT : null].filter(Boolean).join(" · ");
  return (
    <Tooltip content={hint}>
      <span
        className="tk-bar"
        data-month={isMonth || undefined}
        data-start={segment.isStart || undefined}
        data-end={segment.isEnd || undefined}
        style={hue}
      >
        <span className="tk-bar__name">{p.name}</span>
        {due && <VisuallyHidden>{due}</VisuallyHidden>}
        {segment.isEnd && p.remaining?.state === "overdue" && <StatusDot variant="error" label="마감 초과" />}
      </span>
    </Tooltip>
  );
}

const TIME_SLOT = { minutes: TIME_SLOT_MINUTES };

export const CALENDAR_PERIODS = ["month", "week", "day"] as const;
export type CalendarPeriod = (typeof CALENDAR_PERIODS)[number];
const FC_VIEW: Record<CalendarPeriod, string> = { month: "dayGridMonth", week: "timeGridWeek", day: "timeGridDay" };
const periodOf = (viewType: string): CalendarPeriod | undefined =>
  CALENDAR_PERIODS.find((p) => FC_VIEW[p] === viewType);
const PERIOD_TEXT: Record<CalendarPeriod, { unit: string; toToday: string }> = {
  month: { unit: "월", toToday: "이번 달로" },
  week: { unit: "주", toToday: "이번 주로" },
  day: { unit: "일", toToday: "오늘로" },
};

function CalendarHeader({ controller, period }: { controller: CalendarController; period: CalendarPeriod }) {
  const { unit, toToday } = PERIOD_TEXT[period];
  return (
    <LayoutHeader hasDivider padding={4}>
      <HStack gap={3} align="center" hAlign="between" minHeight="var(--size-element-sm)">
        <Heading level={3}>{controller.view?.title ?? ""}</Heading>
        <HStack gap={3} align="center">
          <SegmentedControl
            label="보기"
            size="sm"
            value={period}
            onChange={(p) => {
              const next = CALENDAR_PERIODS.find((x) => x === p);
              if (next) controller.changeView(FC_VIEW[next]);
            }}
          >
            {CALENDAR_PERIODS.map((p) => (
              <SegmentedControlItem key={p} value={p} label={PERIOD_TEXT[p].unit} />
            ))}
          </SegmentedControl>
          <HStack gap={1} align="center">
            <IconButton
              label={`이전 ${unit}`}
              icon={<Icon icon={ChevronLeft} />}
              variant="ghost"
              size="sm"
              onClick={() => controller.prev()}
            />
            <Button
              label="오늘"
              size="sm"
              variant="secondary"
              tooltip={toToday}
              isDisabled={controller.getButtonState().today.isDisabled}
              onClick={() => controller.today()}
            />
            <IconButton
              label={`다음 ${unit}`}
              icon={<Icon icon={ChevronRight} />}
              variant="ghost"
              size="sm"
              onClick={() => controller.next()}
            />
          </HStack>
        </HStack>
      </HStack>
    </LayoutHeader>
  );
}

type Props = {
  data: Data;
  today: ISODate;
  hidden: CalendarFilterKey[];
  period: CalendarPeriod;
  onPeriodChange: (period: CalendarPeriod) => void;
  onSelect: (ref: DetailRef, openedFrom: Element) => void;
  dispatch: Dispatch;
};

export function CalendarView({ data, today, hidden, period, onPeriodChange, onSelect, dispatch }: Props) {
  const showToast = useToast();
  const rejectionToast = useRejectionToast();
  const [range, setRange] = useState<CalendarRange | undefined>(undefined);
  const controller = useCalendarController();
  // FullCalendar는 같은 배열 객체인 일정 묶음은 다시 읽지 않는다. 날짜를 옮길 때마다 바뀌는 반복 일정은 따로 묶는다.
  const { dataEvents, taskCount, days } = useMemo(() => {
    const cal = calendar(data, { hidden }, today, KOREAN_HOLIDAYS);
    const days = new Map<ISODate, CalendarDay>(cal.days.map((d) => [d.date, d]));
    const dataEvents = [
      ...cal.projects.map((p) => ({
        id: p.id,
        title: p.name,
        start: p.start,
        end: exclusiveEndAfter(p.due),
        allDay: true,
        editable: p.movable,
        order: 0,
        entry: { kind: "project", item: p } satisfies Item,
      })),
      ...cal.tasks.map((t, i) => ({
        id: t.id,
        title: t.title,
        ...placeOf(t),
        editable: t.movable,
        durationEditable: t.movable && isSpan(t),
        order: 1 + i,
        entry: { kind: "task", item: t } satisfies Item,
      })),
    ];
    return { dataEvents, taskCount: cal.tasks.length, days };
  }, [data, hidden, today]);
  const upcoming = useMemo(
    () =>
      range
        ? calendar(data, { hidden, range }, today, KOREAN_HOLIDAYS).upcoming.map((u, i) => ({
            id: u.id,
            title: u.title,
            ...placeOf(u),
            editable: false,
            className: "tk-upcoming",
            order: 1 + taskCount + i,
            entry: { kind: "upcoming", item: u } satisfies Item,
          }))
        : [],
    [data, hidden, today, range, taskCount],
  );

  const isTimeGrid = period !== "month";
  const datedHeaderDay = (arg: { date: Date }) => (isTimeGrid ? days.get(toISODate(arg.date)) : undefined);

  const applyOrRevert = (info: EventDropInfo | EventResizeDoneInfo, command: Command | null) => {
    if (!command) return info.revert();
    dispatch(command, (message) => {
      if (!message) return;
      info.revert();
      showToast({ body: message, type: "error", uniqueID: "calendar-drop" });
    });
  };

  return (
    <Layout
      height="fill"
      header={<CalendarHeader controller={controller} period={period} />}
      content={
        <LayoutContent
          padding={isTimeGrid ? 4 : 0}
          className={isTimeGrid ? "tk-calendar" : "tk-calendar tk-month"}
          isScrollable={false}
        >
          <FullCalendar
            controller={controller}
            plugins={[dayGridPlugin, timeGridPlugin, interactionPlugin, classicThemePlugin]}
            initialView={FC_VIEW[period]}
            initialDate={today}
            locale={koLocale}
            // FullCalendar 한국어 로케일에 없는 화면 낭독기 문구다. $0은 FullCalendar가 채운다.
            eventsHint="일정"
            timedText="시각 있는 일정"
            navLinkHint="$0로 이동"
            moreLinkHint={(count: number) => `일정 ${count}개 더 보기`}
            slotHeaderFormat={{ hour: "2-digit", minute: "2-digit", hour12: false }}
            firstDay={1}
            fixedWeekCount={false}
            headerToolbar={false}
            height="100%"
            datesSet={(info) => {
              const first = toISODate(info.start);
              const last = lastDayBefore(info.end);
              if (range?.first !== first || range?.last !== last) setRange({ first, last });
              const next = periodOf(info.view.type);
              if (next && next !== period) onPeriodChange(next);
            }}
            // now에 날짜를 넘기면 현재 시각 선이 그 날 0시에 멈춘다.
            nowIndicator
            scrollTime="08:00:00"
            slotDuration={TIME_SLOT}
            defaultTimedEventDuration={TIME_SLOT}
            views={{
              [FC_VIEW.month]: {
                dayMaxEvents: true,
                borderless: true,
                dayHeaderAlign: "end",
                eventClass: "tk-event",
                eventInnerClass: "tk-event-inner",
                dayCellTopInnerClass: "tk-day-top",
                dayRowClass: "tk-week",
              },
            }}
            moreLinkClick={FC_VIEW.day}
            moreLinkClass="tk-more"
            // 감싼 요소가 FullCalendar의 단추(role=button)라 안에는 글자만 둔다.
            moreLinkContent={(arg) => (
              <Text size="sm" color="secondary" weight="medium">
                {arg.text}
              </Text>
            )}
            eventDisplay="block"
            eventOrder={["order", "start"]}
            // 끄면 FullCalendar가 빈 줄에 할 일을 끼워 넣어 할 일이 업무 막대 아래로 모이지 않는다.
            eventOrderStrict
            eventSources={[dataEvents, upcoming]}
            editable
            eventAllow={barsStayAllDay}
            eventDrop={(info) => applyOrRevert(info, dropCommand(info.event, isTimeGrid))}
            eventResize={(info) => applyOrRevert(info, resizeCommand(info.event))}
            dayCellTopContent={(arg) => {
              const date = toISODate(arg.date);
              return <MonthDate date={date} isToday={arg.isToday} holiday={days.get(date)?.holiday} />;
            }}
            dayCellTopClass={(arg) => (days.get(toISODate(arg.date))?.dayOff ? "tk-day-off" : "")}
            dayCellClass={dayClass}
            dayLaneClass={dayClass}
            dayHeaderContent={(arg) => {
              const holiday = datedHeaderDay(arg)?.holiday;
              return holiday ? <WithHoliday text={arg.text} holiday={holiday} /> : arg.text;
            }}
            dayHeaderClass={(arg) => {
              if (isTimeGrid) return datedHeaderDay(arg)?.dayOff ? "tk-day-off" : "";
              return isWeekend(toISODate(arg.date)) ? "tk-weekday tk-weekday--off" : "tk-weekday";
            }}
            eventClick={(info) => {
              if (info.jsEvent.target instanceof Element && info.jsEvent.target.closest(".tk-check")) return;
              const entry = entryOf(info.event);
              onSelect(
                entry.kind === "upcoming"
                  ? { kind: "task", id: entry.item.taskId }
                  : { kind: entry.kind, id: entry.item.id },
                info.el,
              );
            }}
            eventContent={(info) => {
              const entry = entryOf(info.event);
              const hue = hueVars(data, entry.item.filterKey);
              if (entry.kind === "project")
                return <ProjectBar project={entry.item} segment={info} isMonth={!isTimeGrid} hue={hue} />;
              if (entry.kind === "upcoming") {
                const u = entry.item;
                const label = "앞으로의 반복 일정";
                return isTimeGrid ? (
                  <EventLine
                    isBar={isSpan(u)}
                    hue={hue}
                    lead={<RecurringMark label={label} />}
                    time={u.time}
                    title={u.title}
                  />
                ) : (
                  <MonthLine
                    placed={u}
                    segment={info}
                    hue={hue}
                    lead={<RecurringMark label={label} color="inherit" />}
                    title={u.title}
                  />
                );
              }
              const t = entry.item;
              const outside = !t.done && outsideText(t.outside);
              const outsideMark = outside && (
                <StatusDot variant="warning" label={`업무 ${outside}`} tooltip={`업무 ${outside}`} />
              );
              const check = (
                <TaskCheck task={t} onToggle={() => dispatch({ type: "task.toggle", id: t.id }, rejectionToast)} />
              );
              return isTimeGrid ? (
                <EventLine isBar={isSpan(t)} hue={hue} lead={check} time={t.time} title={t.title} isDone={t.done}>
                  {t.slipped && <StatusDot variant="error" label="밀린 할 일" tooltip="밀린 할 일" />}
                  {outsideMark}
                </EventLine>
              ) : (
                <MonthLine
                  placed={t}
                  segment={info}
                  hue={hue}
                  lead={
                    <>
                      <span className="tk-stripe" />
                      {check}
                    </>
                  }
                  title={t.title}
                  isDone={t.done}
                  isSlipped={t.slipped}
                >
                  {outsideMark}
                </MonthLine>
              );
            }}
          />
        </LayoutContent>
      }
    />
  );
}
