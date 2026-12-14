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
import { format } from "date-fns";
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
  isWeekend,
  toISODate,
} from "../../../shared/domain";
import { INBOX_LABEL, NO_HOLIDAY_INFO_HINT, UNCLASSIFIED_LABEL, businessDaysText, remainingText } from "../app/format";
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
    ...data.areas.map((a) => ({ key: a.id, label: a.name })),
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
        <CheckboxInput
          key={f.key}
          size="sm"
          label={f.label}
          value={!hidden.includes(f.key)}
          onChange={() => toggle(f.key)}
        />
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

// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- FullCalendar가 extendedProps를 Record<string, any>로 준다. 담긴 값은 이 파일이 base·upcoming에 넣은 Item뿐이다
const entryOf = (event: EventApi) => event.extendedProps.entry as Item;

/** FullCalendar의 종일 end(일정의 끝, 보이는 기간의 끝)는 배타적이다. 마지막 날은 그 하루 전이다 */
const lastDayBefore = (end: Date): ISODate => addISODays(toISODate(end), -1);

const lastDayOf = (event: EventApi): ISODate | null => (event.end ? lastDayBefore(event.end) : null);

const startOf = ({ date, time }: { date: ISODate; time: string | null }) => ({
  start: time ? `${date}T${time}` : date,
  allDay: !time,
});

/**
 * 업무 막대: 막대가 시각 일정이 되면 end가 없어(allDayMaintainDuration 기본값) null이다.
 * 할 일: 월 뷰에서는 FullCalendar가 원래 시각을 그대로 두고, 종일 줄이면 시각이 없다.
 *   FullCalendar는 원래 시각에서 30분씩 옮기므로(09:15 → 09:45), 주·일 뷰에서는 시간 칸에 놓았다고 알리고 칸의 시작에 맞추는 것은 도메인이 한다.
 */
function dropCommand(event: EventApi, isTimeGrid: boolean): Command | null {
  const entry = entryOf(event);
  const start = event.start;
  if (!start) return null;
  switch (entry.kind) {
    case "project": {
      const due = lastDayOf(event);
      return due ? { type: "project.move", id: entry.item.id, due } : null;
    }
    case "task":
      return {
        type: "task.move",
        id: entry.item.id,
        scheduled: toISODate(start),
        ...(event.allDay ? { time: null } : { time: format(start, "HH:mm"), inTimeSlot: isTimeGrid }),
      };
    case "upcoming":
      return null;
  }
}

function resizeCommand(event: EventApi): Command | null {
  const entry = entryOf(event);
  const due = lastDayOf(event);
  return entry.kind === "project" && due ? { type: "project.update", id: entry.item.id, patch: { due } } : null;
}

function EventLine({
  hue,
  lead,
  time,
  title,
  isDone = false,
  children,
}: {
  hue: CSSProperties;
  lead: ReactNode;
  time: string | null;
  title: string;
  isDone?: boolean;
  children?: ReactNode;
}) {
  return (
    <HStack gap={1} align="center" width="100%" style={{ minWidth: 0, overflow: "hidden" }}>
      <span className="tk-dot" style={hue} />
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

function WithHoliday({
  text,
  holiday,
  namePlacement,
  justify,
}: {
  text: string;
  holiday: string;
  namePlacement: "before" | "after";
  justify: "end" | "center";
}) {
  const name = (
    <Text size="sm" color="inherit" maxLines={1}>
      {holiday}
    </Text>
  );
  return (
    <HStack gap={1} align="center" justify={justify} style={{ minWidth: 0 }}>
      {namePlacement === "before" && name}
      <Text color="inherit">{text}</Text>
      {namePlacement === "after" && name}
    </HStack>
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
  onSelect: (ref: DetailRef) => void;
  dispatch: Dispatch;
};

export function CalendarView({ data, today, hidden, period, onPeriodChange, onSelect, dispatch }: Props) {
  const showToast = useToast();
  const rejectionToast = useRejectionToast();
  const [range, setRange] = useState<CalendarRange | undefined>(undefined);
  const controller = useCalendarController();
  // FullCalendar는 일정 묶음(event source)이 바뀌었는지를 배열의 객체 동일성으로 보고, 바뀐 묶음만 다시 읽는다.
  // 그래서 업무·할 일과 앞으로의 반복 일정을 두 묶음으로 나눈다. 날짜를 옮기면(이전·다음, 뷰 바꾸기) 앞으로의 반복 일정만 새로 만들고,
  // 업무·할 일 묶음은 데이터가 그대로면 같은 배열로 남는다.
  const { base, taskCount, days } = useMemo(() => {
    const cal = calendar(data, { hidden }, today, KOREAN_HOLIDAYS);
    const days = new Map<ISODate, CalendarDay>(cal.days.map((d) => [d.date, d]));
    const base = [
      ...cal.projects.map((p) => ({
        id: p.id,
        title: p.name,
        start: p.start,
        end: addISODays(p.due, 1), // FullCalendar의 end는 배타적
        allDay: true,
        editable: p.movable,
        order: 0,
        entry: { kind: "project", item: p } satisfies Item,
      })),
      ...cal.tasks.map((t, i) => ({
        id: t.id,
        title: t.title,
        ...startOf(t),
        editable: t.movable,
        durationEditable: false,
        order: 1 + i,
        entry: { kind: "task", item: t } satisfies Item,
      })),
    ];
    return { base, taskCount: cal.tasks.length, days };
  }, [data, hidden, today]);
  const upcoming = useMemo(
    () =>
      range
        ? calendar(data, { hidden, range }, today, KOREAN_HOLIDAYS).upcoming.map((u, i) => ({
            id: u.id,
            title: u.title,
            ...startOf(u),
            editable: false,
            className: "tk-upcoming", // FullCalendar v7은 className(문자열)이다
            order: 1 + taskCount + i,
            entry: { kind: "upcoming", item: u } satisfies Item,
          }))
        : [],
    [data, hidden, today, range, taskCount],
  );

  const isTimeGrid = period !== "month";
  // 주·일 뷰는 날짜 숫자가 머리글에 있어 쉬는 날 표시를 머리글에 붙인다. 월 뷰의 머리글은 요일뿐이다
  const headerDay = (arg: { date: Date }) => (isTimeGrid ? days.get(toISODate(arg.date)) : undefined);

  /**
   * 데이터가 그대로면 일정 묶음도 같은 배열이라 FullCalendar가 스스로 돌아오지 않는다(조사 3.8). 성공하면 이미 새 자리에 그려져 있다
   */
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
        <LayoutContent padding={4} className="tk-calendar" isScrollable={!isTimeGrid}>
          <FullCalendar
            controller={controller}
            plugins={[dayGridPlugin, timeGridPlugin, interactionPlugin, classicThemePlugin]}
            initialView={FC_VIEW[period]}
            initialDate={today}
            // now는 넘기지 않는다. 고정값을 주면 현재 시각 선이 그 날 0시에 붙는다(docs/research/fullcalendar-week-day-drag.md 1.4)
            locale={koLocale}
            // FullCalendar 한국어 로케일에 없어 영어로 남는 화면 낭독기용 문구를 채운다. $0은 FullCalendar가 채운다
            eventsHint="일정"
            timedText="시각 있는 일정"
            navLinkHint="$0로 이동"
            moreLinkHint={(count: number) => `일정 ${count}개 더 보기`}
            slotHeaderFormat={{ hour: "2-digit", minute: "2-digit", hour12: false }}
            firstDay={1}
            fixedWeekCount={false}
            headerToolbar={false}
            // 월 뷰는 내용만큼 늘인다. 주·일 뷰는 높이를 정해야 시간 칸에 스크롤이 생기고 scrollTime이 듣는다(조사 1.5)
            height={isTimeGrid ? "100%" : "auto"}
            datesSet={(info) => {
              const from = toISODate(info.start);
              const to = lastDayBefore(info.end);
              if (range?.from !== from || range?.to !== to) setRange({ from, to });
              const next = periodOf(info.view.type);
              if (next && next !== period) onPeriodChange(next);
            }}
            nowIndicator
            scrollTime="08:00:00"
            slotDuration={TIME_SLOT}
            defaultTimedEventDuration={TIME_SLOT}
            views={{ [FC_VIEW.month]: { dayMaxEvents: 5 } }}
            // 감싼 요소는 FullCalendar가 누르기·키보드를 받는 단추(role=button)라 안에는 글자만 둔다
            moreLinkClick={FC_VIEW.day}
            moreLinkClass="tk-more"
            moreLinkContent={(arg) => (
              <Text size="sm" color="accent" weight="medium">
                {arg.text}
              </Text>
            )}
            eventDisplay="block"
            eventOrder={["order", "start"]}
            eventOrderStrict
            // 두 묶음을 원소 단위로 견주므로 바깥 배열은 새로 만들어도 된다(isArraysEqual). 바뀐 묶음만 빼고 다시 넣는다
            eventSources={[base, upcoming]}
            editable
            // 업무는 시간 칸에 놓을 수 없다(여러 날 기간이 1시간 일정이 된다)
            eventAllow={(span, moving) => !moving || entryOf(moving).kind !== "project" || span.allDay}
            eventDrop={(info) => applyOrRevert(info, dropCommand(info.event, isTimeGrid))}
            eventResize={(info) => applyOrRevert(info, resizeCommand(info.event))}
            dayCellTopContent={(arg) => {
              const number = arg.dayNumberText.replace(/일$/, "");
              const holiday = days.get(toISODate(arg.date))?.holiday;
              return holiday ? (
                <WithHoliday text={number} holiday={holiday} namePlacement="before" justify="end" />
              ) : (
                number
              );
            }}
            dayCellTopClass={(arg) => (days.get(toISODate(arg.date))?.dayOff ? "tk-day-off" : "")}
            dayCellClass={dayClass}
            dayLaneClass={dayClass}
            dayHeaderContent={(arg) => {
              const holiday = headerDay(arg)?.holiday;
              return holiday ? (
                <WithHoliday text={arg.text} holiday={holiday} namePlacement="after" justify="center" />
              ) : (
                arg.text
              );
            }}
            dayHeaderClass={(arg) => (headerDay(arg)?.dayOff ? "tk-day-off" : "")}
            eventClick={(info) => {
              // FullCalendar는 클릭을 자체 리스너로 받으므로, 칸 안 체크박스를 누른 경우는 여기서 걸러낸다
              if (info.jsEvent.target instanceof Element && info.jsEvent.target.closest(".tk-check")) return;
              const entry = entryOf(info.event);
              onSelect(
                entry.kind === "upcoming"
                  ? { kind: "task", id: entry.item.taskId }
                  : { kind: entry.kind, id: entry.item.id },
              );
            }}
            eventContent={(info) => {
              const entry = entryOf(info.event);
              if (entry.kind === "project") {
                const p = entry.item;
                // 막대는 FullCalendar가 잡은 칸 너비를 채워야 해서 직접 만든 요소로 그린다(calendar.css)
                const showDue = info.isEnd || period === "day";
                const due = remainingText(p.remaining);
                const title = [
                  p.name,
                  showDue ? due : null,
                  showDue && p.remaining.noHolidayInfo ? NO_HOLIDAY_INFO_HINT : null,
                ]
                  .filter(Boolean)
                  .join(" · ");
                const businessDays = businessDaysText(p.remaining);
                const more = showDue && businessDays ? `· ${businessDays}` : undefined;
                return (
                  <Tooltip content={title}>
                    <span
                      className="tk-bar"
                      data-tone={p.remaining.state}
                      data-more={more}
                      style={hueVars(data, p.filterKey)}
                    >
                      <span className="tk-bar__name">{p.name}</span>
                      {showDue && <span className="tk-bar__due">{p.remaining.label}</span>}
                    </span>
                  </Tooltip>
                );
              }
              if (entry.kind === "upcoming") {
                const u = entry.item;
                return (
                  <EventLine
                    hue={hueVars(data, u.filterKey)}
                    lead={<RecurringMark label="앞으로의 반복 일정" />}
                    time={u.time}
                    title={u.title}
                  />
                );
              }
              const t = entry.item;
              return (
                <EventLine
                  hue={hueVars(data, t.filterKey)}
                  lead={
                    <span
                      className="tk-check"
                      // FullCalendar는 일정 요소의 네이티브 mousedown으로 끌기를 시작한다. 체크박스를 누른 채 끌어도 옮겨지지 않게 여기서 멈춘다.
                      // React 처리기 중 그보다 먼저 도는 것은 캡처 단계뿐이다(조사 4.1·4.2)
                      onMouseDownCapture={(e) => e.stopPropagation()}
                      // FullCalendar의 일정 요소는 Enter·Space를 eventClick으로 바꾸고 기본 동작을 막는다(조사 4.1). 그래서 체크박스의 이 두 키는
                      // 거기까지 올려 보내지 않는다. 다른 키(⌘Z·⌘K 등 window의 단축키)는 그대로 올려 보낸다
                      onKeyDown={(e) => {
                        if (e.key === " " || e.key === "Enter") e.stopPropagation();
                      }}
                    >
                      <CheckboxInput
                        size="sm"
                        isLabelHidden
                        label={`${t.title} 완료`}
                        value={t.done}
                        onChange={() => dispatch({ type: "task.toggle", id: t.id }, rejectionToast)}
                      />
                    </span>
                  }
                  time={t.time}
                  title={t.title}
                  isDone={t.done}
                >
                  {t.slipped && <StatusDot variant="error" label="밀린 할 일" tooltip="밀린 할 일" />}
                  {t.afterDue && (
                    <StatusDot variant="warning" label="업무 마감 뒤에 예정됨" tooltip="업무 마감 뒤에 예정됨" />
                  )}
                </EventLine>
              );
            }}
          />
        </LayoutContent>
      }
    />
  );
}
