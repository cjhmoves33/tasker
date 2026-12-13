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
  addISODays,
  calendar,
  toISODate,
} from "../../../shared/domain";
import { INBOX_LABEL, NO_HOLIDAY_INFO_HINT, UNCLASSIFIED_LABEL, remainingText } from "../app/format";
import { KOREAN_HOLIDAYS } from "../app/holidays";
import type { Dispatch } from "../app/useTasker";
import { RecurringMark, hueVars } from "./common";
import "./calendar.css";

/** 캘린더 화면의 사이드바: 범위 대신 리스트로 걸러 본다(명세 3.2). */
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

/** 주말 칸은 옅게 칠하고, 오늘 칸은 테두리로 표시한다(calendar.css) */
const dayClass = (arg: { dow: number; isToday: boolean }) =>
  [arg.dow === 0 || arg.dow === 6 ? "tk-weekend" : "", arg.isToday ? "tk-today" : ""].filter(Boolean).join(" ");

/** upcoming: 앞으로의 반복 일정. 흐리게 그리고, 체크하거나 끌 수 없고, 누르면 지금 열린 반복 할 일을 연다 */
type Item =
  | { kind: "project"; item: CalendarProject }
  | { kind: "task"; item: CalendarTask }
  | { kind: "upcoming"; item: CalendarUpcoming };

const entryOf = (event: EventApi) => event.extendedProps.entry as Item;

/** FullCalendar의 종일 end(일정의 끝, 보이는 기간의 끝)는 배타적이다. 마지막 날은 그 하루 전이다 */
const lastDayBefore = (end: Date): ISODate => addISODays(toISODate(end), -1);

/** 업무 막대의 마지막 날(마감) */
const lastDayOf = (event: EventApi): ISODate | null => (event.end ? lastDayBefore(event.end) : null);

/** 시각 있는 할 일은 주·일 뷰의 시간 칸에 30분 길이(defaultTimedEventDuration)로, 없는 것은 종일 줄에 놓인다 */
const startOf = ({ date, time }: { date: ISODate; time: string | null }) => ({
  start: time ? `${date}T${time}` : date,
  allDay: !time,
});

/**
 * 끌어 놓은 일정의 새 자리를 도메인 명령으로 바꾼다(docs/spec-v2.md "캘린더" 끌기 규칙). 새 자리는 FullCalendar가 그린 그대로 읽는다.
 * 업무 막대: 마감을 막대의 새 마지막 날로 옮기고, 시작일을 같은 날수만큼 옮기는 것(시작일이 없으면 마감만)은 도메인이 한다.
 *   시간 칸으로는 eventAllow가 막는다. 막대가 시각 일정이 되면 end가 없어(allDayMaintainDuration 기본값) null이다.
 * 할 일: 예정일은 놓은 날, 시각은 놓은 자리다. 월 뷰에서는 FullCalendar가 원래 시각을 그대로 두고, 종일 줄이면 시각이 없다.
 *   FullCalendar는 원래 시각에서 30분씩 옮기므로(09:15 → 09:45), 주·일 뷰에서는 시간 칸에 놓았다고 알리고 칸의 시작에 맞추는 것은 도메인이 한다.
 * 앞으로의 반복 일정은 끌 수 없다(editable: false). 끌렸더라도 원래 자리로 돌린다.
 * null이면 원래 자리로 돌린다.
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

/** 업무 막대의 끝을 늘이거나 줄인 결과: 마감만 바꾼다. 앞쪽 끝은 조절하지 않고(eventResizableFromStart를 켜지 않음), 할 일은 길이를 조절할 수 없다 */
function resizeCommand(event: EventApi): Command | null {
  const entry = entryOf(event);
  const due = lastDayOf(event);
  return entry.kind === "project" && due ? { type: "project.update", id: entry.item.id, patch: { due } } : null;
}

/** 칸 안의 할 일·앞으로의 반복 일정 한 줄: 리스트 색 점, 앞자리(체크박스 또는 반복 표시), 시각, 제목, 뒤에 붙는 상태 */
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

/** 날짜 글자에 공휴일 이름을 한 단계 작게(sm) 붙인다. 좁으면 이름을 말줄임하고 툴팁으로 전체를 보인다 */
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

/** 캘린더 뷰의 월·주·일 뷰. 마지막에 본 것을 기억한다(app/uiPrefs) */
export type CalendarPeriod = "month" | "week" | "day";
export const CALENDAR_PERIODS: readonly CalendarPeriod[] = ["month", "week", "day"];
const FC_VIEW: Record<CalendarPeriod, string> = { month: "dayGridMonth", week: "timeGridWeek", day: "timeGridDay" };
const periodOf = (viewType: string): CalendarPeriod | undefined =>
  CALENDAR_PERIODS.find((p) => FC_VIEW[p] === viewType);
/** 머리글의 [월|주|일]과 [‹][›]의 이름("이전 월", "다음 주"). FullCalendar 한국어 로케일의 단추 글자와 같다 */
const PERIOD_UNIT: Record<CalendarPeriod, string> = { month: "월", week: "주", day: "일" };
/** [오늘]이 가는 곳 */
const TODAY_TOOLTIP: Record<CalendarPeriod, string> = { month: "이번 달로", week: "이번 주로", day: "오늘로" };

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
  // 지금 보이는 기간(첫날과 마지막 날). 앞으로의 반복 일정은 이 안에서만 계산한다. FullCalendar가 처음 그린 뒤 datesSet으로 알려 준다
  const [range, setRange] = useState<CalendarRange | undefined>(undefined);
  // 머리글은 FullCalendar 도구 막대 대신 Astryx로 그린다(#18). 컨트롤러가 FullCalendar의 제목·[오늘] 상태를 주고 날짜가 바뀌면 다시 그린다
  const controller = useCalendarController();
  // FullCalendar는 일정 묶음(event source)이 바뀌었는지를 배열의 객체 동일성으로 보고, 바뀐 묶음만 다시 읽는다.
  // 그래서 업무·할 일과 앞으로의 반복 일정을 두 묶음으로 나눈다. 날짜를 옮기면(이전·다음, 뷰 바꾸기) 앞으로의 반복 일정만 새로 만들고,
  // 업무·할 일 묶음은 데이터가 그대로면 같은 배열로 남는다.
  const { base, taskCount, days } = useMemo(() => {
    const cal = calendar(data, { hidden }, today, KOREAN_HOLIDAYS);
    // 쉬는 날·공휴일 표시는 날짜로 찾는다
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
      // 같은 날 안의 순서는 도메인이 정한 순서(질의 결과의 순서)를 그대로 쓴다
      ...cal.tasks.map((t, i) => ({
        id: t.id,
        title: t.title,
        ...startOf(t),
        editable: t.movable, // 끌 수 있는지는 도메인이 정한다(완료한 할 일은 끌 수 없다)
        durationEditable: false, // 할 일의 길이는 조절할 수 없다
        order: 1 + i,
        entry: { kind: "task", item: t } satisfies Item,
      })),
    ];
    return { base, taskCount: cal.tasks.length, days };
  }, [data, hidden, today]);
  // 앞으로의 반복 일정은 같은 날 안에서 할 일 뒤에, 도메인이 정한 순서대로 놓는다. id는 도메인이 할 일 id와 겹치지 않게 만든다
  const upcoming = useMemo(
    () =>
      range
        ? calendar(data, { hidden, range }, today, KOREAN_HOLIDAYS).upcoming.map((u, i) => ({
            id: u.id,
            title: u.title,
            ...startOf(u),
            editable: false, // 끌 수 없다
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
   * 놓은 결과를 명령으로 적용한다. 도메인이 거부하면 FullCalendar에 원래 자리로 돌리라고 알린다(revert).
   * 데이터가 그대로면 일정 묶음도 같은 배열이라 FullCalendar가 스스로 돌아오지 않는다(조사 3.8). 성공하면 이미 새 자리에 그려져 있다
   */
  const applyOrRevert = (info: EventDropInfo | EventResizeDoneInfo, command: Command | null) => {
    const message = command ? dispatch(command) : null;
    if (command && !message) return;
    info.revert();
    if (message) showToast({ body: message, type: "error", uniqueID: "calendar-drop" });
  };

  return (
    <Layout
      height="fill"
      header={
        // 체크리스트·타임라인과 같은 머리글. 단추는 앱의 다른 곳과 같은 컴포넌트다: [월|주|일]은 상세 패널 [편집|보기]처럼,
        // [‹][›]는 설정의 해 넘기기처럼, [오늘]은 타임라인 [오늘]처럼(#18)
        <LayoutHeader hasDivider padding={4}>
          <HStack gap={3} align="center" hAlign="between" minHeight="var(--size-element-sm)">
            <Heading level={3}>{controller.view?.title ?? ""}</Heading>
            <HStack gap={3} align="center">
              <SegmentedControl
                label="보기"
                size="sm"
                value={period}
                onChange={(p) => controller.changeView(FC_VIEW[p as CalendarPeriod])}
              >
                {CALENDAR_PERIODS.map((p) => (
                  <SegmentedControlItem key={p} value={p} label={PERIOD_UNIT[p]} />
                ))}
              </SegmentedControl>
              <HStack gap={1} align="center">
                <IconButton
                  label={`이전 ${PERIOD_UNIT[period]}`}
                  icon={<Icon icon={ChevronLeft} />}
                  variant="ghost"
                  size="sm"
                  onClick={() => controller.prev()}
                />
                <Button
                  label="오늘"
                  size="sm"
                  variant="secondary"
                  tooltip={TODAY_TOOLTIP[period]}
                  // 오늘이 지금 기간 안이면 꺼진다(FullCalendar 도구 막대와 같은 기준)
                  isDisabled={controller.getButtonState().today.isDisabled}
                  onClick={() => controller.today()}
                />
                <IconButton
                  label={`다음 ${PERIOD_UNIT[period]}`}
                  icon={<Icon icon={ChevronRight} />}
                  variant="ghost"
                  size="sm"
                  onClick={() => controller.next()}
                />
              </HStack>
            </HStack>
          </HStack>
        </LayoutHeader>
      }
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
            // 시간 축도 할 일 시각(09:30)처럼 24시간으로 쓴다
            slotHeaderFormat={{ hour: "2-digit", minute: "2-digit", hour12: false }}
            firstDay={1}
            fixedWeekCount={false}
            // 도구 막대는 위 머리글이 Astryx로 그린다(#18)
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
            // 시간 칸 30분은 도메인이 끌어 놓은 시각을 맞추는 칸 길이와 같다(apply.ts TIME_SLOT_MINUTES)
            slotDuration="00:30:00"
            defaultTimedEventDuration="00:30:00"
            dayMaxEvents={5}
            // 일 뷰는 줄이지 않는다. "+n개 더보기"가 가는 곳이라, 거기서도 줄이면 남은 일정을 볼 길이 없다
            views={{ [FC_VIEW.day]: { dayMaxEvents: false } }}
            // "+n개 더보기"는 팝오버 대신 그날의 일 뷰로 간다. 글자는 앱의 링크처럼 강조 색으로 쓴다(#18).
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
            // 끌기와 업무 막대 끝 조절. 끌 수 없는 일정(질의 결과의 movable이 false인 것, 앞으로의 반복 일정)은 일정마다 editable을 끈다.
            // 보이는 기간 밖으로는 끌 수 없다. 그때는 상세 패널에서 날짜를 고친다
            editable
            // 업무는 시간 칸에 놓을 수 없다(여러 날 기간이 1시간 일정이 된다)
            eventAllow={(span, moving) => !moving || entryOf(moving).kind !== "project" || span.allDay}
            eventDrop={(info) =>
              applyOrRevert(
                info,
                dropCommand(info.event, info.view.type === FC_VIEW.week || info.view.type === FC_VIEW.day),
              )
            }
            eventResize={(info) => applyOrRevert(info, resizeCommand(info.event))}
            dayCellTopContent={(arg) => {
              const number = arg.dayNumberText.replace(/일$/, "");
              const holiday = days.get(toISODate(arg.date))?.holiday;
              // 월 칸: 공휴일 이름은 날짜 숫자 앞에, 오른쪽 정렬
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
              // 주·일 머리글: 공휴일 이름은 날짜 뒤에, 가운데 정렬
              return holiday ? (
                <WithHoliday text={arg.text} holiday={holiday} namePlacement="after" justify="center" />
              ) : (
                arg.text
              );
            }}
            dayHeaderClass={(arg) => (headerDay(arg)?.dayOff ? "tk-day-off" : "")}
            eventClick={(info) => {
              // FullCalendar는 클릭을 자체 리스너로 받으므로, 칸 안 체크박스를 누른 경우는 여기서 걸러낸다
              if ((info.jsEvent.target as HTMLElement | null)?.closest(".tk-check")) return;
              const entry = entryOf(info.event);
              // 앞으로의 반복 일정은 지금 열린 반복 할 일을 연다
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
                // 남은 기간은 막대 끝에 붙인다. 일 뷰는 하루만 보여서 업무 중간 날에도 붙인다
                const showDue = info.isEnd || period === "day";
                const due = remainingText(p.remaining);
                // 막대가 좁으면 이름이 먼저 자리를 갖고, 남은 기간은 D-n만 남긴다. "· 영업일 n"은 막대의 ::after(data-more)로 그려 먼저 줄거나 빠진다(calendar.css).
                // 잘린 글자는 마우스를 올리면 툴팁(타임라인 막대와 같은 Astryx Tooltip)으로 다 보인다. 공휴일 정보가 없어 "영업일 최대 n"이면 그 이유도 함께 보인다
                const title = [
                  p.name,
                  showDue ? due : null,
                  showDue && p.remaining.noHolidayInfo ? NO_HOLIDAY_INFO_HINT : null,
                ]
                  .filter(Boolean)
                  .join(" · ");
                const more =
                  showDue && due !== p.remaining.label ? due.slice(p.remaining.label.length).trimStart() : undefined;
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
                // 체크박스 대신 반복 표시를 둔다. 흐리게 하는 것은 일정 요소의 tk-upcoming(calendar.css)이다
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
                      // React 처리기 중 그보다 먼저 도는 것은 캡처 단계뿐이다(조사 4.1·4.2). 멈추면 document의 mousedown 리스너에도 닿지 않으므로
                      // document에 따로 알린다. 바깥을 누르면 닫히는 것(FullCalendar의 선택 등)이 이것으로 닫힌다
                      onMouseDownCapture={(e) => {
                        e.stopPropagation();
                        // 대상은 body로 둔다. document 자신을 대상으로 보내면 FullCalendar의 document 리스너가 대상의 closest를 불러 오류가 난다
                        document.body.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
                      }}
                      // FullCalendar의 일정 요소는 Enter·Space를 eventClick으로 바꾸고 기본 동작을 막는다(조사 4.1). 그래서 체크박스의 이 두 키는
                      // 거기까지 올려 보내지 않는다(v1 버그). 다른 키(⌘Z·⌘K 등 window의 단축키)는 그대로 올려 보낸다
                      onKeyDown={(e) => {
                        if (e.key === " " || e.key === "Enter") e.stopPropagation();
                      }}
                    >
                      <CheckboxInput
                        size="sm"
                        isLabelHidden
                        label={`${t.title} 완료`}
                        value={t.done}
                        onChange={() => dispatch({ type: "task.toggle", id: t.id })}
                      />
                    </span>
                  }
                  time={t.time}
                  title={t.title}
                  isDone={t.done}
                >
                  {/* 칸이 좁아 상태는 점으로만 보여준다 */}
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
