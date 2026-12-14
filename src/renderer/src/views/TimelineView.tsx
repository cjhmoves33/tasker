import { Button } from "@astryxdesign/core/Button";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { Layout, LayoutContent, LayoutHeader } from "@astryxdesign/core/Layout";
import { ScrollableArea } from "@astryxdesign/core/ScrollableArea";
import { Text } from "@astryxdesign/core/Text";
import { useToast } from "@astryxdesign/core/Toast";
import { Tooltip } from "@astryxdesign/core/Tooltip";
import { VStack } from "@astryxdesign/core/VStack";
import {
  type CSSProperties,
  Fragment,
  type PointerEvent as ReactPointerEvent,
  memo,
  useCallback,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  type CalendarDay,
  type Command,
  type Data,
  type DetailRef,
  type ISODate,
  type Period,
  type TimelineRow,
  dateParts,
  isWeekend,
  periodProblem,
  timeline,
  yearOf,
} from "../../../shared/domain";
import { NO_HOLIDAY_INFO_HINT, areaName, dayLabel, periodText, progressText, remainingText } from "../app/format";
import { KOREAN_HOLIDAYS } from "../app/holidays";
import type { Dispatch } from "../app/useTasker";
import { RemainingText, hueVars } from "./common";
import {
  type DragEdge,
  type TimelineScale,
  barCells,
  cells,
  daysMoved,
  draggedPeriod,
  timelineScale,
} from "./timelineScale";
import "./timeline.css";

const DAYS_BEFORE_TODAY = 3;

const MIN_DAYS_FOR_INSIDE_LABEL = 4;

const DRAG_THRESHOLD_PX = 5;

type DateHead = {
  index: number;
  date: ISODate;
  day: number;
  isShaded: boolean;
  isOff: boolean;
  holiday: string | null;
  isMonthStart: boolean;
};

type MonthHead = { index: number; span: number; label: string };

type Axis = { dates: DateHead[]; months: MonthHead[] };

function axisOf(scale: TimelineScale, days: CalendarDay[], today: ISODate): Axis {
  const marked = new Map(days.map((d) => [d.date, d]));
  const dates = Array.from({ length: scale.dayCount }, (_, index): DateHead => {
    const date = scale.dateAt(index);
    const mark = marked.get(date);
    const isOff = mark?.dayOff ?? false;
    return {
      index,
      date,
      day: dateParts(date).day,
      isShaded: isWeekend(date) || isOff,
      isOff,
      holiday: mark?.holiday ?? null,
      isMonthStart: index > 0 && date.endsWith("-01"),
    };
  });
  const months: MonthHead[] = [];
  for (const d of dates) {
    const last = months.at(-1);
    if (last && !d.isMonthStart) last.span++;
    else {
      const { year, month } = dateParts(d.date);
      const label = year === yearOf(today) ? `${month}월` : `${year}년 ${month}월`;
      months.push({ index: d.index, span: 1, label });
    }
  }
  return { dates, months };
}

/**
 * 가로 스크롤 자리를 정한다. ScrollableArea는 붙은 뒤 크기를 재고 나서야 가로 스크롤을 켜서(useScrollableArea의 "effective axis"),
 * 처음 그린 직후에는 scrollLeft가 먹지 않는다. 자리가 잡힐 때까지 몇 프레임 다시 해 본다(끝까지 못 가는 자리면 그만둔다)
 */
function scrollWhenReady(el: HTMLElement, left: number, tries = 10): void {
  el.scrollLeft = left;
  const isReached = Math.abs(el.scrollLeft - left) < 1;
  const isAtEnd = getComputedStyle(el).overflowX === "auto" && el.scrollLeft >= el.scrollWidth - el.clientWidth - 1;
  if (isReached || isAtEnd || tries === 0) return;
  requestAnimationFrame(() => scrollWhenReady(el, left, tries - 1));
}

function barText(row: TimelineRow): string {
  return [
    row.name,
    periodText(row),
    row.start ? null : "시작일 없음",
    `진행률 ${progressText(row.progress)}`,
    remainingText(row.remaining),
    row.remaining.noHolidayInfo ? NO_HOLIDAY_INFO_HINT : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

function dropCommand(row: TimelineRow, edge: DragEdge, to: Period): Command | null {
  if (edge === "start")
    return to.start === row.start ? null : { type: "project.update", id: row.id, patch: { start: to.start } };
  if (to.due === row.due) return null;
  return edge === "move"
    ? { type: "project.move", id: row.id, due: to.due }
    : { type: "project.update", id: row.id, patch: { due: to.due } };
}

type Drag = { id: string; edge: DragEdge; period: Period };

type LaneProps = {
  row: TimelineRow;
  scale: TimelineScale;
  hue: CSSProperties;
  isSelected: boolean;
  drag: Drag | null;
  onSelect: (ref: DetailRef) => void;
  onPress: (row: TimelineRow, edge: DragEdge, e: ReactPointerEvent) => void;
  wasDragged: () => boolean;
};

const isKeyboardClick = (e: { detail: number }) => e.detail === 0;
const isMacContextClick = (e: { ctrlKey: boolean }) => e.ctrlKey;

const pressedEdge = (target: EventTarget): DragEdge => {
  const edge = target instanceof Element ? target.closest<HTMLElement>(".tk-tl-handle")?.dataset.edge : undefined;
  return edge === "start" || edge === "end" ? edge : "move";
};

const Lane = memo(function Lane({ row, scale, hue, isSelected, drag, onSelect, onPress, wasDragged }: LaneProps) {
  const open = () => onSelect({ kind: "project", id: row.id });
  const shown = drag?.period ?? row;
  const { index, span } = barCells(scale, shown.start, shown.due);
  const isMark = row.start === null;
  const isInvalid = periodProblem(shown.start, shown.due) !== null;
  const text = barText(row);
  const progress = row.progress.total ? (row.progress.done / row.progress.total) * 100 : 0;
  const hasEdges = row.movable && !isMark;
  return (
    <HStack className="tk-tl-row">
      <HStack
        as="button"
        className="tk-tl-name"
        gap={2}
        align="center"
        hAlign="between"
        data-selected={isSelected || undefined}
        onClick={open}
      >
        <Text maxLines={1} color="inherit">
          {row.name}
        </Text>
        <RemainingText remaining={row.remaining} />
      </HStack>
      <HStack className="tk-tl-track" style={{ width: cells(scale.dayCount) }}>
        <Tooltip content={text}>
          <HStack
            as="button"
            className="tk-tl-bar"
            aria-label={text}
            tabIndex={-1}
            data-shape={isMark ? "mark" : "bar"}
            data-label={isMark || span < MIN_DAYS_FOR_INSIDE_LABEL ? "outside" : "inside"}
            data-selected={isSelected || undefined}
            data-drag={drag?.edge}
            data-invalid={isInvalid || undefined}
            style={{ ...hue, left: cells(index), width: cells(span), "--tk-progress": `${progress}%` }}
            onPointerDown={(e) => onPress(row, pressedEdge(e.target), e)}
            onClick={(e) => {
              if (isKeyboardClick(e) || !wasDragged()) open();
            }}
          >
            {hasEdges && <HStack as="span" className="tk-tl-handle" data-edge="start" aria-hidden />}
            <HStack as="span" className="tk-tl-label">
              {drag ? periodText(drag.period, { datesOnly: true }) : progressText(row.progress)}
            </HStack>
            {hasEdges && <HStack as="span" className="tk-tl-handle" data-edge="end" aria-hidden />}
          </HStack>
        </Tooltip>
      </HStack>
    </HStack>
  );
});

const DateHeader = memo(function DateHeader({ axis, today }: { axis: Axis; today: ISODate }) {
  return (
    <HStack className="tk-tl-head">
      <VStack className="tk-tl-corner" />
      <VStack>
        <HStack>
          {axis.months.map((m) => (
            <HStack key={m.index} className="tk-tl-month" align="center" style={{ width: cells(m.span) }}>
              <Text type="label" color="secondary" className="tk-tl-month__label">
                {m.label}
              </Text>
            </HStack>
          ))}
        </HStack>
        <HStack>
          {axis.dates.map((d) => {
            const cell = (
              <VStack
                key={d.date}
                className="tk-tl-date"
                hAlign="center"
                vAlign="center"
                data-shade={d.isShaded || undefined}
                data-off={d.isOff || undefined}
                data-today={d.date === today || undefined}
                data-month-start={d.isMonthStart || undefined}
                tabIndex={d.holiday ? 0 : undefined}
                aria-label={d.holiday ? `${dayLabel(d.date)} ${d.holiday}` : undefined}
              >
                <HStack as="span" className="tk-tl-date__num">
                  {d.day}
                </HStack>
              </VStack>
            );
            return d.holiday ? (
              <Tooltip key={d.date} content={d.holiday}>
                {cell}
              </Tooltip>
            ) : (
              cell
            );
          })}
        </HStack>
      </VStack>
    </HStack>
  );
});

const ShadeLayer = memo(function ShadeLayer({ axis }: { axis: Axis }) {
  return (
    <VStack className="tk-tl-layer" aria-hidden>
      {axis.dates
        .filter((d) => d.isShaded)
        .map((d) => (
          <VStack key={d.date} className="tk-tl-shade" style={{ left: cells(d.index) }} />
        ))}
      {axis.months.slice(1).map((m) => (
        <VStack key={m.index} className="tk-tl-month-line" style={{ left: cells(m.index) }} />
      ))}
    </VStack>
  );
});

type Props = {
  data: Data;
  today: ISODate;
  selected: DetailRef | null;
  onSelect: (ref: DetailRef) => void;
  onGoToDeadlines: () => void;
  dispatch: Dispatch;
};

export function TimelineView({ data, today, selected, onSelect, onGoToDeadlines, dispatch }: Props) {
  const view = useMemo(() => timeline(data, today, KOREAN_HOLIDAYS), [data, today]);
  const { first, last } = view.range;
  const scale = useMemo(() => timelineScale({ first, last }), [first, last]);
  const axis = useMemo(() => axisOf(scale, view.days, today), [scale, view.days, today]);
  const hues = useMemo(() => view.groups.map((g) => hueVars(data, g.area?.id ?? null)), [data, view.groups]);
  const todayIndex = scale.indexOf(today);
  const isEmpty = view.groups.length === 0;
  const scrollerRef = useRef<HTMLDivElement | null>(null);

  const dayWidth = useCallback(
    () => scrollerRef.current?.querySelector<HTMLElement>(".tk-tl-date")?.getBoundingClientRect().width ?? 0,
    [],
  );
  const scrollToToday = () => {
    const el = scrollerRef.current;
    if (el) scrollWhenReady(el, (todayIndex - DAYS_BEFORE_TODAY) * dayWidth());
  };

  const goToToday = useEffectEvent(scrollToToday);
  useLayoutEffect(() => {
    if (!isEmpty) goToToday();
  }, [isEmpty]);

  const shownFirst = useRef(first);
  const keepPlace = useEffectEvent((nextFirst: ISODate) => {
    const el = scrollerRef.current;
    if (el && shownFirst.current !== nextFirst) el.scrollLeft += scale.indexOf(shownFirst.current) * dayWidth();
    shownFirst.current = nextFirst;
  });
  useLayoutEffect(() => {
    keepPlace(first);
  }, [first]);

  const showToast = useToast();
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragged = useRef(false);

  const press = useCallback(
    (row: TimelineRow, edge: DragEdge, e: ReactPointerEvent) => {
      const scroller = scrollerRef.current;
      dragged.current = false;
      if (!row.movable || !scroller || e.button !== 0 || isMacContextClick(e)) return;
      const x0 = e.clientX;
      const scroll0 = scroller.scrollLeft;
      const width = dayWidth();
      let period: Period | null = null;
      const listening = new AbortController();
      const onMove = (ev: PointerEvent) => {
        const dx = ev.clientX - x0 + (scroller.scrollLeft - scroll0);
        if (!dragged.current && Math.abs(dx) < DRAG_THRESHOLD_PX) return;
        dragged.current = true;
        const next = draggedPeriod(scale, row, edge, daysMoved(dx, width));
        if (period && next.start === period.start && next.due === period.due) return;
        period = next;
        setDrag({ id: row.id, edge, period });
      };
      const onEnd = (ev: Event) => {
        listening.abort();
        setDrag(null);
        const command = ev.type === "pointerup" && period ? dropCommand(row, edge, period) : null;
        if (!command) return;
        dispatch(command, (message) => {
          if (message) showToast({ body: message, type: "error", uniqueID: "timeline-drop" });
        });
      };
      const { signal } = listening;
      window.addEventListener("pointermove", onMove, { signal });
      window.addEventListener("pointerup", onEnd, { signal });
      window.addEventListener("pointercancel", onEnd, { signal });
      window.addEventListener("blur", onEnd, { signal });
    },
    [scale, dispatch, showToast, dayWidth],
  );
  const wasDragged = useCallback(() => dragged.current, []);

  return (
    <Layout
      height="fill"
      header={
        <LayoutHeader hasDivider padding={4}>
          <HStack gap={3} align="center" hAlign="between" minHeight="var(--size-element-sm)">
            <Heading level={3}>타임라인</Heading>
            {!isEmpty && (
              <Button label="오늘" size="sm" variant="secondary" tooltip="오늘로 스크롤" onClick={scrollToToday} />
            )}
          </HStack>
        </LayoutHeader>
      }
      content={
        isEmpty ? (
          <LayoutContent padding={4}>
            <EmptyState
              title="진행 중인 업무가 없습니다"
              description="체크리스트 뷰의 리스트·마감 임박·미분류에서 업무를 마감과 함께 추가하면 여기에 기간이 막대로 보입니다."
              isCompact
              actions={<Button label="마감 임박으로 가기" variant="secondary" onClick={onGoToDeadlines} />}
            />
          </LayoutContent>
        ) : (
          <LayoutContent padding={0} isScrollable={false}>
            <ScrollableArea
              ref={scrollerRef}
              axis="both"
              label="타임라인"
              height="100%"
              className="tk-timeline"
              data-dragging={drag?.edge}
            >
              <VStack width={`calc(var(--tk-tl-name) + ${cells(scale.dayCount)})`}>
                <DateHeader axis={axis} today={today} />

                <VStack className="tk-tl-body">
                  <ShadeLayer axis={axis} />

                  {view.groups.map((g, i) => {
                    const hue = hues[i];
                    return (
                      <Fragment key={g.area?.id ?? "unclassified"}>
                        <HStack className="tk-tl-row" data-kind="group" data-first={i === 0 || undefined}>
                          <HStack className="tk-tl-name" gap={2} align="center" style={hue}>
                            <HStack as="span" className="tk-tl-dot" aria-hidden />
                            <Text type="label" color="secondary" maxLines={1}>
                              {areaName(g.area)} · {g.rows.length}
                            </Text>
                          </HStack>
                        </HStack>
                        {g.rows.map((row) => (
                          <Lane
                            key={row.id}
                            row={row}
                            scale={scale}
                            hue={hue}
                            isSelected={selected?.kind === "project" && selected.id === row.id}
                            drag={drag?.id === row.id ? drag : null}
                            onSelect={onSelect}
                            onPress={press}
                            wasDragged={wasDragged}
                          />
                        ))}
                      </Fragment>
                    );
                  })}

                  <VStack className="tk-tl-layer" aria-hidden>
                    <VStack className="tk-tl-today" style={{ left: cells(todayIndex + 0.5) }} />
                  </VStack>
                </VStack>
              </VStack>
            </ScrollableArea>
          </LayoutContent>
        )
      }
    />
  );
}
