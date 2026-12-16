import { type DomainErrorCode, recurBlockedBy } from "./apply";
import { type CalendarDay, daysOffOf } from "./daysOff";
import { addISODays, dateOf, daysBetween } from "./dates";
import { type Outside, coveredBy, firstDay, lastDay, movedPeriod, oneDay } from "./period";
import { nextOccurrence, nextStart } from "./recurrence";
import { remainingOf } from "./remaining";
import {
  type AreaRow,
  type DetailRef,
  type GroupKind,
  type ProjectRow,
  type Row,
  type Scope,
  type TaskRow,
  areaRow,
  byFirstDay,
  byTime,
  inTagScope,
  indexOf,
  isDone,
  isOngoing,
  isOpenArea,
  isOpenProject,
  isSlipped,
  liveArea,
  openProjectsOf,
  progressOf,
  projectOf,
  projectRow,
  projectsIn,
  scopeView,
  sumProgress,
  tagsOf,
  taskFlags,
  taskRow,
} from "./scopes";
import type {
  Area,
  Data,
  HolidayList,
  ISODate,
  Period,
  Priority,
  Progress,
  Project,
  Recurrence,
  Remaining,
  Tag,
  Task,
} from "./types";

const sortedTags = new WeakMap<Tag[], Tag[]>();

function tagsByName(data: Data): Tag[] {
  let sorted = sortedTags.get(data.tags);
  if (!sorted) sortedTags.set(data.tags, (sorted = [...data.tags].sort((a, b) => a.name.localeCompare(b.name, "ko"))));
  return sorted;
}

export type ProjectNav = { id: string; name: string; remaining: Remaining | null };

export type Sidebar = {
  counts: { today: number; next7: number; deadlines: number; inbox: number };
  areas: { id: string; name: string; remaining: Remaining | null; projects: ProjectNav[] }[];
  unclassified: ProjectNav[];
  tags: { id: string; name: string; count: number }[];
};

export const TODAY_GROUPS = ["slipped", "ongoing"] as const satisfies readonly GroupKind[];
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
    openProjectsOf(data, areaId).map((p) => ({ id: p.id, name: p.name, remaining: remainingOf(p.due, today, off) }));
  const tagCounts = openTaskCountByTag(data);
  return {
    counts: {
      today: countOf(data, { kind: "today" }, today, holidays, TODAY_GROUPS),
      next7: countOf(data, { kind: "next7" }, today, holidays, ["slipped", "date"]),
      deadlines: countOf(data, { kind: "deadlines" }, today, holidays, ["overdue", "soon"]),
      inbox: countOf(data, { kind: "inbox" }, today, holidays, ["open"]),
    },
    areas: indexOf(data)
      .areas.filter(isOpenArea)
      .map((a) => ({ id: a.id, name: a.name, remaining: remainingOf(a.due, today, off), projects: navOf(a.id) })),
    unclassified: navOf(null),
    tags: tagsByName(data).map((t) => ({ ...t, count: tagCounts.get(t.id) ?? 0 })),
  };
}

export type CalendarFilterKey = string;
export const FILTER_UNCLASSIFIED: CalendarFilterKey = "unclassified";
export const FILTER_INBOX: CalendarFilterKey = "inbox";

export const calendarAreas = (data: Data): { id: string; name: string }[] =>
  indexOf(data).areas.map(({ id, name }) => ({ id, name }));

export type CalendarProject = {
  id: string;
  name: string;
  start: ISODate;
  due: ISODate;
  remaining: Remaining | null;
  filterKey: CalendarFilterKey;
  movable: boolean;
};

export type CalendarTask = {
  id: string;
  title: string;
  first: ISODate;
  last: ISODate;
  time: string | null;
  done: boolean;
  slipped: boolean;
  outside: Outside;
  filterKey: CalendarFilterKey;
  movable: boolean;
};

export type CalendarUpcoming = {
  id: string;
  taskId: string;
  title: string;
  first: ISODate;
  last: ISODate;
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

type RepeatingTask = Task & { recurrence: Recurrence; start: ISODate };
const isRepeating = (t: Task): t is RepeatingTask => !isDone(t) && t.recurrence !== null && t.start !== null;

export function calendar(data: Data, query: CalendarQuery, today: ISODate, holidays: HolidayList): CalendarView {
  const shown = (key: CalendarFilterKey) => !query.hidden.includes(key);
  const live = indexOf(data);
  const off = daysOffOf(data, holidays);

  const projects = live.projects
    .filter((p) => isOpenProject(p) && shown(filterKeyOf(p)))
    .flatMap((p): CalendarProject[] => {
      const start = firstDay(p);
      const due = lastDay(p);
      if (start === null || due === null) return [];
      const remaining = remainingOf(p.due, today, off);
      return [{ id: p.id, name: p.name, start, due, remaining, filterKey: filterKeyOf(p), movable: true }];
    });

  const keyOf = (t: Task) => filterKeyOf(projectOf(data, t.projectId));
  const tasks = [...live.tasks].sort(byFirstDay).flatMap((t): CalendarTask[] => {
    const first = firstDay(t);
    const last = lastDay(t);
    if (first === null || last === null) return [];
    const key = keyOf(t);
    if (!shown(key)) return [];
    return [
      {
        id: t.id,
        title: t.title,
        first,
        last,
        time: t.time,
        ...taskFlags(data, t, today),
        filterKey: key,
        movable: !isDone(t),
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
  const found: { task: RepeatingTask; date: ISODate; key: CalendarFilterKey }[] = [];
  for (const { task, key } of repeating) {
    const { recurrence: rule, start: base } = task;
    let date = nextStart(rule, base, today);
    const earliest = addISODays(range.first, -daysBetween(base, lastDay(task) ?? base));
    if (date !== null && date < earliest) date = nextOccurrence(rule, base, addISODays(earliest, -1));
    for (; date !== null && date <= range.last; date = nextOccurrence(rule, base, date))
      found.push({ task, date, key });
  }
  return found
    .sort((a, b) => a.date.localeCompare(b.date) || byTime(a.task, b.task))
    .map(({ task, date, key }) => ({
      id: `${task.id}@${date}`,
      taskId: task.id,
      title: task.title,
      first: date,
      last: lastDay(movedPeriod(task, daysBetween(task.start, date))) ?? date,
      time: task.time,
      filterKey: key,
    }));
}

type PlanState = "done" | "slipped" | "ongoing" | "later" | "undated";

type PlanItem = {
  id: string;
  name: string;
  period: Period;
  parent: Period | null;
  remaining: Remaining | null;
  movable: boolean;
};
export type PlanTask = PlanItem & {
  kind: "task";
  state: PlanState;
  time: string | null;
  priority: Priority;
  recurring: boolean;
};
export type PlanProject = PlanItem & { kind: "project"; progress: Progress; covered: Period; tasks: PlanTask[] };
export type PlanArea = PlanItem & { kind: "area" };
export type PlanGroup = {
  key: string;
  area: PlanArea | null;
  progress: Progress;
  covered: Period;
  projects: PlanProject[];
  tasks: PlanTask[];
};

const TIMELINE_MARGIN_DAYS = 14;

export type TimelineView = {
  groups: PlanGroup[];
  range: CalendarRange;
  days: CalendarDay[];
};

function planState(t: Task, today: ISODate): PlanState {
  if (isDone(t)) return "done";
  if (isSlipped(t, today)) return "slipped";
  if (isOngoing(t, today)) return "ongoing";
  return firstDay(t) === null ? "undated" : "later";
}

export function timeline(
  data: Data,
  today: ISODate,
  holidays: HolidayList,
  { showsDone = false }: { showsDone?: boolean } = {},
): TimelineView {
  const off = daysOffOf(data, holidays);
  const live = indexOf(data);
  const periodOf = ({ start, due }: Period): Period => ({ start, due });

  const tasksOf = (projectId: string | null, parent: Period | null): PlanTask[] =>
    live.tasks
      .filter((t) => t.projectId === projectId && (showsDone || !isDone(t)))
      .sort(byFirstDay)
      .map((t) => ({
        kind: "task",
        id: t.id,
        name: t.title,
        period: periodOf(t),
        parent,
        remaining: isDone(t) ? null : remainingOf(t.due, today, off),
        movable: !isDone(t),
        state: planState(t, today),
        time: t.time,
        priority: t.priority,
        recurring: t.recurrence !== null,
      }));

  const projectsOf = (area: Area | null): PlanProject[] =>
    openProjectsOf(data, area?.id ?? null).map((p) => {
      const period = periodOf(p);
      const tasks = tasksOf(p.id, period);
      return {
        kind: "project",
        id: p.id,
        name: p.name,
        period,
        parent: area && periodOf(area),
        remaining: remainingOf(p.due, today, off),
        movable: true,
        progress: progressOf(data, p.id),
        covered: coveredBy(tasks.map((t) => t.period)),
        tasks,
      };
    });

  const areaGroup = (area: Area | null): PlanGroup => {
    const projects = projectsOf(area);
    return {
      key: area?.id ?? FILTER_UNCLASSIFIED,
      area: area && {
        kind: "area",
        id: area.id,
        name: area.name,
        period: periodOf(area),
        parent: null,
        remaining: remainingOf(area.due, today, off),
        movable: true,
      },
      progress: area
        ? sumProgress(projectsIn(data, area.id).map((p) => progressOf(data, p.id)))
        : sumProgress(projects.map((p) => p.progress)),
      covered: coveredBy(projects.flatMap((p) => [p.period, p.covered])),
      projects,
      tasks: [],
    };
  };

  const inboxTasks = tasksOf(null, null).filter((t) => t.state !== "done");
  const inbox: PlanGroup = {
    key: FILTER_INBOX,
    area: null,
    progress: { done: 0, total: inboxTasks.length },
    covered: coveredBy(inboxTasks.map((t) => t.period)),
    projects: [],
    tasks: inboxTasks,
  };

  const groups = [...live.areas.filter(isOpenArea).map(areaGroup), areaGroup(null), inbox].filter(
    (g) => g.projects.length > 0 || g.tasks.length > 0 || (g.area !== null && firstDay(g.area.period) !== null),
  );

  const shown = coveredBy([oneDay(today), ...groups.flatMap((g) => [g.covered, ...(g.area ? [g.area.period] : [])])]);
  const range = {
    first: addISODays(shown.start ?? today, -TIMELINE_MARGIN_DAYS),
    last: addISODays(shown.due ?? today, TIMELINE_MARGIN_DAYS),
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
  const { areas, projects, tasks } = indexOf(data);
  return { areas: areas.length, projects: projects.length, tasks: tasks.length };
}

const withoutEscapes = (markdown: string) => markdown.replace(/\\([!-/:-@[-`{-~])/g, "$1");

let searchCache: { data: Data; text: Map<string, string> } | null = null;

function searchTextOf(data: Data): Map<string, string> {
  if (searchCache?.data === data) return searchCache.text;
  const { areas, projects, tasks } = indexOf(data);
  const tagNames = (t: Task) =>
    tagsOf(data, t)
      .map((tag) => `#${tag.name}`)
      .join("\n");
  const text = new Map([
    ...areas.map((a) => [a.id, `${a.name}\n${withoutEscapes(a.memo)}`.toLowerCase()] as const),
    ...projects.map((p) => [p.id, `${p.name}\n${withoutEscapes(p.memo)}`.toLowerCase()] as const),
    ...tasks.map((t) => [t.id, `${t.title}\n${withoutEscapes(t.memo)}\n${tagNames(t)}`.toLowerCase()] as const),
  ]);
  searchCache = { data, text };
  return text;
}

export function search(data: Data, query: string, today: ISODate, holidays: HolidayList): Row[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const { areas, projects, tasks } = indexOf(data);
  const searchText = searchTextOf(data);
  const hit = (id: string) => searchText.get(id)?.includes(q) ?? false;
  const rows: Row[] = [
    ...areas.filter((a) => hit(a.id)).map((a) => areaRow(data, a, today, holidays)),
    ...projects.filter((p) => hit(p.id)).map((p) => projectRow(data, p, today, holidays)),
    ...tasks.filter((t) => hit(t.id)).map((t) => taskRow(data, t, today, holidays)),
  ];
  return rows.sort((a, b) => Number(a.done) - Number(b.done));
}

export type Detail =
  | { kind: "area"; area: Area; row: AreaRow; completedOn: ISODate | null }
  | {
      kind: "project";
      project: Project;
      row: ProjectRow;
      completedOn: ISODate | null;
      areaOptions: { id: string; name: string }[];
    }
  | {
      kind: "task";
      task: Task;
      row: TaskRow;
      projectOptions: { id: string; name: string; due: ISODate | null }[];
      tagOptions: Tag[];
      recurBlockedBy: DomainErrorCode | null;
    };

export function detail(data: Data, ref: DetailRef, today: ISODate, holidays: HolidayList): Detail | null {
  if (ref.kind === "area") {
    const area = liveArea(data, ref.id);
    if (!area) return null;
    return {
      kind: "area",
      area,
      row: areaRow(data, area, today, holidays),
      completedOn: area.completedAt === null ? null : dateOf(area.completedAt),
    };
  }
  if (ref.kind === "project") {
    const project = projectOf(data, ref.id);
    if (!project) return null;
    return {
      kind: "project",
      project,
      row: projectRow(data, project, today, holidays),
      completedOn: project.completedAt === null ? null : dateOf(project.completedAt),
      areaOptions: indexOf(data)
        .areas.filter((a) => isOpenArea(a) || a.id === project.areaId)
        .map(({ id, name }) => ({ id, name })),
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
