import { type DomainErrorCode, recurBlockedBy } from "./apply";
import { type CalendarDay, daysOffOf } from "./daysOff";
import { addISODays, dateOf } from "./dates";
import { nextOccurrence, nextScheduled } from "./recurrence";
import { remaining } from "./remaining";
import {
  type DetailRef,
  type GroupKind,
  type ProjectRow,
  type Row,
  type Scope,
  type TaskRow,
  bySchedule,
  byTime,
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
  tagsOf,
  taskFlags,
  taskRow,
} from "./scopes";
import type { Data, HolidayList, ISODate, Progress, Project, Recurrence, Remaining, Tag, Task } from "./types";

const sortedTags = new WeakMap<Tag[], Tag[]>();

function tagsByName(data: Data): Tag[] {
  let sorted = sortedTags.get(data.tags);
  if (!sorted) sortedTags.set(data.tags, (sorted = [...data.tags].sort((a, b) => a.name.localeCompare(b.name, "ko"))));
  return sorted;
}

export type ProjectNav = { id: string; name: string; remaining: Remaining };

export type Sidebar = {
  counts: { today: number; next7: number; deadlines: number; inbox: number };
  areas: { id: string; name: string; projects: ProjectNav[] }[];
  unclassified: ProjectNav[];
  /** 태그 구역: 이름 순. 개수는 태그 범위의 진행 중인 할 일 수 */
  tags: { id: string; name: string; count: number }[];
};

export const TODAY_GROUPS = ["slipped", "scheduled"] as const satisfies readonly GroupKind[];
type TodayGroupKind = (typeof TODAY_GROUPS)[number];
const isTodayGroup = (kind: GroupKind): kind is TodayGroupKind => TODAY_GROUPS.some((k) => k === kind);

function countOf(data: Data, scope: Scope, today: ISODate, holidays: HolidayList, kinds: readonly GroupKind[]): number {
  return scopeView(data, scope, today, holidays)
    .groups.filter((g) => kinds.includes(g.kind))
    .reduce((n, g) => n + g.rows.length, 0);
}

function openTaskCountByTag(data: Data): Map<string, number> {
  const counts = new Map<string, number>();
  for (const t of indexOf(data).tasks) {
    for (const id of new Set(t.tagIds)) if (inTagScope(t, id)) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return counts;
}

export function sidebar(data: Data, today: ISODate, holidays: HolidayList): Sidebar {
  const off = daysOffOf(data, holidays);
  const navOf = (areaId: string | null): ProjectNav[] =>
    openProjectsOf(data, areaId).map((p) => ({ id: p.id, name: p.name, remaining: remaining(p.due, today, off) }));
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

type CalendarQuery = {
  hidden: CalendarFilterKey[];
  /** 없으면 앞으로의 반복 일정을 계산하지 않는다 */
  range?: CalendarRange;
};

export type CalendarView = {
  projects: CalendarProject[];
  tasks: CalendarTask[];
  /** 보이는 기간 안의 앞으로의 반복 일정. 할 일과 같은 순서(날짜 순, 같은 날 안에서 시각 없는 것 우선순위 순 → 시각 순)다 */
  upcoming: CalendarUpcoming[];
  /** 공휴일이거나 쉬는 날인 날, 날짜 순 */
  days: CalendarDay[];
};

const filterKeyOf = (p: Project | undefined): CalendarFilterKey =>
  p ? (p.areaId ?? FILTER_UNCLASSIFIED) : FILTER_INBOX;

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

function upcomingIn(
  repeating: { task: RepeatingTask; key: CalendarFilterKey }[],
  range: CalendarRange,
  today: ISODate,
): CalendarUpcoming[] {
  const found: { task: Task; date: ISODate; key: CalendarFilterKey }[] = [];
  for (const { task, key } of repeating) {
    const { recurrence: rule, scheduled: base } = task;
    let date = nextScheduled(rule, base, today);
    if (date !== null && date < range.from) date = nextOccurrence(rule, base, addISODays(range.from, -1));
    for (; date !== null && date <= range.to; date = nextOccurrence(rule, base, date)) found.push({ task, date, key });
  }
  return found
    .sort((a, b) => a.date.localeCompare(b.date) || byTime(a.task, b.task))
    .map(({ task, date, key }) => ({
      id: `${task.id}@${date}`,
      taskId: task.id,
      title: task.title,
      date,
      time: task.time,
      filterKey: key,
    }));
}

/** 타임라인의 줄 하나: 진행 중인 업무 */
export type TimelineRow = {
  id: string;
  name: string;
  start: ISODate | null;
  due: ISODate;
  progress: Progress;
  remaining: Remaining;
  /** 끌어 옮길 수 있다(project.move와 같은 판정) */
  movable: boolean;
};

/** 리스트 하나의 묶음. area가 null이면 미분류다 */
type TimelineGroup = { area: { id: string; name: string } | null; rows: TimelineRow[] };

const TIMELINE_MARGIN_DAYS = 14;

export type TimelineView = {
  /** 리스트(사이드바 순서)마다 하나, 미분류는 맨 아래. 진행 중인 업무가 없는 묶음은 없다 */
  groups: TimelineGroup[];
  /** 보이는 기간: 표시할 업무의 날짜(시작일·마감)와 오늘을 모두 담고 앞뒤로 2주 여유를 둔다 */
  range: CalendarRange;
  /** 보이는 기간 안의 공휴일이거나 쉬는 날인 날, 날짜 순. 캘린더 질의의 days와 같은 모양이다. */
  days: CalendarDay[];
};

/** 타임라인 뷰에 그릴 것 */
export function timeline(data: Data, today: ISODate, holidays: HolidayList): TimelineView {
  const off = daysOffOf(data, holidays);
  const rowsOf = (areaId: string | null): TimelineRow[] =>
    openProjectsOf(data, areaId).map((p) => {
      return {
        id: p.id,
        name: p.name,
        start: p.start,
        due: p.due,
        progress: progressOf(data, p.id),
        remaining: remaining(p.due, today, off),
        movable: isMovableProject(p),
      };
    });
  const groups: TimelineGroup[] = [
    ...data.areas.map((a) => ({ area: { id: a.id, name: a.name }, rows: rowsOf(a.id) })),
    { area: null, rows: rowsOf(null) },
  ].filter((g) => g.rows.length > 0);

  const dates = [today, ...groups.flatMap((g) => g.rows.flatMap((r) => (r.start ? [r.start, r.due] : [r.due])))].sort();
  const range = {
    from: addISODays(dates[0], -TIMELINE_MARGIN_DAYS),
    to: addISODays(dates[dates.length - 1], TIMELINE_MARGIN_DAYS),
  };
  const days = off.days.filter((d) => d.date >= range.from && d.date <= range.to);
  return { groups, range, days };
}

export type MenuBarTask = { id: string; title: string; time: string | null };
export type MenuBarGroup = { kind: TodayGroupKind; tasks: MenuBarTask[] };

/** 메뉴에 보이는 할 일의 최대 개수. 넘으면 "n개 더 보기"를 둔다 */
const MENU_BAR_LIMIT = 10;

export type MenuBarView = {
  /** 오늘 범위와 같은 묶음과 순서로 앞에서부터 MENU_BAR_LIMIT개까지. 할 일이 없는 묶음은 없다 */
  groups: MenuBarGroup[];
  /** 잘려서 메뉴에 없는 할 일 수 */
  more: number;
  /** 아이콘 옆에 적을 전체 수. 사이드바의 오늘 개수와 같다 */
  total: number;
};

/** 메뉴 막대 아이콘에 보일 것 */
export function menuBar(data: Data, today: ISODate, holidays: HolidayList): MenuBarView {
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

export type DataCounts = { areas: number; projects: number; tasks: number };

/** 가져오기 확인 창에 보일 개수. 완료한 업무·할 일은 세고, 휴지통에 든 것은 세지 않는다. */
export function dataCounts(data: Data): DataCounts {
  const { projects, tasks } = indexOf(data);
  return { areas: data.areas.length, projects: projects.length, tasks: tasks.length };
}

let searchCache: { data: Data; text: Map<string, string> } | null = null;

function searchTextOf(data: Data): Map<string, string> {
  if (searchCache?.data === data) return searchCache.text;
  const { projects, tasks } = indexOf(data);
  const tagNames = (t: Task) =>
    tagsOf(data, t)
      .map((tag) => `#${tag.name}`)
      .join("\n");
  const text = new Map([
    ...projects.map((p) => [p.id, `${p.name}\n${p.memo}`.toLowerCase()] as const),
    ...tasks.map((t) => [t.id, `${t.title}\n${t.memo}\n${tagNames(t)}`.toLowerCase()] as const),
  ]);
  searchCache = { data, text };
  return text;
}

/** 제목과 메모, 할 일에 붙은 태그 이름에서 찾는다. 대소문자를 가리지 않고, 완료된 것은 뒤에 둔다. 휴지통에 있는 것은 찾지 않는다. */
export function search(data: Data, query: string, today: ISODate, holidays: HolidayList): Row[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const { projects, tasks } = indexOf(data);
  const searchText = searchTextOf(data);
  const hit = (id: string) => searchText.get(id)?.includes(q) ?? false;
  const rows: Row[] = [
    ...projects.filter((p) => hit(p.id)).map((p) => projectRow(data, p, today, holidays)),
    ...tasks.filter((t) => hit(t.id)).map((t) => taskRow(data, t, today, holidays)),
  ];
  return rows.sort((a, b) => Number(a.done) - Number(b.done));
}

export type Detail =
  | {
      kind: "project";
      project: Project;
      row: ProjectRow;
      /** 업무를 완료한 날. 진행 중이면 null */
      completedOn: ISODate | null;
    }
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
    if (!project) return null;
    return {
      kind: "project",
      project,
      row: projectRow(data, project, today, holidays),
      completedOn: project.completedAt === null ? null : dateOf(project.completedAt),
    };
  }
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

/**
 * 반복 할 일을 체크해(task.toggle) 새로 생긴 다음 할 일의 id. after는 before에 그 체크 하나를 적용한 결과다.
 * 다음 할 일이 생기지 않았으면 null이다: 반복이 없음, 끝나는 날을 넘음, 체크를 풂.
 * 데이터에는 완료한 할 일과 다음 할 일을 잇는 칸이 없으므로 체크 전후를 견준다.
 */
export function nextTaskOf(before: Data, after: Data, id: string): string | null {
  const checked = before.tasks.find((t) => t.id === id);
  if (!checked?.recurrence || isDone(checked)) return null;
  const existing = new Set(before.tasks.map((t) => t.id));
  return after.tasks.find((t) => !existing.has(t.id) && t.recurrence !== null)?.id ?? null;
}
