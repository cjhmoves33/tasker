import { Button } from "@astryxdesign/core/Button";
import { CheckboxInput } from "@astryxdesign/core/CheckboxInput";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { Layout, LayoutContent, LayoutHeader } from "@astryxdesign/core/Layout";
import { ScrollableArea } from "@astryxdesign/core/ScrollableArea";
import { StatusDot } from "@astryxdesign/core/StatusDot";
import { Text } from "@astryxdesign/core/Text";
import { useToast } from "@astryxdesign/core/Toast";
import { Tooltip } from "@astryxdesign/core/Tooltip";
import { VStack } from "@astryxdesign/core/VStack";
import { ChevronDown, ChevronRight, ChevronsDownUp, ChevronsUpDown } from "lucide-react";
import {
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  memo,
  useCallback,
  useEffect,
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
  FILTER_INBOX,
  type ISODate,
  type Period,
  type PlanArea,
  type PlanGroup,
  type PlanProject,
  type PlanTask,
  type Progress,
  dateParts,
  daysBetween,
  firstDay,
  isWeekend,
  lastDay,
  movedPeriod,
  outsideOf,
  periodProblem,
  timeline,
  yearOf,
} from "../../../shared/domain";
import {
  INBOX_LABEL,
  NO_HOLIDAY_INFO_HINT,
  UNCLASSIFIED_LABEL,
  dayLabel,
  outsideText,
  periodText,
  progressText,
  remainingText,
  shortDate,
} from "../app/format";
import { KOREAN_HOLIDAYS } from "../app/holidays";
import { loadTimelineFolded, saveTimelineFolded } from "../app/uiPrefs";
import type { Dispatch } from "../app/useTasker";
import { RecurringMark, RemainingText, StatusText, hueVars } from "./common";
import {
  type Bar,
  type DragEdge,
  type TimelineScale,
  type VisibleCells,
  barOf,
  cells,
  daysMoved,
  draggedPeriod,
  offscreenSide,
  timelineScale,
} from "./timelineScale";
import "./timeline.css";

const DAYS_BEFORE_TODAY = 6;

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

type Item = PlanArea | PlanProject | PlanTask;

type Line = {
  key: string;
  name: string;
  item: Item | null;
  parentId: string | null;
  depth: 0 | 1 | 2;
  hue: CSSProperties;
  isFoldable: boolean;
  progress: Progress | null;
  covered: Period | null;
};

const groupName = (g: PlanGroup) => g.area?.name ?? (g.key === FILTER_INBOX ? INBOX_LABEL : UNCLASSIFIED_LABEL);

function linesOf(g: PlanGroup, hue: CSSProperties, folded: ReadonlySet<string>): Line[] {
  const taskLine = (task: PlanTask, parentId: string | null): Line => ({
    key: task.id,
    name: task.name,
    item: task,
    parentId,
    depth: parentId === null ? 1 : 2,
    hue,
    isFoldable: false,
    progress: null,
    covered: null,
  });
  const head: Line = {
    key: g.key,
    name: groupName(g),
    item: g.area,
    parentId: null,
    depth: 0,
    hue,
    isFoldable: true,
    progress: g.area && g.progress,
    covered: g.covered,
  };
  if (folded.has(g.key)) return [head];
  return [
    head,
    ...g.projects.flatMap((p): Line[] => [
      {
        key: p.id,
        name: p.name,
        item: p,
        parentId: g.area?.id ?? null,
        depth: 1,
        hue,
        isFoldable: p.tasks.length > 0,
        progress: p.progress,
        covered: p.covered,
      },
      ...(folded.has(p.id) ? [] : p.tasks.map((t) => taskLine(t, p.id))),
    ]),
    ...g.tasks.map((t) => taskLine(t, null)),
  ];
}

type Drag = { id: string; edge: DragEdge; from: Period; period: Period };

function previewsOf(lines: Line[], drag: Drag | null): Map<string, Period> {
  const previews = new Map<string, Period>();
  if (!drag) return previews;
  previews.set(drag.id, drag.period);
  const days = drag.edge === "move" ? daysMovedBetween(drag.from, drag.period) : 0;
  if (days === 0) return previews;
  for (const { item, parentId } of lines)
    if (item?.movable && parentId !== null && previews.has(parentId))
      previews.set(item.id, movedPeriod(item.period, days));
  return previews;
}

const daysMovedBetween = (from: Period, to: Period) => daysBetween(firstDay(from) ?? "", firstDay(to) ?? "");

function dropCommand({ kind, id }: Item, { edge, from, period: to }: Drag): Command | null {
  if (to.start === from.start && to.due === from.due) return null;
  if (edge === "move") return { type: "period.move", kind, id, days: daysMovedBetween(from, to) };
  const patch = edge === "start" ? { start: to.start } : edge === "end" ? { due: to.due } : to;
  return { type: `${kind}.update`, id, patch };
}

function barText(item: Item, period: Period, progress: Progress | null, outside: string | null): string {
  const { remaining } = item;
  return [
    item.name,
    periodText(period),
    progress && `진행률 ${progressText(progress)}`,
    remaining && remainingText(remaining),
    outside && `${item.kind === "task" ? "업무" : "리스트"} ${outside}`,
    remaining?.noHolidayInfo && NO_HOLIDAY_INFO_HINT,
  ]
    .filter(Boolean)
    .join(" · ");
}

const isKeyboardClick = (e: { detail: number }) => e.detail === 0;
const isMacContextClick = (e: { ctrlKey: boolean }) => e.ctrlKey;

const pressedEdge = (target: EventTarget): DragEdge => {
  const edge = target instanceof Element ? target.closest<HTMLElement>(".tk-tl-handle")?.dataset.edge : undefined;
  return edge === "start" || edge === "end" ? edge : "move";
};

const isLate = (item: Item) => (item.kind === "task" ? item.state === "slipped" : item.remaining?.state === "overdue");

type LaneProps = {
  line: Line;
  scale: TimelineScale;
  today: ISODate;
  isFolded: boolean;
  isStatusAsDot: boolean;
  isSelected: boolean;
  preview: Period | null;
  parent: Period | null;
  dragEdge: DragEdge | null;
  offscreen: "before" | "after" | null;
  onFold: (key: string) => void;
  onSelect: (ref: DetailRef) => void;
  onToggle: (taskId: string) => void;
  onPress: (item: Item, edge: DragEdge, e: ReactPointerEvent) => void;
  onGoTo: (index: number) => void;
  wasDragged: () => boolean;
};

const Lane = memo(function Lane(props: LaneProps) {
  const { line, isFolded, isStatusAsDot, isSelected, onFold, onSelect, onToggle } = props;
  const { item, name, depth, hue } = line;
  const isTask = item?.kind === "task";
  const isDone = isTask && item.state === "done";
  const isMuted = isDone || (isTask && (item.state === "later" || item.state === "undated"));
  return (
    <HStack className="tk-tl-row" data-kind={item?.kind ?? "area"} style={hue}>
      <HStack className="tk-tl-name" data-depth={depth} gap={1} align="center" data-selected={isSelected || undefined}>
        {line.isFoldable ? (
          <HStack
            as="button"
            className="tk-tl-fold"
            aria-label={`${name} ${isFolded ? "펼치기" : "접기"}`}
            aria-expanded={!isFolded}
            onClick={() => onFold(line.key)}
          >
            <Icon icon={isFolded ? ChevronRight : ChevronDown} size="sm" color="secondary" />
          </HStack>
        ) : isTask ? (
          <CheckboxInput
            size="sm"
            isLabelHidden
            label={`${name} 완료`}
            value={isDone}
            onChange={() => onToggle(item.id)}
          />
        ) : (
          <HStack className="tk-tl-fold" aria-hidden />
        )}
        <HStack
          as={item ? "button" : "span"}
          className="tk-tl-open"
          gap={1}
          align="center"
          onClick={item ? () => onSelect({ kind: item.kind, id: item.id }) : undefined}
        >
          {depth === 0 && <HStack as="span" className="tk-tl-dot" aria-hidden />}
          <Text
            maxLines={1}
            weight={depth === 0 || (isTask && item.state === "ongoing") ? "semibold" : isTask ? undefined : "medium"}
            color={isMuted ? "secondary" : "primary"}
            hasStrikethrough={isDone}
          >
            {name}
          </Text>
          {isTask && item.recurring && <RecurringMark />}
        </HStack>
        {item && <LaneStatus item={item} isAsDot={isStatusAsDot} />}
      </HStack>
      <Track {...props} />
    </HStack>
  );
});

const nameColumn = (width: number): CSSProperties => ({ "--tk-tl-name": `${width}px` });

function LaneStatus({ item, isAsDot }: { item: Item; isAsDot: boolean }) {
  const { remaining } = item;
  if (!remaining) return null;
  if (item.kind !== "task") return <RemainingText remaining={remaining} />;
  if (item.state === "slipped") {
    const text = `밀림 ${-remaining.days}일`;
    if (!isAsDot) return <StatusText tone="error">{text}</StatusText>;
    return (
      <Tooltip content={text}>
        <StatusDot variant="error" label={text} />
      </Tooltip>
    );
  }
  if (item.state !== "ongoing") return null;
  return <RemainingText remaining={remaining} text={remaining.days === 0 ? "오늘까지" : undefined} />;
}

function Track({
  line,
  scale,
  today,
  isSelected,
  preview,
  parent,
  dragEdge,
  offscreen,
  onSelect,
  onPress,
  onGoTo,
  wasDragged,
}: LaneProps) {
  const { item, progress, covered } = line;
  const period = preview ?? item?.period ?? null;
  const bar = period && barOf(scale, period);
  const coveredBar = bar === null && covered ? barOf(scale, covered) : null;
  const todayIndex = scale.indexOf(today);
  const isEmpty = item !== null && item.movable && bar === null;
  const late = item && bar && !preview && isLate(item) ? bar.index + bar.span : null;
  return (
    <HStack
      className="tk-tl-track"
      data-empty={isEmpty || undefined}
      style={{ width: cells(scale.dayCount) }}
      onPointerDown={isEmpty ? (e) => onPress(item, "create", e) : undefined}
    >
      {isEmpty && (
        <HStack as="span" className="tk-tl-empty" style={{ left: cells(todayIndex + 1) }}>
          끌어서 기간 넣기
        </HStack>
      )}
      {coveredBar && (
        <HStack
          as="span"
          className="tk-tl-covered"
          style={{ left: cells(coveredBar.index), width: cells(coveredBar.span) }}
        />
      )}
      {late !== null && late <= todayIndex && (
        <HStack as="span" className="tk-tl-late" style={{ left: cells(late), width: cells(todayIndex + 0.5 - late) }} />
      )}
      {item && period && bar && (
        <PlanBar
          item={item}
          period={period}
          bar={bar}
          parent={parent}
          progress={progress}
          scale={scale}
          isSelected={isSelected}
          dragEdge={dragEdge}
          isOffscreen={offscreen !== null}
          onOpen={() => onSelect({ kind: item.kind, id: item.id })}
          onPress={onPress}
          wasDragged={wasDragged}
        />
      )}
      {item && period && bar && offscreen && (
        <HStack
          as="button"
          className="tk-tl-away"
          data-side={offscreen}
          data-late={isLate(item) || undefined}
          aria-label={`${item.name}의 기간으로 스크롤`}
          onClick={() => onGoTo(bar.index)}
        >
          {offscreen === "before" ? `◂ ${shortDate(lastDay(period) ?? "")}` : `${shortDate(firstDay(period) ?? "")} ▸`}
        </HStack>
      )}
    </HStack>
  );
}

function PlanBar({
  item,
  period,
  bar,
  parent,
  progress,
  scale,
  isSelected,
  dragEdge,
  isOffscreen,
  onOpen,
  onPress,
  wasDragged,
}: {
  item: Item;
  period: Period;
  bar: Bar;
  parent: Period | null;
  progress: Progress | null;
  scale: TimelineScale;
  isSelected: boolean;
  dragEdge: DragEdge | null;
  isOffscreen: boolean;
  onOpen: () => void;
  onPress: LaneProps["onPress"];
  wasDragged: () => boolean;
}) {
  const { shape, index, span } = bar;
  const outside = outsideOf(period, parent ?? undefined);
  const outText = outsideText(outside);
  const text = barText(item, period, progress, outText);
  const label = dragEdge ? periodText(period) : item.kind === "project" && progress ? progressText(progress) : null;
  const isLabelInside = item.kind !== "area" && shape !== "mark" && span >= MIN_DAYS_FOR_INSIDE_LABEL;
  const aside = [!isLabelInside && label, outText].filter(Boolean).join(" · ");
  const percent = progress?.total ? (progress.done / progress.total) * 100 : 0;
  const hasHandles = item.movable && shape !== "mark";
  const limits = [
    outside.before > 0 && parent?.start ? scale.indexOf(parent.start) : null,
    outside.after > 0 && parent?.due ? scale.indexOf(parent.due) + 1 : null,
  ].filter((i) => i !== null);
  return (
    <>
      <Tooltip content={text}>
        <HStack
          as="button"
          className="tk-tl-bar"
          aria-label={text}
          tabIndex={-1}
          data-level={item.kind}
          data-state={item.kind === "task" ? item.state : undefined}
          data-shape={shape}
          data-selected={isSelected || undefined}
          data-drag={dragEdge ?? undefined}
          data-invalid={periodProblem(period) !== null || undefined}
          style={{ left: cells(index), width: cells(span), "--tk-progress": `${percent}%` }}
          onPointerDown={(e) => onPress(item, pressedEdge(e.target), e)}
          onClick={(e) => {
            if (isKeyboardClick(e) || !wasDragged()) onOpen();
          }}
        >
          {hasHandles && <HStack as="span" className="tk-tl-handle" data-edge="start" aria-hidden />}
          {isLabelInside && label && (
            <HStack as="span" className="tk-tl-label">
              {label}
            </HStack>
          )}
          {hasHandles && <HStack as="span" className="tk-tl-handle" data-edge="end" aria-hidden />}
        </HStack>
      </Tooltip>
      {limits.map((at) => (
        <HStack key={at} as="span" className="tk-tl-limit" style={{ left: cells(at) }} aria-hidden />
      ))}
      {aside && !isOffscreen && (
        <HStack
          as="span"
          className="tk-tl-aside"
          data-out={outText ? true : undefined}
          style={{ left: cells(index + span) }}
          aria-hidden
        >
          {aside}
        </HStack>
      )}
    </>
  );
}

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
  names: { width: number; isStatusAsDot: boolean };
};

export function TimelineView({ data, today, selected, onSelect, onGoToDeadlines, dispatch, names }: Props) {
  const [showsDone, setShowsDone] = useState(false);
  const [folded, setFolded] = useState(loadTimelineFolded);
  const view = useMemo(() => timeline(data, today, KOREAN_HOLIDAYS, { showsDone }), [data, today, showsDone]);
  const { first, last } = view.range;
  const scale = useMemo(() => timelineScale({ first, last }), [first, last]);
  const axis = useMemo(() => axisOf(scale, view.days, today), [scale, view.days, today]);
  const groups = useMemo(
    () => view.groups.map((g) => linesOf(g, hueVars(data, g.area?.id ?? null), folded)),
    [data, view.groups, folded],
  );
  const lines = useMemo(() => groups.flat(), [groups]);
  const todayIndex = scale.indexOf(today);
  const isEmpty = view.groups.length === 0;
  const scrollerRef = useRef<HTMLDivElement | null>(null);

  const foldable = view.groups.flatMap((g) => [
    g.key,
    ...g.projects.filter((p) => p.tasks.length > 0).map((p) => p.id),
  ]);
  const fold = useCallback((keys: ReadonlySet<string>) => {
    saveTimelineFolded(keys);
    setFolded(keys);
  }, []);
  const toggleFold = useCallback(
    (key: string) => {
      const next = new Set(folded);
      if (!next.delete(key)) next.add(key);
      fold(next);
    },
    [folded, fold],
  );

  const dayWidth = useCallback(
    () => scrollerRef.current?.querySelector<HTMLElement>(".tk-tl-date")?.getBoundingClientRect().width ?? 0,
    [],
  );
  const goTo = useCallback(
    (index: number) => {
      const el = scrollerRef.current;
      if (!el) return;
      const day = dayWidth();
      const daysShown = Math.floor((el.clientWidth - names.width) / day);
      const before = Math.max(0, Math.min(DAYS_BEFORE_TODAY, Math.floor(daysShown / 2)));
      scrollWhenReady(el, (index - before) * day);
    },
    [dayWidth, names.width],
  );

  const goToToday = useEffectEvent(() => goTo(todayIndex));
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

  const visible = useVisibleCells(scrollerRef, isEmpty, scale);

  const showToast = useToast();
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragged = useRef(false);
  const previews = useMemo(() => previewsOf(lines, drag), [lines, drag]);

  const press = useCallback(
    (item: Item, edge: DragEdge, e: ReactPointerEvent) => {
      const scroller = scrollerRef.current;
      dragged.current = false;
      if (!item.movable || !scroller || e.button !== 0 || isMacContextClick(e)) return;
      const x0 = e.clientX;
      const scroll0 = scroller.scrollLeft;
      const width = dayWidth();
      const pressed = Math.floor((x0 - e.currentTarget.getBoundingClientRect().left) / width);
      let current: Drag | null = null;
      const listening = new AbortController();
      const onMove = (ev: PointerEvent) => {
        const dx = ev.clientX - x0 + (scroller.scrollLeft - scroll0);
        if (!dragged.current && Math.abs(dx) < DRAG_THRESHOLD_PX) return;
        dragged.current = true;
        const period = draggedPeriod(scale, item.period, edge, daysMoved(dx, width), pressed);
        if (current && period.start === current.period.start && period.due === current.period.due) return;
        current = { id: item.id, edge, from: item.period, period };
        setDrag(current);
      };
      const onEnd = (ev: Event) => {
        listening.abort();
        setDrag(null);
        const command = ev.type === "pointerup" && current ? dropCommand(item, current) : null;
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
  const toggleTask = useCallback(
    (id: string) =>
      dispatch({ type: "task.toggle", id }, (message) => {
        if (message) showToast({ body: message, type: "error", uniqueID: "rejected" });
      }),
    [dispatch, showToast],
  );

  return (
    <Layout
      height="fill"
      header={
        <LayoutHeader hasDivider padding={4}>
          <HStack gap={3} align="center" hAlign="between" minHeight="var(--size-element-sm)">
            <Heading level={3}>타임라인</Heading>
            {!isEmpty && (
              <HStack gap={1} align="center">
                <Button
                  label={showsDone ? "완료한 할 일 숨기기" : "완료한 할 일 보기"}
                  size="sm"
                  variant="ghost"
                  onClick={() => setShowsDone(!showsDone)}
                />
                <IconButton
                  label="모두 접기"
                  tooltip="모두 접기"
                  icon={<Icon icon={ChevronsDownUp} size="sm" />}
                  size="sm"
                  variant="ghost"
                  isDisabled={foldable.every((key) => folded.has(key))}
                  onClick={() => fold(new Set(foldable))}
                />
                <IconButton
                  label="모두 펼치기"
                  tooltip="모두 펼치기"
                  icon={<Icon icon={ChevronsUpDown} size="sm" />}
                  size="sm"
                  variant="ghost"
                  isDisabled={!foldable.some((key) => folded.has(key))}
                  onClick={() => fold(new Set())}
                />
                <Button
                  label="오늘"
                  size="sm"
                  variant="secondary"
                  tooltip="오늘로 스크롤"
                  onClick={() => goTo(todayIndex)}
                />
              </HStack>
            )}
          </HStack>
        </LayoutHeader>
      }
      content={
        isEmpty ? (
          <LayoutContent padding={4}>
            <EmptyState
              title="진행 중인 업무가 없습니다"
              description="체크리스트 뷰에서 업무나 할 일을 추가하면 여기에 기간이 막대로 보입니다."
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
              style={nameColumn(names.width)}
              data-dragging={drag?.edge}
            >
              <VStack width={`calc(var(--tk-tl-name) + ${cells(scale.dayCount)})`}>
                <DateHeader axis={axis} today={today} />

                <VStack className="tk-tl-body">
                  <ShadeLayer axis={axis} />

                  {groups.map(([head, ...rest]) => (
                    <VStack key={head.key} className="tk-tl-group">
                      {[head, ...rest].map((line) => {
                        const { item } = line;
                        const preview = item && (previews.get(item.id) ?? null);
                        const isDragged = item !== null && drag?.id === item.id;
                        const bar = item && !isDragged ? barOf(scale, preview ?? item.period) : null;
                        return (
                          <Lane
                            key={line.key}
                            line={line}
                            scale={scale}
                            today={today}
                            isFolded={folded.has(line.key)}
                            isStatusAsDot={names.isStatusAsDot}
                            isSelected={item !== null && selected?.kind === item.kind && selected.id === item.id}
                            preview={preview}
                            parent={(line.parentId && previews.get(line.parentId)) || (item?.parent ?? null)}
                            dragEdge={isDragged ? drag.edge : null}
                            offscreen={bar && visible && offscreenSide(bar, visible)}
                            onFold={toggleFold}
                            onSelect={onSelect}
                            onToggle={toggleTask}
                            onPress={press}
                            onGoTo={goTo}
                            wasDragged={wasDragged}
                          />
                        );
                      })}
                    </VStack>
                  ))}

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

function useVisibleCells(
  scrollerRef: React.RefObject<HTMLDivElement | null>,
  isEmpty: boolean,
  scale: TimelineScale,
): VisibleCells | null {
  const [visible, setVisible] = useState<VisibleCells | null>(null);
  useEffect(() => {
    const el = scrollerRef.current;
    if (!el || isEmpty) return;
    const measure = () => {
      const widthOf = (selector: string) => el.querySelector(selector)?.getBoundingClientRect().width ?? 0;
      const day = widthOf(".tk-tl-date");
      if (day === 0) return;
      const first = Math.ceil(el.scrollLeft / day);
      const last = Math.floor((el.scrollLeft + el.clientWidth - widthOf(".tk-tl-corner")) / day) - 1;
      setVisible((now) => (now?.first === first && now.last === last ? now : { first, last }));
    };
    measure();
    const resized = new ResizeObserver(measure);
    resized.observe(el);
    el.addEventListener("scroll", measure, { passive: true });
    return () => {
      resized.disconnect();
      el.removeEventListener("scroll", measure);
    };
  }, [scrollerRef, isEmpty, scale]);
  return visible;
}
