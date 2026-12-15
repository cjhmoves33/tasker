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
  movable: boolean;
};

export type CalendarUpcoming = {
  id: string;
  taskId: string;
  title: string;
  date: ISODate;
  time: string | null;
  filterKey: CalendarFilterKey;
};

export type CalendarRange = { first: ISODate; last: ISODate };

type CalendarQuery = {
  hidden: CalendarFilterKey[];
  range?: CalendarRange;
};

export type CalendarView = {
  projects: CalendarProject[];
  tasks: CalendarTask[];
  upcoming: CalendarUpcoming[];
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
    if (date !== null && date < range.first) date = nextOccurrence(rule, base, addISODays(range.first, -1));
    for (; date !== null && date <= range.last; date = nextOccurrence(rule, base, date))
      found.push({ task, date, key });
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

export type TimelineRow = {
  id: string;
  name: string;
  start: ISODate | null;
  due: ISODate;
  progress: Progress;
  remaining: Remaining;
  movable: boolean;
};

type TimelineGroup = { area: { id: string; name: string } | null; rows: TimelineRow[] };

const TIMELINE_MARGIN_DAYS = 14;

export type TimelineView = {
  groups: TimelineGroup[];
  range: CalendarRange;
  days: CalendarDay[];
};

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
    first: addISODays(dates[0], -TIMELINE_MARGIN_DAYS),
    last: addISODays(dates[dates.length - 1], TIMELINE_MARGIN_DAYS),
  };
  const days = off.days.filter((d) => d.date >= range.first && d.date <= range.last);
  return { groups, range, days };
}

export type MenuBarTask = { id: string; title: string; time: string | null };
export type MenuBarGroup = { kind: TodayGroupKind; tasks: MenuBarTask[] };

const MENU_BAR_LIMIT = 10;

export type MenuBarView = {
  groups: MenuBarGroup[];
  more: number;
  total: number;
};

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

export function dataCounts(data: Data): DataCounts {
  const { projects, tasks } = indexOf(data);
  return { areas: data.areas.length, projects: projects.length, tasks: tasks.length };
}

const withoutEscapes = (markdown: string) => markdown.replace(/\\([!-/:-@[-`{-~])/g, "$1");

let searchCache: { data: Data; text: Map<string, string> } | null = null;

function searchTextOf(data: Data): Map<string, string> {
  if (searchCache?.data === data) return searchCache.text;
  const { projects, tasks } = indexOf(data);
  const tagNames = (t: Task) =>
    tagsOf(data, t)
      .map((tag) => `#${tag.name}`)
      .join("\n");
  const text = new Map([
    ...projects.map((p) => [p.id, `${p.name}\n${withoutEscapes(p.memo)}`.toLowerCase()] as const),
    ...tasks.map((t) => [t.id, `${t.title}\n${withoutEscapes(t.memo)}\n${tagNames(t)}`.toLowerCase()] as const),
  ]);
  searchCache = { data, text };
  return text;
}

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
      completedOn: ISODate | null;
    }
  | {
      kind: "task";
      task: Task;
      row: TaskRow;
      projectOptions: { id: string; name: string; due: ISODate }[];
      tagOptions: Tag[];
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

export function nextTaskOf(before: Data, after: Data, id: string): string | null {
  const checked = before.tasks.find((t) => t.id === id);
  if (!checked?.recurrence || isDone(checked)) return null;
  const existing = new Set(before.tasks.map((t) => t.id));
  return after.tasks.find((t) => !existing.has(t.id) && t.recurrence !== null)?.id ?? null;
}
