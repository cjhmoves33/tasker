import { type DomainErrorCode, recurBlockedBy } from "./apply";
import { type CalendarDay, daysOffOf } from "./daysOff";
import { addISODays } from "./dates";
import { nextOccurrence, nextScheduled } from "./recurrence";
import { remaining } from "./remaining";
import {
  type GroupKind,
  type ProjectRow,
  type Scope,
  type TaskRow,
  bySchedule,
  inTagScope,
  indexOf,
  isDone,
  isMovableProject,
  isMovableTask,
  isOpenProject,
  openProjectsOf,
  progressOf,
  projectOf,
  projectRow,
  scopeView,
  taskFlags,
  taskRow,
} from "./scopes";
import type { Data, HolidayList, ISODate, Progress, Project, Recurrence, Remaining, Tag, Task } from "./types";

// ─── 사이드바 ────────────────────────────────────────────────

// data.tags는 태그가 바뀔 때만 새 배열이 된다(apply). 그래서 정렬한 결과를 그 배열을 키로 기억해 두면,
// 상세 패널의 태그 선택지(tagOptions)가 태그가 바뀌지 않는 한 같은 배열이다
const sortedTags = new WeakMap<Tag[], Tag[]>();

/** 모든 태그, 이름 순. 사이드바 태그 구역과 상세 패널의 선택지가 같은 순서를 쓴다 */
function tagsByName(data: Data): Tag[] {
  let sorted = sortedTags.get(data.tags);
  if (!sorted) sortedTags.set(data.tags, (sorted = [...data.tags].sort((a, b) => a.name.localeCompare(b.name, "ko"))));
  return sorted;
}

export type ProjectNav = { id: string; name: string; remaining: Remaining; progress: Progress };

export type Sidebar = {
  counts: { today: number; next7: number; deadlines: number; inbox: number };
  areas: { id: string; name: string; projects: ProjectNav[] }[];
  unclassified: ProjectNav[];
  /** 태그 구역: 이름 순. 개수는 태그 범위의 진행 중인 할 일 수 */
  tags: { id: string; name: string; count: number }[];
};

/**
 * 오늘 범위에서 "오늘 할 일"로 세는 묶음: 밀린 할 일 → 오늘(완료 묶음은 빼고).
 * 사이드바의 오늘 개수와 메뉴 막대 아이콘의 묶음·개수가 같은 묶음을 쓴다
 */
const TODAY_GROUPS = ["slipped", "scheduled"] as const satisfies readonly GroupKind[];
type TodayGroupKind = (typeof TODAY_GROUPS)[number];
const isTodayGroup = (kind: GroupKind): kind is TodayGroupKind => (TODAY_GROUPS as readonly GroupKind[]).includes(kind);

/** 범위 보기에서 지정한 그룹들의 줄 수. 사이드바 숫자와 목록이 늘 같게 하려고 범위 보기를 그대로 쓴다. */
function countOf(data: Data, scope: Scope, today: ISODate, holidays: HolidayList, kinds: readonly GroupKind[]): number {
  return scopeView(data, scope, today, holidays)
    .groups.filter((g) => kinds.includes(g.kind))
    .reduce((n, g) => n + g.rows.length, 0);
}

/**
 * 태그마다 진행 중인 할 일 수. 태그 범위(scopeView의 'tag')와 같은 판정(inTagScope)으로, 휴지통 밖의 할 일을 한 번 훑어 센다.
 * 태그마다 범위 보기를 통째로 만들지 않으려는 것이다
 */
function openTaskCountByTag(data: Data): Map<string, number> {
  const counts = new Map<string, number>();
  for (const t of indexOf(data).tasks) {
    for (const id of new Set(t.tagIds)) if (inTagScope(t, id)) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return counts;
}

export function sidebar(data: Data, today: ISODate, holidays: HolidayList): Sidebar {
  // 리스트 범위의 업무 목록과 같은 규칙(진행 중, 마감 순)으로 만든다
  const navOf = (areaId: string | null): ProjectNav[] =>
    openProjectsOf(data, areaId).map((p) => {
      const row = projectRow(data, p, today, holidays);
      return { id: row.id, name: row.title, remaining: row.remaining, progress: row.progress };
    });
  const tagCounts = openTaskCountByTag(data);
  return {
    counts: {
      today: countOf(data, { kind: "today" }, today, holidays, TODAY_GROUPS),
      next7: countOf(data, { kind: "next7" }, today, holidays, ["slipped", "date"]),
      deadlines: countOf(data, { kind: "deadlines" }, today, holidays, ["overdue", "soon"]),
      inbox: countOf(data, { kind: "inbox" }, today, holidays, ["open"]),
    },
    areas: data.areas.map((a) => ({ id: a.id, name: a.name, projects: navOf(a.id) })),
    unclassified: navOf(null),
    tags: tagsByName(data).map((t) => ({ ...t, count: tagCounts.get(t.id) ?? 0 })),
  };
}

// ─── 캘린더 ──────────────────────────────────────────────────

/** 걸러 보기 단위: 리스트 id, 미분류 업무, 기본함 할 일 */
export type CalendarFilterKey = string;
export const FILTER_UNCLASSIFIED: CalendarFilterKey = "unclassified";
export const FILTER_INBOX: CalendarFilterKey = "inbox";

export type CalendarProject = {
  id: string;
  name: string;
  start: ISODate;
  due: ISODate;
  remaining: Remaining;
  filterKey: CalendarFilterKey;
  /** 끌어 옮길 수 있다(project.move와 같은 판정) */
  movable: boolean;
};

export type CalendarTask = {
  id: string;
  title: string;
  date: ISODate;
  time: string | null;
  done: boolean;
  slipped: boolean;
  afterDue: boolean;
  filterKey: CalendarFilterKey;
  /** 끌어 옮길 수 있다(task.move와 같은 판정). 완료한 할 일은 끌 수 없다 */
  movable: boolean;
};

/**
 * 앞으로의 반복 일정: 열린 반복 할 일의 반복 규칙으로 계산한 다음 날짜. 저장하지 않는다.
 * id는 업무·할 일 id와 겹치지 않게 `<할 일 id>@<날짜>`이고, 누르면 taskId(지금 열린 반복 할 일)를 연다
 */
export type CalendarUpcoming = {
  id: string;
  taskId: string;
  title: string;
  date: ISODate;
  time: string | null;
  filterKey: CalendarFilterKey;
};

/** 캘린더에 보이는 기간: 첫날과 마지막 날(둘 다 포함) */
export type CalendarRange = { from: ISODate; to: ISODate };

/** 캘린더 질의가 받는 것: 숨긴 걸러 보기 단위, 보이는 기간 */
export type CalendarQuery = {
  hidden: CalendarFilterKey[];
  /** 없으면 앞으로의 반복 일정을 계산하지 않는다 */
  range?: CalendarRange;
};

export type CalendarView = {
  projects: CalendarProject[];
  tasks: CalendarTask[];
  /** 보이는 기간 안의 앞으로의 반복 일정. 할 일과 같은 순서(날짜 순, 같은 날 안에서 시각 없는 것 우선순위 순 → 시각 순)다 */
  upcoming: CalendarUpcoming[];
  /** 공휴일이거나 쉬는 날인 날, 날짜 순. 쉬는 날은 날짜 숫자를 빨갛게, 공휴일이면 이름을 작게 붙인다 */
  days: CalendarDay[];
};

/** 업무는 소속 리스트(없으면 미분류), 업무 없는 할 일은 기본함 */
const filterKeyOf = (p: Project | undefined): CalendarFilterKey =>
  p ? (p.areaId ?? FILTER_UNCLASSIFIED) : FILTER_INBOX;

/** 앞으로의 반복 일정을 만드는 할 일: 열린 반복 할 일. 반복 할 일에는 예정일이 늘 있다 */
type RepeatingTask = Task & { recurrence: Recurrence; scheduled: ISODate };
const isRepeating = (t: Task): t is RepeatingTask => !isDone(t) && t.recurrence !== null && t.scheduled !== null;

export function calendar(data: Data, query: CalendarQuery, today: ISODate, holidays: HolidayList): CalendarView {
  const shown = (key: CalendarFilterKey) => !query.hidden.includes(key);
  const live = indexOf(data);
  const off = daysOffOf(data, holidays);

  const projects = live.projects
    .filter((p) => isOpenProject(p) && shown(filterKeyOf(p)))
    .map((p) => ({
      id: p.id,
      name: p.name,
      start: p.start ?? p.due,
      due: p.due,
      remaining: remaining(p.due, today, off),
      filterKey: filterKeyOf(p),
      movable: isMovableProject(p),
    }));

  const keyOf = (t: Task) => filterKeyOf(projectOf(data, t.projectId));
  // 같은 날 안의 순서는 체크리스트 뷰와 같다(시각 없는 것 우선순위 순 → 시각 순). 화면은 이 순서를 캘린더 칸 안 순서로 넘긴다
  const tasks = [...live.tasks].sort(bySchedule).flatMap((t): CalendarTask[] => {
    if (t.scheduled === null) return [];
    const key = keyOf(t);
    if (!shown(key)) return [];
    return [
      {
        id: t.id,
        title: t.title,
        date: t.scheduled,
        time: t.time,
        ...taskFlags(data, t, today),
        filterKey: key,
        movable: isMovableTask(t),
      },
    ];
  });

  // 앞으로의 반복 일정: 휴지통 밖의 열린 반복 할 일에서만 만든다(휴지통의 할 일도 반복 규칙을 갖고 있다)
  const { range } = query;
  const upcoming = range
    ? upcomingIn(
        live.tasks.filter(isRepeating).flatMap((task) => {
          const key = keyOf(task);
          return shown(key) ? [{ task, key }] : [];
        }),
        range,
        today,
      )
    : [];

  return { projects, tasks, upcoming, days: off.days };
}

/**
 * 보이는 기간 안의 앞으로의 반복 일정. 첫 날짜는 오늘 완료했을 때 생길 다음 예정일(nextScheduled)이고,
 * 그다음은 열린 할 일의 예정일을 기준으로 차례로 구한다(완료를 거듭할 때 생길 날짜와 같다). 끝나는 날을 넘지 않는다.
 */
function upcomingIn(
  repeating: { task: RepeatingTask; key: CalendarFilterKey }[],
  range: CalendarRange,
  today: ISODate,
): CalendarUpcoming[] {
  const found: { task: Task; date: ISODate; key: CalendarFilterKey }[] = [];
  for (const { task, key } of repeating) {
    const { recurrence: rule, scheduled: base } = task;
    let date = nextScheduled(rule, base, today);
    // 보이는 기간 앞은 건너뛴다
    if (date !== null && date < range.from) date = nextOccurrence(rule, base, addISODays(range.from, -1));
    for (; date !== null && date <= range.to; date = nextOccurrence(rule, base, date)) found.push({ task, date, key });
  }
  // 같은 날 안의 순서는 할 일과 같은 규칙이다
  const asScheduled = (f: (typeof found)[number]) => ({ ...f.task, scheduled: f.date });
  return found
    .sort((a, b) => bySchedule(asScheduled(a), asScheduled(b)))
    .map(({ task, date, key }) => ({
      id: `${task.id}@${date}`,
      taskId: task.id,
      title: task.title,
      date,
      time: task.time,
      filterKey: key,
    }));
}

// ─── 타임라인 ────────────────────────────────────────────────

/** 타임라인의 줄 하나: 진행 중인 업무 */
export type TimelineRow = {
  id: string;
  name: string;
  /** 막대의 왼쪽 끝. 없으면 막대 없이 마감 칸에만 표시한다 */
  start: ISODate | null;
  /** 막대의 오른쪽 끝 */
  due: ISODate;
  progress: Progress;
  /** 다른 질의와 같은 남은 기간(D-n) */
  remaining: Remaining;
  /** 마감 초과: 마감이 지났는데 완료하지 않았다(remaining.state가 'overdue'인 것과 같다) */
  overdue: boolean;
  /** 끌어 옮길 수 있다(project.move와 같은 판정) */
  movable: boolean;
};

/** 리스트 하나의 묶음. area가 null이면 미분류다 */
export type TimelineGroup = { area: { id: string; name: string } | null; rows: TimelineRow[] };

/** 타임라인의 보이는 기간 앞뒤에 두는 여유(날 수) */
const TIMELINE_MARGIN_DAYS = 14;

export type TimelineView = {
  /** 리스트(사이드바 순서)마다 하나, 미분류는 맨 아래. 진행 중인 업무가 없는 묶음은 없다 */
  groups: TimelineGroup[];
  /** 보이는 기간: 표시할 업무의 날짜(시작일·마감)와 오늘을 모두 담고 앞뒤로 2주 여유를 둔다 */
  range: CalendarRange;
  /**
   * 보이는 기간 안의 공휴일이거나 쉬는 날인 날, 날짜 순. 캘린더 질의의 days와 같은 모양이다.
   * 쉬는 날은 날짜 숫자를 빨갛게, 칸을 흐리게 칠한다. 주말 칠하기는 화면이 날짜로 정한다
   */
  days: CalendarDay[];
};

/** 타임라인 뷰에 그릴 것(docs/spec-v3.md "도메인: 새 질의") */
export function timeline(data: Data, today: ISODate, holidays: HolidayList): TimelineView {
  const off = daysOffOf(data, holidays);
  // 리스트 범위·사이드바와 같은 업무 목록(휴지통 밖, 진행 중, 마감 순)이다
  const rowsOf = (areaId: string | null): TimelineRow[] =>
    openProjectsOf(data, areaId).map((p) => {
      const left = remaining(p.due, today, off);
      return {
        id: p.id,
        name: p.name,
        start: p.start,
        due: p.due,
        progress: progressOf(data, p.id),
        remaining: left,
        overdue: left.state === "overdue",
        movable: isMovableProject(p),
      };
    });
  const groups: TimelineGroup[] = [
    ...data.areas.map((a) => ({ area: { id: a.id, name: a.name }, rows: rowsOf(a.id) })),
    { area: null, rows: rowsOf(null) },
  ].filter((g) => g.rows.length > 0);

  // 'yyyy-MM-dd'는 글자 순서가 날짜 순서다
  const dates = [today, ...groups.flatMap((g) => g.rows.flatMap((r) => (r.start ? [r.start, r.due] : [r.due])))].sort();
  const range = {
    from: addISODays(dates[0], -TIMELINE_MARGIN_DAYS),
    to: addISODays(dates[dates.length - 1], TIMELINE_MARGIN_DAYS),
  };
  const days = off.days.filter((d) => d.date >= range.from && d.date <= range.to);
  return { groups, range, days };
}

// ─── 메뉴 막대 아이콘 ────────────────────────────────────────

/** 메뉴의 할 일 체크 항목 하나 */
export type MenuBarTask = { id: string; title: string; time: string | null };
/** 묶음 하나: 오늘 범위의 밀린 할 일 또는 오늘 할 일 */
export type MenuBarGroup = { kind: TodayGroupKind; tasks: MenuBarTask[] };

/** 메뉴에 보이는 할 일의 최대 개수. 넘으면 "n개 더 보기"를 둔다 */
export const MENU_BAR_LIMIT = 10;

export type MenuBarView = {
  /** 오늘 범위와 같은 묶음과 순서로 앞에서부터 MENU_BAR_LIMIT개까지. 할 일이 없는 묶음은 없다 */
  groups: MenuBarGroup[];
  /** 잘려서 메뉴에 없는 할 일 수 */
  more: number;
  /** 아이콘 옆에 적을 전체 수. 사이드바의 오늘 개수와 같다 */
  total: number;
};

/** 메뉴 막대 아이콘에 보일 것(docs/spec-v3.md "도메인: 새 질의") */
export function menuBar(data: Data, today: ISODate, holidays: HolidayList): MenuBarView {
  // 오늘 범위 보기를 그대로 써서 묶음과 순서가 체크리스트 뷰·사이드바 숫자와 늘 같게 한다(사이드바의 오늘 개수와 같은 묶음)
  const all = scopeView(data, { kind: "today" }, today, holidays).groups.flatMap((g) => {
    const { kind } = g;
    return isTodayGroup(kind) ? [{ kind, rows: g.rows }] : [];
  });
  const total = all.reduce((n, g) => n + g.rows.length, 0);
  let left = MENU_BAR_LIMIT;
  const groups = all.flatMap(({ kind, rows }): MenuBarGroup[] => {
    const shown = rows.slice(0, left);
    left -= shown.length;
    const tasks = shown.map((r) => ({ id: r.id, title: r.title, time: r.kind === "task" ? r.time : null }));
    return tasks.length ? [{ kind, tasks }] : [];
  });
  return { groups, more: total - (MENU_BAR_LIMIT - left), total };
}

// ─── 가져오기 ────────────────────────────────────────────────

/** 데이터에 든 리스트·업무·할 일 수 */
export type DataCounts = { areas: number; projects: number; tasks: number };

/**
 * 가져오기 확인 창에 보일 개수(docs/spec-v3.md "내보내기와 가져오기"). 완료한 업무·할 일은 세고, 휴지통에 든 것은 세지 않는다.
 * 휴지통은 지운 것이라 가져온 뒤 화면의 리스트·업무·할 일과 같은 기준으로 센다.
 */
export function dataCounts(data: Data): DataCounts {
  const { projects, tasks } = indexOf(data);
  return { areas: data.areas.length, projects: projects.length, tasks: tasks.length };
}

// ─── 검색 ────────────────────────────────────────────────────

/**
 * 검색용: id → 소문자로 바꾼 제목과 메모(할 일은 붙은 태그 이름까지). 휴지통 밖의 것만 넣는다.
 * 검색할 때만 만들고 마지막으로 검색한 데이터 하나의 것만 기억한다. 질의 색인(indexOf)처럼 데이터마다 기억하면
 * 실행 취소 이력의 사본마다 따로 쌓이기 때문이다
 */
let searchCache: { data: Data; text: Map<string, string> } | null = null;

function searchTextOf(data: Data): Map<string, string> {
  if (searchCache?.data === data) return searchCache.text;
  const { projects, tasks, tagsById } = indexOf(data);
  // 화면처럼 #회의로 넣어 두어, #을 붙여 찾아도 걸린다
  const tagNames = (t: Task) => t.tagIds.map((id) => `#${tagsById.get(id)?.name ?? ""}`).join("\n");
  const text = new Map([
    ...projects.map((p) => [p.id, `${p.name}\n${p.memo}`.toLowerCase()] as const),
    ...tasks.map((t) => [t.id, `${t.title}\n${t.memo}\n${tagNames(t)}`.toLowerCase()] as const),
  ]);
  searchCache = { data, text };
  return text;
}

/** 제목과 메모, 할 일에 붙은 태그 이름에서 찾는다. 대소문자를 가리지 않고, 완료된 것은 뒤에 둔다. 휴지통에 있는 것은 찾지 않는다. */
export function search(data: Data, query: string, today: ISODate, holidays: HolidayList): (ProjectRow | TaskRow)[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const { projects, tasks } = indexOf(data);
  const searchText = searchTextOf(data);
  const hit = (id: string) => searchText.get(id)?.includes(q) ?? false;
  const rows: (ProjectRow | TaskRow)[] = [
    ...projects.filter((p) => hit(p.id)).map((p) => projectRow(data, p, today, holidays)),
    ...tasks.filter((t) => hit(t.id)).map((t) => taskRow(data, t, today, holidays)),
  ];
  return rows.sort((a, b) => Number(a.done) - Number(b.done));
}

// ─── 상세 ────────────────────────────────────────────────────

export type DetailRef = { kind: "project" | "task"; id: string };
export type Detail =
  | { kind: "project"; project: Project; row: ProjectRow }
  | {
      kind: "task";
      task: Task;
      row: TaskRow;
      /** 이 할 일을 옮길 수 있는 업무: 휴지통 밖의 진행 중 업무와 지금 소속된 업무 */
      projectOptions: { id: string; name: string; due: ISODate }[];
      /** 붙일 수 있는 태그: 모든 태그, 이름 순. 태그가 바뀌지 않으면 같은 배열이다 */
      tagOptions: Tag[];
      /** 반복 규칙을 정할 수 없는 이유(task.recur가 거부할 코드). 정할 수 있으면 null */
      recurBlockedBy: DomainErrorCode | null;
    };

export function detail(data: Data, ref: DetailRef, today: ISODate, holidays: HolidayList): Detail | null {
  if (ref.kind === "project") {
    const project = projectOf(data, ref.id);
    return project ? { kind: "project", project, row: projectRow(data, project, today, holidays) } : null;
  }
  // 휴지통에 있는 항목은 상세가 없다(패널이 닫힌다)
  const { tasks, projects } = indexOf(data);
  const task = tasks.find((t) => t.id === ref.id);
  if (!task) return null;
  const projectOptions = projects
    .filter((p) => isOpenProject(p) || p.id === task.projectId)
    .map((p) => ({ id: p.id, name: p.name, due: p.due }));
  return {
    kind: "task",
    task,
    row: taskRow(data, task, today, holidays),
    projectOptions,
    tagOptions: tagsByName(data),
    recurBlockedBy: recurBlockedBy(data, task),
  };
}

// ─── 반복 할 일의 다음 할 일 ──────────────────────────────────

/**
 * 반복 할 일을 체크해(task.toggle) 새로 생긴 다음 할 일의 id. after는 before에 그 체크 하나를 적용한 결과다.
 * 다음 할 일이 생기지 않았으면 null이다: 반복이 없음, 끝나는 날을 넘음, 체크를 풂.
 * 데이터에는 완료한 할 일과 다음 할 일을 잇는 칸이 없으므로 체크 전후를 견준다. 상세 패널이 다음 할 일로 옮겨 갈 때 쓴다.
 */
export function nextTaskOf(before: Data, after: Data, id: string): string | null {
  const checked = before.tasks.find((t) => t.id === id);
  if (!checked?.recurrence || isDone(checked)) return null;
  const existing = new Set(before.tasks.map((t) => t.id));
  return after.tasks.find((t) => !existing.has(t.id) && t.recurrence !== null)?.id ?? null;
}
