import { Button } from '@astryxdesign/core/Button'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { Heading } from '@astryxdesign/core/Heading'
import { HStack } from '@astryxdesign/core/HStack'
import { Layout, LayoutContent, LayoutHeader } from '@astryxdesign/core/Layout'
import { ScrollableArea } from '@astryxdesign/core/ScrollableArea'
import { Text } from '@astryxdesign/core/Text'
import { useToast } from '@astryxdesign/core/Toast'
import { Tooltip } from '@astryxdesign/core/Tooltip'
import { VStack } from '@astryxdesign/core/VStack'
import { getDay, parseISO } from 'date-fns'
import { type CSSProperties, Fragment, type PointerEvent as ReactPointerEvent, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { type CalendarDay, type Command, type Data, type DetailRef, type ISODate, type TimelineRow, timeline, yearOf } from '../../../shared/domain'
import { NO_HOLIDAY_INFO_HINT, UNCLASSIFIED_LABEL, dayLabel, progressText, remainingText, shortDate } from '../app/format'
import { KOREAN_HOLIDAYS } from '../app/holidays'
import type { Dispatch } from '../app/useTasker'
import { StatusText, hueVars } from './common'
import {
  type DragEdge,
  type Period,
  type TimelineScale,
  barCells,
  cellOffset,
  cellSpan,
  daysMoved,
  draggedPeriod,
  offsetPx,
  timelineScale,
} from './timelineScale'
import './timeline.css'

/** 처음 열 때와 [오늘]에서 오늘 앞에 보이게 둘 날 수 */
const DAYS_BEFORE_TODAY = 3

/** 막대가 이 날 수보다 짧으면 진행률과 D-n을 막대 바로 오른쪽 바깥에 쓴다(긴 경우인 "12/14 D+120"도 하루 칸 4개 안에 들어간다) */
const LABEL_INSIDE_DAYS = 4

/** 막대를 누른 채 이만큼(px) 움직여야 끌기가 시작된다. 그보다 적게 움직이고 떼면 누르기(상세 패널 열기)다. 캘린더(FullCalendar eventDragMinDistance 기본값)와 같다 */
const DRAG_THRESHOLD_PX = 5

/** 날짜 머리줄의 칸 하나 */
type DateHead = {
  index: number
  date: ISODate
  day: number
  /** 주말이거나 쉬는 날: 칸을 흐리게 칠한다 */
  isShaded: boolean
  /** 쉬는 날: 숫자를 빨갛게 */
  isOff: boolean
  /** 공휴일 이름(툴팁). 직접 더한 쉬는 날은 null */
  holiday: string | null
  isMonthStart: boolean
}

/** 날짜 머리줄의 달 하나: 그 달이 보이는 기간에서 걸치는 칸 */
type MonthHead = { index: number; span: number; label: string }

/** 날짜 머리줄(달과 날짜)과 칸 칠하기. 주말은 화면이 날짜로 정하고, 쉬는 날·공휴일 이름은 질의 결과(days)를 쓴다 */
function axisOf(scale: TimelineScale, days: CalendarDay[], today: ISODate): { dates: DateHead[]; months: MonthHead[] } {
  const marked = new Map(days.map((d) => [d.date, d]))
  const dates = Array.from({ length: scale.days }, (_, index): DateHead => {
    const date = scale.dateAt(index)
    const dow = getDay(parseISO(date))
    const mark = marked.get(date)
    const isOff = mark?.dayOff ?? false
    return {
      index,
      date,
      day: Number(date.slice(8)),
      isShaded: dow === 0 || dow === 6 || isOff,
      isOff,
      holiday: mark?.holiday ?? null,
      isMonthStart: index > 0 && date.endsWith('-01'),
    }
  })
  const months: MonthHead[] = []
  for (const d of dates) {
    const last = months.at(-1)
    if (last && !d.isMonthStart) last.span++
    else {
      const month = Number(d.date.slice(5, 7))
      // 올해가 아닌 달은 해를 함께 쓴다
      const label = yearOf(d.date) === yearOf(today) ? `${month}월` : `${yearOf(d.date)}년 ${month}월`
      months.push({ index: d.index, span: 1, label })
    }
  }
  return { dates, months }
}

/**
 * 가로 스크롤 자리를 정한다. ScrollableArea는 붙은 뒤 크기를 재고 나서야 가로 스크롤을 켜서(useScrollableArea의 "effective axis"),
 * 처음 그린 직후에는 scrollLeft가 먹지 않는다. 자리가 잡힐 때까지 몇 프레임 다시 해 본다(끝까지 못 가는 자리면 그만둔다)
 */
function scrollWhenReady(el: HTMLElement, left: number, tries = 10): void {
  el.scrollLeft = left
  const isReached = Math.abs(el.scrollLeft - left) < 1
  // 스크롤이 켜졌는데 오른쪽 끝에 닿아 더 갈 수 없는 자리
  const isAtEnd = getComputedStyle(el).overflowX === 'auto' && el.scrollLeft >= el.scrollWidth - el.clientWidth - 1
  if (isReached || isAtEnd || tries === 0) return
  requestAnimationFrame(() => scrollWhenReady(el, left, tries - 1))
}

/** 막대의 이름·툴팁: 결제 페이지 리뉴얼 · 12/1 ~ 12/18 마감 · 진행률 2/4 · D-9 · 영업일 7 */
function barText(row: TimelineRow): string {
  const period = row.start ? `${shortDate(row.start)} ~ ${shortDate(row.due)} 마감` : `${shortDate(row.due)} 마감 · 시작일 없음`
  return [row.name, period, `진행률 ${progressText(row.progress)}`, remainingText(row.remaining), row.remaining.noHolidayInfo ? NO_HOLIDAY_INFO_HINT : null]
    .filter(Boolean)
    .join(' · ')
}

/** 끄는 동안 막대에 쓰는 기간: 12/4 ~ 12/21. 시작일 없는 업무는 마감 하나(12/14) */
const periodText = (p: Period) => (p.start ? `${shortDate(p.start)} ~ ${shortDate(p.due)}` : shortDate(p.due))

/**
 * 놓은 기간 → 도메인 명령 하나(spec-v3 "도메인: 명령" 타임라인 끌기). 끌기 한 번이 명령 하나, 실행 취소 한 단계다.
 * 통째로 옮기면 업무 옮기기 명령에 새 마감만 넘긴다. 시작일을 같은 날수만큼 옮기는 것(시작일이 없으면 마감만)은 도메인이 한다.
 * 끝을 끌면 업무 수정 명령으로 그 날짜만 바꾼다. 시작일이 마감보다 늦으면 도메인이 거부한다(start-after-due).
 * 날짜가 그대로면 null(명령을 보내지 않는다)
 */
function dropCommand(row: TimelineRow, edge: DragEdge, to: Period): Command | null {
  if (edge === 'start') return to.start === row.start ? null : { type: 'project.update', id: row.id, patch: { start: to.start } }
  if (to.due === row.due) return null
  return edge === 'move' ? { type: 'project.move', id: row.id, due: to.due } : { type: 'project.update', id: row.id, patch: { due: to.due } }
}

/** 지금 끄는 막대: 업무, 끄는 곳, 놓으면 될 기간(미리보기) */
type Drag = { id: string; edge: DragEdge; period: Period }

type LaneProps = {
  row: TimelineRow
  scale: TimelineScale
  hue: CSSProperties
  isSelected: boolean
  /** 이 막대를 끄는 중이면 그 끌기. 막대를 이 기간 자리에 그린다 */
  drag: Drag | null
  onSelect: (ref: DetailRef) => void
  /** 막대(또는 양쪽 끝 손잡이)를 눌렀다. 끌기가 시작될 수 있다 */
  onPress: (row: TimelineRow, edge: DragEdge, e: ReactPointerEvent) => void
  /** 방금 누른 것이 끌기였다(그 뒤의 click으로 상세 패널을 열지 않는다) */
  wasDragged: () => boolean
}

/** 업무 한 줄: 왼쪽 이름 칸과 시간축 위의 막대. 이름이나 막대를 누르면 상세 패널을 연다. 막대는 끌어서 기간을 바꾼다 */
function Lane({ row, scale, hue, isSelected, drag, onSelect, onPress, wasDragged }: LaneProps) {
  const open = () => onSelect({ kind: 'project', id: row.id })
  // 끄는 동안에는 놓으면 될 기간 자리에 그린다. 놓은 뒤의 자리도 같은 계산(barCells)이라 미리보기와 결과가 어긋나지 않는다
  const shown = drag?.period ?? row
  const { index, span } = barCells(scale, shown.start, shown.due)
  const isMark = row.start === null
  // 시작일이 마감보다 늦은 미리보기: 놓으면 거부된다는 것을 미리 보인다
  const isInvalid = shown.start !== null && shown.start > shown.due
  const text = barText(row)
  const progress = row.progress.total ? (row.progress.done / row.progress.total) * 100 : 0
  // 양쪽 끝 손잡이. 시작일 없는 업무(마름모)는 마감만 옮기므로 없다
  const hasEdges = row.movable && !isMark
  return (
    <HStack className="tk-tl-row" data-kind="project">
      <HStack as="button" className="tk-tl-name" gap={2} align="center" hAlign="between" data-selected={isSelected || undefined} onClick={open}>
        <Text maxLines={1} color="inherit">
          {row.name}
        </Text>
        {/* 마감 초과는 이름 칸에도 붙인다. 오늘 앞 며칠만 보이게 열어서, 마감이 지난 막대는 왼쪽 밖에 있을 때가 많다 */}
        {row.overdue && <StatusText tone="error">{row.remaining.label}</StatusText>}
      </HStack>
      <HStack className="tk-tl-track" style={{ width: cellSpan(scale.days) }}>
        <Tooltip content={text}>
          <HStack
            as="button"
            className="tk-tl-bar"
            aria-label={text}
            // 키보드로는 같은 일을 하는 업무 이름 칸에 간다(줄마다 Tab이 두 번 서지 않게). 끌기는 포인터로만 하고,
            // 키보드로 날짜를 바꿀 때는 이름 칸으로 상세 패널을 연다(캘린더 끌기와 같다)
            tabIndex={-1}
            // 마름모(시작일 없음)는 늘 바깥에 쓴다
            data-shape={isMark ? 'mark' : 'bar'}
            data-label={isMark || span < LABEL_INSIDE_DAYS ? 'outside' : 'inside'}
            data-tone={row.remaining.state}
            data-selected={isSelected || undefined}
            data-drag={drag?.edge}
            data-invalid={isInvalid || undefined}
            style={{ ...hue, left: cellOffset(index), width: cellSpan(span), '--tk-progress': `${progress}%` } as CSSProperties}
            onPointerDown={(e) => onPress(row, ((e.target as HTMLElement).closest<HTMLElement>('.tk-tl-handle')?.dataset.edge as DragEdge | undefined) ?? 'move', e)}
            // 끈 뒤에 오는 click은 버린다. 키보드(Enter·Space)로 누른 click(detail 0)은 늘 연다
            onClick={(e) => {
              if (e.detail === 0 || !wasDragged()) open()
            }}
          >
            {hasEdges && <HStack as="span" className="tk-tl-handle" data-edge="start" aria-hidden />}
            {drag ? (
              // 끄는 동안에는 진행률·D-n 대신 놓으면 될 날짜를 쓴다
              <HStack as="span" className="tk-tl-label">
                {periodText(drag.period)}
              </HStack>
            ) : (
              <HStack as="span" className="tk-tl-label">
                <HStack as="span" className="tk-tl-progress">
                  {progressText(row.progress)}
                </HStack>
                <HStack as="span" className="tk-tl-due">
                  {row.remaining.label}
                </HStack>
              </HStack>
            )}
            {hasEdges && <HStack as="span" className="tk-tl-handle" data-edge="end" aria-hidden />}
          </HStack>
        </Tooltip>
      </HStack>
    </HStack>
  )
}

type Props = {
  data: Data
  today: ISODate
  /** 상세 패널에 열린 항목. 그 업무의 이름 칸과 막대를 고른 모양으로 그린다 */
  selected: DetailRef | null
  onSelect: (ref: DetailRef) => void
  dispatch: Dispatch
}

/**
 * 타임라인 뷰(spec-v3 "타임라인 뷰 화면"): 진행 중인 업무를 리스트별로 묶어 가로 시간축(한 칸 하루) 위에 한 줄씩 막대로 그린다.
 * 왼쪽 업무 이름 칸과 위쪽 날짜 머리줄은 스크롤해도 남는다(position: sticky). 막대를 끌어 기간을 바꾼다.
 */
export function TimelineView({ data, today, selected, onSelect, dispatch }: Props) {
  const view = useMemo(() => timeline(data, today, KOREAN_HOLIDAYS), [data, today])
  const { from, to } = view.range
  const scale = useMemo(() => timelineScale({ from, to }), [from, to])
  const axis = useMemo(() => axisOf(scale, view.days, today), [scale, view.days, today])
  const todayIndex = scale.indexOf(today)
  const isEmpty = view.groups.length === 0
  const scrollerRef = useRef<HTMLDivElement | null>(null)

  /** 그려진 하루 칸 폭(px). 머리줄의 날짜 칸 하나를 잰다(하루 폭은 토큰이라 글자 크기 설정을 따라간다) */
  const dayWidth = () => scrollerRef.current?.querySelector<HTMLElement>('.tk-tl-date')?.getBoundingClientRect().width ?? 0
  /** 오늘이 시간축 왼쪽 가까이 오게 한다. 오늘 앞 며칠이 보인다 */
  const scrollToToday = () => {
    const el = scrollerRef.current
    if (el) scrollWhenReady(el, offsetPx(todayIndex - DAYS_BEFORE_TODAY, dayWidth()))
  }

  // 처음 열 때(빈 안내에서 업무가 생겼을 때도) 오늘로 간다. 그 뒤에는 사용자가 스크롤한 자리를 지킨다
  useLayoutEffect(() => {
    if (!isEmpty) scrollToToday()
  }, [isEmpty])

  // 보이는 기간의 첫날이 바뀌면(업무 날짜가 바뀌어 앞쪽 여유가 늘거나 줆) 칸이 통째로 밀리므로, 보던 날짜가 그 자리에 남게 스크롤을 옮긴다
  const shownFrom = useRef(from)
  useLayoutEffect(() => {
    const el = scrollerRef.current
    if (el && shownFrom.current !== from) el.scrollLeft += offsetPx(scale.indexOf(shownFrom.current), dayWidth())
    shownFrom.current = from
  }, [from])

  const isSel = (id: string) => selected?.kind === 'project' && selected.id === id

  const showToast = useToast()
  const [drag, setDrag] = useState<Drag | null>(null)
  /** 마지막으로 누른 막대가 문턱을 넘어 끌렸는지. 누를 때마다 새로 정한다 */
  const dragged = useRef(false)

  /**
   * 막대 끌기(spec-v3 "타임라인 뷰 화면" 끌기). 포인터 이벤트로 직접 만든다(새 패키지 없음).
   * 문턱(DRAG_THRESHOLD_PX)을 넘게 움직이면 끌기다. 움직이는 동안 하루 단위로 붙인 기간을 미리보기로 그리고,
   * 놓으면 명령 하나로 적용한다. 도메인이 거부하면 미리보기만 지워 원래 자리(데이터 그대로)로 돌아가고 안내를 띄운다.
   * 미리보기를 지우는 것과 명령 적용은 같은 이벤트 안이라 한 번에 다시 그린다(놓은 자리에서 원래 자리로 깜박이지 않는다).
   * 누른 요소 밖으로 나가도 따라가게 window에서 듣는다. 끄는 중에 스크롤하면 스크롤한 만큼도 움직인 것으로 본다.
   */
  const press = (row: TimelineRow, edge: DragEdge, e: ReactPointerEvent) => {
    const scroller = scrollerRef.current
    dragged.current = false
    // 왼쪽 버튼만. ctrl+누르기는 맥의 오른쪽 클릭이다
    if (!row.movable || !scroller || e.button !== 0 || e.ctrlKey) return
    const x0 = e.clientX
    const scroll0 = scroller.scrollLeft
    const width = dayWidth()
    let period: Period | null = null
    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - x0 + (scroller.scrollLeft - scroll0)
      if (!dragged.current && Math.abs(dx) < DRAG_THRESHOLD_PX) return
      dragged.current = true
      const next = draggedPeriod(scale, row, edge, daysMoved(dx, width))
      if (period && next.start === period.start && next.due === period.due) return
      period = next
      setDrag({ id: row.id, edge, period })
    }
    const onEnd = (ev: Event) => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onEnd)
      window.removeEventListener('pointercancel', onEnd)
      window.removeEventListener('blur', onEnd)
      setDrag(null)
      // 떼지 않고 끝났으면(창을 떠남 등) 놓지 않은 것으로 본다
      const command = ev.type === 'pointerup' && period ? dropCommand(row, edge, period) : null
      const message = command ? dispatch(command) : null
      if (message) showToast({ body: message, type: 'error', uniqueID: 'timeline-drop' })
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onEnd)
    window.addEventListener('pointercancel', onEnd)
    window.addEventListener('blur', onEnd)
  }
  const wasDragged = () => dragged.current

  return (
    <Layout
      height="fill"
      header={
        <LayoutHeader hasDivider padding={4}>
          {/* 빈 안내일 때([오늘] 없음)도 머리글 높이가 같게 단추 높이를 둔다 */}
          <HStack gap={3} align="center" hAlign="between" minHeight="var(--size-element-sm)">
            <Heading level={3}>타임라인</Heading>
            {!isEmpty && <Button label="오늘" size="sm" variant="secondary" tooltip="오늘로 스크롤" onClick={scrollToToday} />}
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
            />
          </LayoutContent>
        ) : (
          <LayoutContent padding={0} isScrollable={false}>
            <ScrollableArea ref={scrollerRef} axis="both" label="타임라인" height="100%" className="tk-timeline" data-dragging={drag?.edge}>
              <VStack width={`calc(var(--tk-tl-name) + ${cellSpan(scale.days)})`}>
                {/* 날짜 머리줄: 달과 날짜. 쉬는 날 숫자는 빨갛게, 공휴일 이름은 툴팁 */}
                <HStack className="tk-tl-head">
                  <VStack className="tk-tl-corner" />
                  <VStack>
                    <HStack>
                      {axis.months.map((m) => (
                        <HStack key={m.index} className="tk-tl-month" align="center" style={{ width: cellSpan(m.span) }}>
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
                            // 공휴일 이름은 툴팁이다. 키보드로도 닿게 그 칸만 포커스를 받고 이름을 붙인다
                            tabIndex={d.holiday ? 0 : undefined}
                            aria-label={d.holiday ? `${dayLabel(d.date)} ${d.holiday}` : undefined}
                          >
                            <HStack as="span" className="tk-tl-date__num">
                              {d.day}
                            </HStack>
                          </VStack>
                        )
                        return d.holiday ? (
                          <Tooltip key={d.date} content={d.holiday}>
                            {cell}
                          </Tooltip>
                        ) : (
                          cell
                        )
                      })}
                    </HStack>
                  </VStack>
                </HStack>

                <VStack className="tk-tl-body">
                  {/* 주말·쉬는 날 칠하기와 달 경계. 막대 아래에 깔린다 */}
                  <VStack className="tk-tl-layer" aria-hidden>
                    {axis.dates
                      .filter((d) => d.isShaded)
                      .map((d) => (
                        <VStack key={d.date} className="tk-tl-shade" style={{ left: cellOffset(d.index) }} />
                      ))}
                    {axis.months.slice(1).map((m) => (
                      <VStack key={m.index} className="tk-tl-month-line" style={{ left: cellOffset(m.index) }} />
                    ))}
                  </VStack>

                  {view.groups.map((g, i) => {
                    const hue = hueVars(data, g.area?.id ?? null)
                    return (
                      <Fragment key={g.area?.id ?? 'unclassified'}>
                        <HStack className="tk-tl-row" data-kind="group" data-first={i === 0 || undefined}>
                          <HStack className="tk-tl-name" gap={2} align="center" style={hue}>
                            <HStack as="span" className="tk-tl-dot" aria-hidden />
                            <Text type="label" color="secondary" maxLines={1}>
                              {g.area?.name ?? UNCLASSIFIED_LABEL} · {g.rows.length}
                            </Text>
                          </HStack>
                        </HStack>
                        {g.rows.map((row) => (
                          <Lane
                            key={row.id}
                            row={row}
                            scale={scale}
                            hue={hue}
                            isSelected={isSel(row.id)}
                            drag={drag?.id === row.id ? drag : null}
                            onSelect={onSelect}
                            onPress={press}
                            wasDragged={wasDragged}
                          />
                        ))}
                      </Fragment>
                    )
                  })}

                  {/* 오늘 선: 막대 위, 이름 칸 아래. 머리줄의 오늘 동그라미에서 이어진다 */}
                  <VStack className="tk-tl-layer" data-over aria-hidden>
                    <VStack className="tk-tl-today" style={{ left: cellOffset(todayIndex + 0.5) }} />
                  </VStack>
                </VStack>
              </VStack>
            </ScrollableArea>
          </LayoutContent>
        )
      }
    />
  )
}
