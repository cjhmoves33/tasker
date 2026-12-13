import { addISODays, dateOf } from "./dates";
import { daysOffOf } from "./daysOff";
import { remaining } from "./remaining";
import {
  type Area,
  type Data,
  type HolidayList,
  type ISODate,
  type LocalDateTime,
  PRIORITIES,
  type Priority,
  type Progress,
  type Project,
  type Remaining,
  type Tag,
  type Task,
} from "./types";

export type Scope =
  | { kind: "today" }
  | { kind: "next7" }
  | { kind: "deadlines" }
  | { kind: "inbox" }
  | { kind: "area"; areaId: string }
  | { kind: "project"; projectId: string }
  | { kind: "unclassified" }
  | { kind: "tag"; tagId: string }
  | { kind: "completed" }
  | { kind: "trash" };

export type TaskRow = {
  kind: "task";
  id: string;
  title: string;
  done: boolean;
  scheduled: ISODate | null;
  time: string | null;
  priority: Priority;
  /** 붙은 태그, 붙인 순서 */
  tags: Tag[];
  recurring: boolean;
  /** 업무와 함께 휴지통에 들어갔다. 휴지통 범위에서 바로 위 업무 줄에 묶인다 */
  deletedWithProject: boolean;
  /** 밀린 할 일 */
  slipped: boolean;
  /** 예정일이 소속 업무 마감보다 늦다 */
  afterDue: boolean;
  project: { id: string; name: string; remaining: Remaining } | null;
  /** 휴지통 범위의 줄에만 있다: 복원하면 갈 자리 */
  restoreTo?: RestorePlace;
};

export type ProjectRow = {
  kind: "project";
  id: string;
  title: string;
  done: boolean;
  area: { id: string; name: string } | null;
  start: ISODate | null;
  due: ISODate;
  remaining: Remaining;
  progress: Progress;
  /** 휴지통 범위의 줄에만 있다: 복원하면 갈 자리 */
  restoreTo?: RestorePlace;
};

/**
 * 휴지통의 항목을 복원하면 갈 자리. 업무는 리스트(없으면 미분류)로,
 * 할 일은 휴지통 밖의 원래 업무(휴지통에 있거나 없으면 기본함)로 간다(task.restore·project.restore와 같은 판정)
 */
export type RestorePlace =
  | { kind: "area"; id: string; name: string }
  | { kind: "unclassified" }
  | { kind: "project"; id: string; name: string }
  | { kind: "inbox" };

export type Row = TaskRow | ProjectRow;

export type GroupKind =
  | "slipped"
  | "scheduled"
  | "done"
  | "date"
  | "overdue"
  | "soon"
  | "later"
  | "open"
  | "completedOn"
  /** 휴지통 범위: 지운 날별 묶음 */
  | "deletedOn";
type DatedGroupKind = "date" | "completedOn" | "deletedOn";
export type Group =
  | { kind: Exclude<GroupKind, DatedGroupKind>; date?: never; rows: Row[] }
  | { kind: DatedGroupKind; date: ISODate; rows: Row[] };
export type QuickAddSpec = { creates: "task" | "project" };
export type ScopeView = { groups: Group[]; quickAdd: QuickAddSpec | null };

/** 범위의 입력창이 무엇을 만드는지. null이면 입력창이 없다. */
export function quickAddSpec(scope: Scope): QuickAddSpec | null {
  switch (scope.kind) {
    case "today":
    case "next7":
    case "inbox":
    case "project":
    case "tag":
      return { creates: "task" };
    case "area":
    case "deadlines":
    case "unclassified":
      return { creates: "project" };
    case "completed":
    case "trash":
      return null;
  }
}

type DoneTask = Task & { completedAt: LocalDateTime };

export const isDone = (t: Task): t is DoneTask => t.completedAt !== null;
export const isOpenProject = (p: Project) => p.completedAt === null;
export const isTrashed = <T extends Task | Project>(item: T): item is T & { deletedAt: LocalDateTime } =>
  item.deletedAt !== null;
export const isTrashedWith = (t: Task, projectId: string) =>
  t.projectId === projectId && t.deletedWithProject && isTrashed(t);
const isSlipped = (t: Task, today: ISODate) => !isDone(t) && t.scheduled !== null && t.scheduled < today;
const isAfterDue = (t: Task, project: Project | undefined) =>
  !!project && t.scheduled !== null && t.scheduled > project.due;
export const inTagScope = (t: Task, tagId: string) => !isDone(t) && t.tagIds.includes(tagId);
/** 캘린더에서 끌어 옮길 수 있다(task.move·project.move). 완료한 것은 기록이라 끌어서 바꾸지 않는다(사용자 이야기 43) */
export const isMovableTask = (t: Task) => !isDone(t);
export const isMovableProject = (p: Project) => isOpenProject(p);

export const byTime = (a: Task, b: Task) =>
  (a.time ?? "").localeCompare(b.time ?? "") ||
  (a.time === null ? PRIORITIES.indexOf(a.priority) - PRIORITIES.indexOf(b.priority) : 0) ||
  a.createdAt.localeCompare(b.createdAt);
export const bySchedule = (a: Task, b: Task) =>
  (a.scheduled ?? "9999").localeCompare(b.scheduled ?? "9999") || byTime(a, b);
const byCompletedDesc = (a: DoneTask, b: DoneTask) => b.completedAt.localeCompare(a.completedAt);
const byAtDesc = (a: { at: string }, b: { at: string }) => b.at.localeCompare(a.at);
const byDue = (a: Project, b: Project) => a.due.localeCompare(b.due) || a.name.localeCompare(b.name);

type Index = {
  /** 휴지통 밖의 업무와 할 일. 휴지통 범위 말고는 모든 질의가 이것만 본다 */
  projects: Project[];
  tasks: Task[];
  /** 휴지통 밖의 업무 */
  projectsById: Map<string, Project>;
  tagsById: Map<string, Tag>;
  progressByProject: Map<string, Progress>;
};
const indexes = new WeakMap<Data, Index>();

export function indexOf(data: Data): Index {
  const cached = indexes.get(data);
  if (cached) return cached;
  const projects = data.projects.filter((p) => !isTrashed(p));
  const tasks = data.tasks.filter((t) => !isTrashed(t));
  const progressByProject = new Map<string, Progress>();
  for (const t of tasks) {
    if (t.projectId === null) continue;
    const p = progressByProject.get(t.projectId) ?? { done: 0, total: 0 };
    progressByProject.set(t.projectId, { done: p.done + (isDone(t) ? 1 : 0), total: p.total + 1 });
  }
  const index: Index = {
    projects,
    tasks,
    projectsById: new Map(projects.map((p) => [p.id, p])),
    tagsById: new Map(data.tags.map((t) => [t.id, t])),
    progressByProject,
  };
  indexes.set(data, index);
  return index;
}

/** 휴지통 밖의 업무. 휴지통에 있거나 없으면 undefined */
export const projectOf = (data: Data, projectId: string | null) =>
  projectId === null ? undefined : indexOf(data).projectsById.get(projectId);
export const progressOf = (data: Data, projectId: string): Progress =>
  indexOf(data).progressByProject.get(projectId) ?? { done: 0, total: 0 };
export const tagsOf = (data: Data, t: Task): Tag[] => {
  const { tagsById } = indexOf(data);
  return t.tagIds.flatMap((id) => tagsById.get(id) ?? []);
};
/** 할 일을 복원하면 갈 업무: 휴지통 밖의 원래 업무. 휴지통에 있거나 없으면 undefined(기본함으로 간다) */
export const restoredProjectOf = (data: Data, t: Task): Project | undefined => projectOf(data, t.projectId);
/** 업무의 리스트. 없으면 undefined(미분류) */
export const areaOf = (data: Data, p: Project): Area | undefined => data.areas.find((a) => a.id === p.areaId);
/** 지정한 리스트(null이면 미분류)의 진행 중 업무, 마감 순 */
export const openProjectsOf = (data: Data, areaId: string | null) =>
  indexOf(data)
    .projects.filter((p) => p.areaId === areaId && isOpenProject(p))
    .sort(byDue);

export function taskRow(data: Data, t: Task, today: ISODate, holidays: HolidayList): TaskRow {
  const project = projectOf(data, t.projectId);
  return {
    kind: "task",
    id: t.id,
    title: t.title,
    scheduled: t.scheduled,
    time: t.time,
    priority: t.priority,
    tags: tagsOf(data, t),
    recurring: t.recurrence !== null,
    deletedWithProject: t.deletedWithProject,
    ...taskFlags(data, t, today),
    project: project
      ? { id: project.id, name: project.name, remaining: remaining(project.due, today, daysOffOf(data, holidays)) }
      : null,
  };
}

export const taskFlags = (data: Data, t: Task, today: ISODate) => ({
  done: isDone(t),
  slipped: isSlipped(t, today),
  afterDue: isAfterDue(t, projectOf(data, t.projectId)),
});

export function projectRow(data: Data, p: Project, today: ISODate, holidays: HolidayList): ProjectRow {
  const area = areaOf(data, p);
  return {
    kind: "project",
    id: p.id,
    title: p.name,
    done: !isOpenProject(p),
    area: area ? { id: area.id, name: area.name } : null,
    start: p.start,
    due: p.due,
    remaining: remaining(p.due, today, daysOffOf(data, holidays)),
    progress: progressOf(data, p.id),
  };
}

function group(kind: Exclude<GroupKind, DatedGroupKind>, rows: Row[]): Group[] {
  return rows.length ? [{ kind, rows }] : [];
}

export function scopeView(data: Data, scope: Scope, today: ISODate, holidays: HolidayList): ScopeView {
  const project = scope.kind === "project" ? projectOf(data, scope.projectId) : undefined;
  const closed = project !== undefined && !isOpenProject(project);
  return { groups: groupsOf(data, scope, today, holidays), quickAdd: closed ? null : quickAddSpec(scope) };
}

/** 지워진 리스트·업무·태그를 가리키는 범위는 오늘로 돌린다. 나머지는 그대로 둔다. */
export function resolveScope(data: Data, scope: Scope): Scope {
  if (scope.kind === "area" && !data.areas.some((a) => a.id === scope.areaId)) return { kind: "today" };
  if (scope.kind === "project" && !projectOf(data, scope.projectId)) return { kind: "today" };
  if (scope.kind === "tag" && !indexOf(data).tagsById.has(scope.tagId)) return { kind: "today" };
  return scope;
}

function groupsOf(data: Data, scope: Scope, today: ISODate, holidays: HolidayList): Group[] {
  const { tasks, projects } = indexOf(data);
  const rowsOf = (tasks: Task[]) => tasks.map((t) => taskRow(data, t, today, holidays));
  const projectRows = (projects: Project[]) => projects.map((p) => projectRow(data, p, today, holidays));
  const slipped = () => group("slipped", rowsOf(tasks.filter((t) => isSlipped(t, today)).sort(bySchedule)));
  const openOn = (day: ISODate) => rowsOf(tasks.filter((t) => !isDone(t) && t.scheduled === day).sort(byTime));
  const doneToday = () =>
    group(
      "done",
      rowsOf(
        tasks
          .filter(isDone)
          .filter((t) => dateOf(t.completedAt) === today)
          .sort(byCompletedDesc),
      ),
    );

  switch (scope.kind) {
    case "today":
      return [...slipped(), ...group("scheduled", openOn(today)), ...doneToday()];
    case "next7": {
      const days = Array.from({ length: 7 }, (_, i) => addISODays(today, i));
      const dated = days.flatMap((d): Group[] => {
        const rows = openOn(d);
        return rows.length ? [{ kind: "date", date: d, rows }] : [];
      });
      return [...slipped(), ...dated, ...doneToday()];
    }
    case "deadlines": {
      const rows = projectRows(projects.filter(isOpenProject).sort(byDue));
      return [
        ...group(
          "overdue",
          rows.filter((r) => r.remaining.state === "overdue"),
        ),
        ...group(
          "soon",
          rows.filter((r) => r.remaining.state === "soon"),
        ),
        ...group(
          "later",
          rows.filter((r) => r.remaining.state === "normal"),
        ),
      ];
    }
    case "inbox":
      return taskList(tasks.filter((t) => t.projectId === null));
    case "project":
      return taskList(tasks.filter((t) => t.projectId === scope.projectId));
    case "area":
      return group("open", projectRows(openProjectsOf(data, scope.areaId)));
    case "unclassified":
      return group("open", projectRows(openProjectsOf(data, null)));
    case "tag":
      return group("open", rowsOf(tasks.filter((t) => inTagScope(t, scope.tagId)).sort(bySchedule)));
    case "completed":
      return completedGroups();
    case "trash":
      return trashGroups();
  }

  function taskList(tasks: Task[], toRow = (t: Task): Row => taskRow(data, t, today, holidays)): Group[] {
    return [
      ...group(
        "open",
        tasks
          .filter((t) => !isDone(t))
          .sort(bySchedule)
          .map(toRow),
      ),
      ...group("done", tasks.filter(isDone).sort(byCompletedDesc).map(toRow)),
    ];
  }

  function completedGroups(): Group[] {
    const done = [
      ...projects.flatMap((p) =>
        p.completedAt === null ? [] : [{ at: p.completedAt, rows: [projectRow(data, p, today, holidays)] }],
      ),
      ...tasks.filter(isDone).map((t) => ({ at: t.completedAt, rows: [taskRow(data, t, today, holidays)] })),
    ].sort(byAtDesc);
    return byDay("completedOn", done);
  }

  function trashGroups(): Group[] {
    const trashTaskRow = (t: Task): TaskRow => {
      const project = restoredProjectOf(data, t);
      const restoreTo: RestorePlace = project
        ? { kind: "project", id: project.id, name: project.name }
        : { kind: "inbox" };
      return { ...taskRow(data, t, today, holidays), restoreTo };
    };
    const trashProjectRow = (p: Project): ProjectRow => {
      const area = areaOf(data, p);
      const restoreTo: RestorePlace = area ? { kind: "area", id: area.id, name: area.name } : { kind: "unclassified" };
      return { ...projectRow(data, p, today, holidays), restoreTo };
    };
    const bundled = new Set<string>();
    const projectEntries = data.projects.filter(isTrashed).map((p) => {
      const bundle = data.tasks.filter((t) => isTrashedWith(t, p.id));
      bundle.forEach((t) => bundled.add(t.id));
      return { at: p.deletedAt, rows: [trashProjectRow(p), ...taskList(bundle, trashTaskRow).flatMap((g) => g.rows)] };
    });
    const taskEntries = data.tasks
      .filter(isTrashed)
      .filter((t) => !bundled.has(t.id))
      .map((t) => ({ at: t.deletedAt, rows: [trashTaskRow(t)] }));
    return byDay("deletedOn", [...projectEntries, ...taskEntries].sort(byAtDesc));
  }
}

function byDay(kind: "completedOn" | "deletedOn", entries: { at: string; rows: Row[] }[]): Group[] {
  const groups: Group[] = [];
  for (const { at, rows } of entries) {
    const day = dateOf(at);
    const last = groups.at(-1);
    if (last?.date === day) last.rows.push(...rows);
    else groups.push({ kind, date: day, rows: [...rows] });
  }
  return groups;
}

export type DetailRef = { kind: "project" | "task"; id: string };

/** 항목이 속한 범위: 업무는 그 업무, 할 일은 소속 업무(없으면 기본함) */
export function homeScopeOf(data: Data, ref: DetailRef): Scope {
  if (ref.kind === "project") return { kind: "project", projectId: ref.id };
  const task = data.tasks.find((t) => t.id === ref.id);
  return task?.projectId ? { kind: "project", projectId: task.projectId } : { kind: "inbox" };
}
