import { differenceInCalendarDays, parseISO } from "date-fns";
import { type CalendarRange, type ISODate, type Period, addISODays, shiftedPeriod } from "../../../shared/domain";

// 타임라인의 시간축(spec-v3 "타임라인 뷰 화면"): 한 칸이 하루다. 날짜와 가로 위치를 바꾸는 계산은 모두 여기에 둔다.
// 화면은 칸 번호(보이는 기간 첫날이 0)로 자리를 정하고, 칸 번호를 CSS 길이로 바꾸는 것도 여기서 한다(cells).
// 하루 폭은 timeline.css의 --tk-tl-day(토큰)이다. 픽셀이 필요한 곳(처음 스크롤, 끌기)은 그려진 칸을 재서 쓴다.
// 끌기에서 픽셀을 날짜로 되돌리는 계산(하루 단위로 붙이기, 보이는 기간 안으로 자르기)도 여기에 있다(daysMoved·draggedPeriod).

export type TimelineScale = {
  /** 칸 수(보이는 기간의 날 수) */
  days: number;
  /** 날짜의 칸 번호. 기간 밖이면 음수이거나 days 이상이다 */
  indexOf: (date: ISODate) => number;
  /** 칸 번호의 날짜 */
  dateAt: (index: number) => ISODate;
};

export function timelineScale(range: CalendarRange): TimelineScale {
  const start = parseISO(range.from);
  const indexOf = (date: ISODate) => differenceInCalendarDays(parseISO(date), start);
  return { days: indexOf(range.to) + 1, indexOf, dateAt: (index) => addISODays(range.from, index) };
}

/** 업무 하나가 시간축에서 차지하는 칸: 시작 칸과 칸 수. 시작일이 없으면 마감 칸 하나다(막대 없이 표시만).
 *  끄는 동안의 미리보기는 시작일이 마감보다 늦을 수 있다(놓으면 도메인이 거부한다). 그때는 마감 칸부터 시작일 칸까지다 */
export function barCells(scale: TimelineScale, start: ISODate | null, due: ISODate): { index: number; span: number } {
  const a = scale.indexOf(start ?? due);
  const b = scale.indexOf(due);
  return { index: Math.min(a, b), span: Math.abs(b - a) + 1 };
}

/** 칸 n개의 길이(CSS). 칸 번호를 넣으면 시간축 안의 가로 위치이고(0.5처럼 칸 가운데도 된다), 칸 수를 넣으면 폭이다 */
export const cells = (n: number) => `calc(var(--tk-tl-day) * ${n})`;

/** 끌기 종류: 막대를 통째로(시작일 없는 업무의 마름모도), 왼쪽 끝(시작일), 오른쪽 끝(마감) */
export type DragEdge = "move" | "start" | "end";

/** 끌어 간 거리(px) → 날 수. 하루 단위로 붙는다(반 칸을 넘으면 다음 날) */
export const daysMoved = (dx: number, dayWidth: number) => (dayWidth > 0 ? Math.round(dx / dayWidth) : 0);

/**
 * 끌어서 바꾼 기간(spec-v3 "타임라인 뷰 화면" 끌기). 보이는 기간 밖으로는 넘기지 않는다(칸 번호를 0 … days - 1로 자른다).
 * move: 업무 옮기기 명령과 같은 규칙(도메인 shiftedPeriod: 시작일을 마감과 같은 날수만큼, 시작일이 없으면 마감만).
 *       막대의 한쪽 끝이 기간 끝에 닿으면 더 가지 않는다.
 * start·end: 그 끝만. 시작일을 마감 뒤로(마감을 시작일 앞으로) 넘겨도 자르지 않는다. 놓으면 도메인이 start-after-due로 거부한다.
 */
export function draggedPeriod(scale: TimelineScale, period: Period, edge: DragEdge, days: number): Period {
  const last = scale.days - 1;
  const clamp = (index: number) => Math.min(Math.max(index, 0), last);
  const due = scale.indexOf(period.due);
  if (edge === "end") return { start: period.start, due: scale.dateAt(clamp(due + days)) };
  if (edge === "start" && period.start !== null)
    return { start: scale.dateAt(clamp(scale.indexOf(period.start) + days)), due: period.due };
  const first = period.start === null ? due : scale.indexOf(period.start);
  const shift = Math.min(Math.max(days, -first), last - due);
  return shiftedPeriod(period, scale.dateAt(due + shift));
}
