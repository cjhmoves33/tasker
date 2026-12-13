import { addISODays, dateOf } from "./dates";
import { daysOffOf } from "./daysOff";
import { remaining } from "./remaining";
import {
  type Area,
  type Data,
  type HolidayList,
  type ISODate,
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
  /** 반복 규칙이 있다 */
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
export type Group = { kind: GroupKind; date?: ISODate; rows: Row[] };
export type QuickAddSpec = { creates: "task" | "project"; needsDue: boolean };
export type ScopeView = { groups: Group[]; quickAdd: QuickAddSpec | null };

/** 범위의 입력창이 무엇을 만드는지. null이면 입력창이 없다. */
export function quickAddSpec(scope: Scope): QuickAddSpec | null {
  switch (scope.kind) {
    case "today":
    case "next7":
    case "inbox":
    case "project":
    case "tag":
      return { creates: "task", needsDue: false };
    case "area":
    case "deadlines":
    case "unclassified":
      return { creates: "project", needsDue: true };
    case "completed":
    case "trash":
      return null;
  }
}

// ─── 판정과 정렬 ─────────────────────────────────────────────

export const isDone = (t: Task) => t.completedAt !== null;
export const isOpenProject = (p: Project) => p.completedAt === null;
/** 휴지통에 있다. 휴지통 범위 말고는 어디에도 나오지 않는다 */
export const isTrashed = (item: Task | Project) => item.deletedAt !== null;
/** 업무와 함께 휴지통에 들어간 그 업무의 할 일. 업무를 복원하면 함께 돌아오고, 휴지통 범위에서 업무 줄 아래에 묶인다 */
export const isTrashedWith = (t: Task, projectId: string) =>
  t.projectId === projectId && t.deletedWithProject && isTrashed(t);
const completedOn = (t: Task) => (t.completedAt === null ? null : dateOf(t.completedAt));
const isSlipped = (t: Task, today: ISODate) => !isDone(t) && t.scheduled !== null && t.scheduled < today;
const isAfterDue = (t: Task, project: Project | undefined) =>
  !!project && t.scheduled !== null && t.scheduled > project.due;
/** 태그 범위에 드는 할 일: 그 태그가 붙은 진행 중인 할 일. 사이드바의 태그 개수도 이것으로 센다 */
export const inTagScope = (t: Task, tagId: string) => !isDone(t) && t.tagIds.includes(tagId);
/** 캘린더에서 끌어 옮길 수 있다(task.move·project.move). 완료한 것은 기록이라 끌어서 바꾸지 않는다(사용자 이야기 43) */
export const isMovableTask = (t: Task) => !isDone(t);
export const isMovableProject = (p: Project) => isOpenProject(p);

/** 같은 날 안의 순서: 시각 없는 할 일 먼저(우선순위 순, 같으면 만든 순서), 그다음 시각 순(같으면 만든 순서) */
const byTime = (a: Task, b: Task) =>
  (a.time ?? "").localeCompare(b.time ?? "") ||
  (a.time === null ? PRIORITIES.indexOf(a.priority) - PRIORITIES.indexOf(b.priority) : 0) ||
  a.createdAt.localeCompare(b.createdAt);
export const bySchedule = (a: Task, b: Task) =>
  (a.scheduled ?? "9999").localeCompare(b.scheduled ?? "9999") || byTime(a, b);
const byCompletedDesc = (a: Task, b: Task) => (b.completedAt ?? "").localeCompare(a.completedAt ?? "");
/** 시각(at)이 최근인 것부터. 완료 목록과 휴지통이 쓴다 */
const byAtDesc = (a: { at: string }, b: { at: string }) => b.at.localeCompare(a.at);
const byDue = (a: Project, b: Project) => a.due.localeCompare(b.due) || a.name.localeCompare(b.name);

// ─── 데이터 하나당 한 번 만드는 색인 ───────────────────────────
// Data는 바뀔 때마다 새 객체이므로(apply는 늘 새 Data를 돌려준다) 객체를 키로 기억해 두면 된다.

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
/** 할 일에 붙은 태그, 붙인 순서 */
const tagsOf = (data: Data, t: Task): Tag[] => {
  const { tagsById } = indexOf(data);
  return t.tagIds.flatMap((id) => tagsById.get(id) ?? []);
};
/** 할 일을 복원하면 갈 업무: 휴지통 밖의 원래 업무. 휴지통에 있거나 없으면 undefined(기본함으로 간다) */
export const restoredProjectOf = (data: Data, t: Task): Project | undefined => projectOf(data, t.projectId);
/** 업무를 복원하면 갈 리스트. 없으면 undefined(미분류로 간다) */
export const restoredAreaOf = (data: Data, p: Project): Area | undefined => data.areas.find((a) => a.id === p.areaId);
/** 지정한 리스트(null이면 미분류)의 진행 중 업무, 마감 순 */
export const openProjectsOf = (data: Data, areaId: string | null) =>
  indexOf(data)
    .projects.filter((p) => p.areaId === areaId && isOpenProject(p))
    .sort(byDue);

// ─── 줄 만들기 ───────────────────────────────────────────────

export function taskRow(data: Data, t: Task, today: ISODate, holidays: HolidayList): TaskRow {
  const project = projectOf(data, t.projectId);
  return {
    kind: "task",
    id: t.id,
    title: t.title,
    done: isDone(t),
    scheduled: t.scheduled,
    time: t.time,
    priority: t.priority,
    tags: tagsOf(data, t),
    recurring: t.recurrence !== null,
    deletedWithProject: t.deletedWithProject,
    slipped: isSlipped(t, today),
    afterDue: isAfterDue(t, project),
    project: project
      ? { id: project.id, name: project.name, remaining: remaining(project.due, today, daysOffOf(data, holidays)) }
      : null,
  };
}

/** 캘린더처럼 업무 정보가 필요 없는 곳에서 쓰는 가벼운 판정 */
export const taskFlags = (data: Data, t: Task, today: ISODate) => ({
  done: isDone(t),
  slipped: isSlipped(t, today),
  afterDue: isAfterDue(t, projectOf(data, t.projectId)),
});

export function projectRow(data: Data, p: Project, today: ISODate, holidays: HolidayList): ProjectRow {
  const area = data.areas.find((a) => a.id === p.areaId);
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

// ─── 범위 ────────────────────────────────────────────────────

function group(kind: GroupKind, rows: Row[], date?: ISODate): Group[] {
  return rows.length ? [{ kind, rows, ...(date ? { date } : {}) }] : [];
}

/** holidays: 앱에 넣은 공휴일 목록. 남은 영업일에서 쉬는 날을 뺄 때 쓴다 */
export function scopeView(data: Data, scope: Scope, today: ISODate, holidays: HolidayList): ScopeView {
  // 완료된 업무에는 할 일을 새로 넣을 수 없으므로 입력창을 두지 않는다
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
  // 휴지통 범위 말고는 휴지통 밖의 것만 본다
  const { tasks, projects } = indexOf(data);
  const rowsOf = (tasks: Task[]) => tasks.map((t) => taskRow(data, t, today, holidays));
  const projectRows = (projects: Project[]) => projects.map((p) => projectRow(data, p, today, holidays));
  // 오늘·다음 7일이 함께 쓰는 그룹
  const slipped = () => group("slipped", rowsOf(tasks.filter((t) => isSlipped(t, today)).sort(bySchedule)));
  const openOn = (day: ISODate) => rowsOf(tasks.filter((t) => !isDone(t) && t.scheduled === day).sort(byTime));
  const doneToday = () => group("done", rowsOf(tasks.filter((t) => completedOn(t) === today).sort(byCompletedDesc)));

  switch (scope.kind) {
    case "today":
      return [...slipped(), ...group("scheduled", openOn(today)), ...doneToday()];
    case "next7": {
      const days = Array.from({ length: 7 }, (_, i) => addISODays(today, i));
      return [...slipped(), ...days.flatMap((d) => group("date", openOn(d), d)), ...doneToday()];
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

  /** 완료한 날짜별로, 최근 것부터. 이미 시각 순으로 정렬돼 있으니 한 번 훑으며 붙어 있는 것끼리 묶는다. */
  function completedGroups(): Group[] {
    const done = [
      ...projects
        .filter((p) => !isOpenProject(p))
        .map((p) => ({ at: p.completedAt!, rows: [projectRow(data, p, today, holidays) as Row] })),
      ...tasks.filter(isDone).map((t) => ({ at: t.completedAt!, rows: [taskRow(data, t, today, holidays) as Row] })),
    ].sort(byAtDesc);
    return byDay("completedOn", done);
  }

  /** 지운 시각이 최근인 것부터, 지운 날별로. 업무는 함께 지운 할 일을 바로 아래에 묶는다 */
  function trashGroups(): Group[] {
    const trashTaskRow = (t: Task): TaskRow => {
      const project = restoredProjectOf(data, t);
      const restoreTo: RestorePlace = project
        ? { kind: "project", id: project.id, name: project.name }
        : { kind: "inbox" };
      return { ...taskRow(data, t, today, holidays), restoreTo };
    };
    const trashProjectRow = (p: Project): ProjectRow => {
      const area = restoredAreaOf(data, p);
      const restoreTo: RestorePlace = area ? { kind: "area", id: area.id, name: area.name } : { kind: "unclassified" };
      return { ...projectRow(data, p, today, holidays), restoreTo };
    };
    const bundled = new Set<string>();
    const projectEntries = data.projects.filter(isTrashed).map((p) => {
      const bundle = data.tasks.filter((t) => isTrashedWith(t, p.id));
      bundle.forEach((t) => bundled.add(t.id));
      return { at: p.deletedAt!, rows: [trashProjectRow(p), ...taskList(bundle, trashTaskRow).flatMap((g) => g.rows)] };
    });
    const taskEntries = data.tasks
      .filter((t) => isTrashed(t) && !bundled.has(t.id))
      .map((t) => ({ at: t.deletedAt!, rows: [trashTaskRow(t) as Row] }));
    return byDay("deletedOn", [...projectEntries, ...taskEntries].sort(byAtDesc));
  }
}

/** 시각 순으로 늘어놓은 항목을 날짜별 그룹으로 묶는다. 붙어 있는 것끼리 묶으므로 한 번만 훑는다 */
function byDay(kind: GroupKind, entries: { at: string; rows: Row[] }[]): Group[] {
  const groups: Group[] = [];
  for (const { at, rows } of entries) {
    const day = dateOf(at);
    const last = groups.at(-1);
    if (last?.date === day) last.rows.push(...rows);
    else groups.push({ kind, date: day, rows: [...rows] });
  }
  return groups;
}

/** 항목이 속한 범위: 업무는 그 업무, 할 일은 소속 업무(없으면 기본함) */
export function homeScopeOf(data: Data, ref: { kind: "project" | "task"; id: string }): Scope {
  if (ref.kind === "project") return { kind: "project", projectId: ref.id };
  const task = data.tasks.find((t) => t.id === ref.id);
  return task?.projectId ? { kind: "project", projectId: task.projectId } : { kind: "inbox" };
}
