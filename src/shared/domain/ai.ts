import { type Command, DomainError, type DomainErrorCode, apply } from "./apply";
import { weekdayOf } from "./dates";
import { isOneDay } from "./period";
import { search } from "./queries";
import { remainingOf } from "./remaining";
import {
  type DetailRef,
  type ProjectRow,
  type Row,
  type TaskRow,
  type Scope,
  areaOf,
  indexOf,
  isDone,
  isOpenArea,
  isOpenProject,
  isTrashed,
  liveArea,
  openProjectsOf,
  progressOf,
  projectOf,
  resolveScope,
  scopeView,
  tagsOf,
  taskFlags,
} from "./scopes";
import { daysOffOf } from "./daysOff";
import {
  type Area,
  type Ctx,
  type Data,
  type HolidayList,
  type ISODate,
  type Period,
  type Priority,
  type Progress,
  type Project,
  type Recurrence,
  type RecurrenceInput,
  type Task,
  WEEKDAY_NAMES,
} from "./types";

export type AiProblem =
  | DomainErrorCode
  | "changed-since-read"
  | "given-twice"
  | "memo-partly-read"
  | "time-needs-one-day"
  | "unknown-area"
  | "unknown-project"
  | "unknown-tag";

export class AiRejection extends Error {
  constructor(
    readonly problem: AiProblem,
    readonly what: string,
  ) {
    super(`${problem}: ${what}`);
    this.name = "AiRejection";
  }
}

export type AiRef = DetailRef & { kind: "project" | "task" };

type Named = { id: string; name: string };
type Memo = { memo: string; memoLength?: number; version: string };

type AiTask = Memo &
  Period & {
    kind: "task";
    id: string;
    title: string;
    done: boolean;
    slipped: boolean;
    time: string | null;
    recurrence: Recurrence | null;
    priority: Priority;
    tags: Named[];
    project: Named | null;
  };

type AiProject = Memo &
  Period & {
    kind: "project";
    id: string;
    name: string;
    done: boolean;
    area: Named | null;
    remaining: string | null;
    progress: Progress;
  };

type AiItem = AiTask | AiProject;

type AiOverview = {
  today: ISODate;
  weekday: string;
  areas: (Named & Period)[];
  tags: Named[];
  projects: AiProject[];
};

export type AiSearch = { scope?: Exclude<Scope, { kind: "trash" }>; text?: string; skip?: number };

type AiFound = { items: AiItem[]; more: number };

type AiTaskFields = Partial<Period> & {
  time?: string | null;
  recurrence?: RecurrenceInput | null;
  priority?: Priority;
};

type AiNewTask = AiTaskFields & {
  title: string;
  projectId?: string | null;
  tagIds?: string[];
  memo?: string;
};

type AiNewProject = Partial<Period> & {
  name: string;
  areaId?: string | null;
  memo?: string;
  tasks?: Omit<AiNewTask, "projectId">[];
};

type AiMemoEdit = { append: string } | { replace: string };

type AiTaskEdit = AiTaskFields & {
  id: string;
  version: string;
  title?: string;
  projectId?: string | null;
  addTagIds?: string[];
  removeTagIds?: string[];
  memo?: AiMemoEdit;
};

type AiProjectEdit = Partial<Period> & {
  id: string;
  version: string;
  name?: string;
  areaId?: string | null;
  memo?: AiMemoEdit;
};

export type AiChange =
  | { kind: "add"; projects?: AiNewProject[]; tasks?: AiNewTask[] }
  | { kind: "update"; projects?: AiProjectEdit[]; tasks?: AiTaskEdit[] }
  | { kind: "complete"; items: AiRef[]; done: boolean }
  | { kind: "delete"; items: AiRef[] };

const LISTED_MEMO_LENGTH = 300;
const LISTED_ITEMS = 50;
const PARTLY_READ = "~";

function contentHash(item: Task | Project): string {
  let hash = 0xcbf29ce484222325n;
  for (const char of JSON.stringify(item)) {
    hash = BigInt.asUintN(64, (hash ^ BigInt(char.codePointAt(0) ?? 0)) * 0x100000001b3n);
  }
  return hash.toString(36);
}

type MemoView = "start" | "whole";

function memoOf(item: Task | Project, view: MemoView): Memo {
  const version = contentHash(item);
  const chars = Array.from(item.memo);
  if (view === "whole" || chars.length <= LISTED_MEMO_LENGTH) return { memo: item.memo, version };
  return {
    memo: chars.slice(0, LISTED_MEMO_LENGTH).join(""),
    memoLength: chars.length,
    version: `${version}${PARTLY_READ}`,
  };
}

const named = ({ id, name }: Named): Named => ({ id, name });

function aiTask(data: Data, task: Task, today: ISODate, view: MemoView): AiTask {
  const project = projectOf(data, task.projectId);
  const { done, slipped } = taskFlags(data, task, today);
  return {
    kind: "task",
    id: task.id,
    title: task.title,
    done,
    slipped,
    start: task.start,
    due: task.due,
    time: task.time,
    recurrence: task.recurrence,
    priority: task.priority,
    tags: tagsOf(data, task).map(named),
    project: project ? named(project) : null,
    ...memoOf(task, view),
  };
}

function aiProject(data: Data, project: Project, today: ISODate, holidays: HolidayList, view: MemoView): AiProject {
  const area = areaOf(data, project);
  return {
    kind: "project",
    id: project.id,
    name: project.name,
    done: !isOpenProject(project),
    area: area ? named(area) : null,
    start: project.start,
    due: project.due,
    remaining: remainingOf(project.due, today, daysOffOf(data, holidays))?.label ?? null,
    progress: progressOf(data, project.id),
    ...memoOf(project, view),
  };
}

const nameOf = (item: Item): string => ("title" in item ? item.title : item.name);

function live<T extends Task | Project>(items: T[], id: string): T {
  const item = items.find((x) => x.id === id);
  if (!item || isTrashed(item)) throw new AiRejection("not-found", item ? nameOf(item) : id);
  return item;
}

const liveItem = (data: Data, { kind, id }: AiRef): Task | Project =>
  kind === "task" ? live(data.tasks, id) : live(data.projects, id);

function aiItem(data: Data, ref: AiRef, today: ISODate, holidays: HolidayList, view: MemoView): AiItem {
  const item = liveItem(data, ref);
  return "title" in item ? aiTask(data, item, today, view) : aiProject(data, item, today, holidays, view);
}

export function aiOverview(data: Data, today: ISODate, holidays: HolidayList): AiOverview {
  const areas = indexOf(data).areas.filter(isOpenArea);
  return {
    today,
    weekday: WEEKDAY_NAMES[weekdayOf(today) - 1],
    areas: areas.map(({ id, name, start, due }) => ({ id, name, start, due })),
    tags: data.tags.map(named),
    projects: [...areas.map((a) => a.id), null]
      .flatMap((areaId) => openProjectsOf(data, areaId))
      .map((p) => aiProject(data, p, today, holidays, "start")),
  };
}

function scopeId(scope: Scope): string {
  if (scope.kind === "area") return scope.areaId;
  if (scope.kind === "project") return scope.projectId;
  return scope.kind === "tag" ? scope.tagId : scope.kind;
}

const listsProjects = ({ kind }: Scope) => kind === "area" || kind === "unclassified" || kind === "deadlines";
const isTaskOrProject = (row: Row): row is TaskRow | ProjectRow => row.kind !== "area";
const inOneOf = (task: TaskRow, projectIds: Set<string>) => task.project !== null && projectIds.has(task.project.id);

export function aiFind(data: Data, asked: AiSearch, today: ISODate, holidays: HolidayList): AiFound {
  const { text = "", skip = 0 } = asked;
  const scope = asked.scope ?? (text ? null : ({ kind: "today" } as const));
  if (scope && resolveScope(data, scope) !== scope) throw new AiRejection("not-found", scopeId(scope));
  const inScope = scope ? scopeView(data, scope, today, holidays).groups.flatMap((g) => g.rows) : null;
  const hits = text ? search(data, text, today, holidays) : null;
  const scopeIds = inScope && new Set(inScope.map((r) => r.id));
  const isInScope = (r: Row) =>
    !scope || !scopeIds || scopeIds.has(r.id) || (listsProjects(scope) && r.kind === "task" && inOneOf(r, scopeIds));
  const rows = (hits ? hits.filter(isInScope) : (inScope ?? [])).filter(isTaskOrProject);
  const shown = rows.slice(skip, skip + LISTED_ITEMS);
  return {
    items: shown.map(({ kind, id }) => aiItem(data, { kind, id }, today, holidays, "start")),
    more: Math.max(0, rows.length - skip - shown.length),
  };
}

export function aiGet(data: Data, refs: AiRef[], today: ISODate, holidays: HolidayList): { items: AiItem[] } {
  return { items: refs.map((ref) => aiItem(data, ref, today, holidays, "whole")) };
}

function requireTags(data: Data, tagIds: string[], what: string): void {
  if (tagIds.some((id) => !indexOf(data).tagsById.has(id))) throw new AiRejection("unknown-tag", what);
}

function requireProject(data: Data, projectId: string | null | undefined, what: string): void {
  if (projectId && !projectOf(data, projectId)) throw new AiRejection("unknown-project", what);
}

function requireArea(data: Data, areaId: string | null | undefined, what: string): void {
  if (areaId && !liveArea(data, areaId)) throw new AiRejection("unknown-area", what);
}

function requireOneDayForTime(time: string | null | undefined, period: Period, what: string): void {
  if (time && !isOneDay(period)) throw new AiRejection("time-needs-one-day", what);
}

function newTaskCommands(data: Data, task: AiNewTask, id: string): Command[] {
  const { title, projectId = null, start = null, due = null, time = null, memo } = task;
  const { priority, recurrence, tagIds = [] } = task;
  requireOneDayForTime(time, { start, due }, title);
  requireProject(data, projectId, title);
  requireTags(data, tagIds, title);
  return [
    { type: "task.create", id, title, projectId, start, due, time, memo },
    { type: "task.update", id, patch: given({ priority, tagIds: [...new Set(tagIds)] }) },
    ...(recurrence ? [{ type: "task.recur", id, recurrence } as const] : []),
  ];
}

function newProjectCommand(data: Data, project: AiNewProject, id: string): Command {
  const { name, start = null, due = null, areaId = null, memo } = project;
  requireArea(data, areaId, name);
  return { type: "project.create", id, name, areaId, start, due, memo };
}

function requireFresh(item: Task | Project, version: string, memo: AiMemoEdit | undefined): void {
  const isPartlyRead = version.endsWith(PARTLY_READ);
  const read = isPartlyRead ? version.slice(0, -PARTLY_READ.length) : version;
  if (read !== contentHash(item)) throw new AiRejection("changed-since-read", nameOf(item));
  if (isPartlyRead && memo && "replace" in memo) throw new AiRejection("memo-partly-read", nameOf(item));
}

function editedMemo(current: string, edit: AiMemoEdit): string {
  if ("replace" in edit) return edit.replace;
  return current.trim() === "" ? edit.append : `${current.trimEnd()}\n\n${edit.append}`;
}

function given<T extends object>(fields: T): Partial<T> {
  const kept: Partial<T> = { ...fields };
  for (const key in kept) if (kept[key] === undefined) delete kept[key];
  return kept;
}

function taskEditCommands(data: Data, task: Task, edit: AiTaskEdit): Command[] {
  const { id, title, projectId, start, due, time, priority, recurrence, addTagIds = [], removeTagIds = [] } = edit;
  requireFresh(task, edit.version, edit.memo);
  requireOneDayForTime(
    time,
    { start: start === undefined ? task.start : start, due: due === undefined ? task.due : due },
    task.title,
  );
  requireProject(data, projectId, task.title);
  requireTags(data, addTagIds, task.title);
  const memo = edit.memo && editedMemo(task.memo, edit.memo);
  const kept = task.tagIds.filter((tagId) => !removeTagIds.includes(tagId));
  const tagIds = [...new Set([...kept, ...addTagIds])];
  return [
    ...(recurrence === null || (recurrence && start) ? [{ type: "task.recur", id, recurrence: null } as const] : []),
    { type: "task.update", id, patch: given({ title, projectId, start, due, time, priority, memo, tagIds }) },
    ...(recurrence ? [{ type: "task.recur", id, recurrence } as const] : []),
  ];
}

function projectEditCommand(data: Data, project: Project, edit: AiProjectEdit): Command {
  const { id, name, areaId, start, due } = edit;
  requireFresh(project, edit.version, edit.memo);
  requireArea(data, areaId, project.name);
  const memo = edit.memo && editedMemo(project.memo, edit.memo);
  return { type: "project.update", id, patch: given({ name, areaId, start, due, memo }) };
}

function completeCommands(item: Task | Project, done: boolean): Command[] {
  if ("title" in item) return isDone(item) === done ? [] : [{ type: "task.toggle", id: item.id, done }];
  if (isOpenProject(item) !== done) return [];
  return [{ type: done ? "project.complete" : "project.reopen", id: item.id }];
}

const projectsFirst = (refs: AiRef[]): AiRef[] => [...refs].sort((a, b) => a.kind.localeCompare(b.kind));

const isTrashedIn = (data: Data, { kind, id }: AiRef): boolean =>
  (kind === "task" ? data.tasks : data.projects).some((x) => x.id === id && isTrashed(x));

export function aiCommand(data: Data, change: AiChange, ctx: Ctx): Command {
  const commands: Command[] = [];
  let draft = data;
  const add = (what: string, next: Command[]) => {
    try {
      draft = next.reduce((d, command) => apply(d, command, ctx), draft);
    } catch (e) {
      if (e instanceof DomainError) throw new AiRejection(e.code, what);
      throw e;
    }
    commands.push(...next);
  };
  const seen = new Set<string>();
  const requireOnce = (item: Task | Project) => {
    if (seen.has(item.id)) throw new AiRejection("given-twice", nameOf(item));
    seen.add(item.id);
  };
  const addTask = (task: AiNewTask) => add(task.title, newTaskCommands(draft, task, ctx.newId()));

  switch (change.kind) {
    case "add":
      for (const project of change.projects ?? []) {
        const projectId = ctx.newId();
        add(project.name, [newProjectCommand(draft, project, projectId)]);
        for (const task of project.tasks ?? []) addTask({ ...task, projectId });
      }
      change.tasks?.forEach(addTask);
      break;
    case "update":
      for (const edit of change.projects ?? []) {
        const project = live(draft.projects, edit.id);
        requireOnce(project);
        add(project.name, [projectEditCommand(draft, project, edit)]);
      }
      for (const edit of change.tasks ?? []) {
        const task = live(draft.tasks, edit.id);
        requireOnce(task);
        add(task.title, taskEditCommands(draft, task, edit));
      }
      break;
    case "complete":
      for (const ref of projectsFirst(change.items)) {
        const item = liveItem(draft, ref);
        add(nameOf(item), completeCommands(item, change.done));
      }
      break;
    case "delete":
      for (const ref of projectsFirst(change.items)) {
        const item = liveItem(data, ref);
        if (!isTrashedIn(draft, ref)) add(nameOf(item), [{ type: `${ref.kind}.delete`, id: ref.id }]);
      }
      break;
  }
  return { type: "batch", commands };
}

type Item = Area | Project | Task;

type Mark<T extends Item> = { before: T | null; made: T[]; repeatOf: string | null };

export type AiMarks = { areas: Mark<Area>[]; projects: Mark<Project>[]; tasks: Mark<Task>[] };

export const NO_MARKS: AiMarks = { areas: [], projects: [], tasks: [] };

export type AiChanged = Named & { did: "added" | "edited" | "completed" | "deleted"; kind: AiRef["kind"] };

const isSame = (a: Item | null | undefined, b: Item | null | undefined): boolean =>
  a === b || JSON.stringify(a) === JSON.stringify(b);

const lastOf = <T extends Item>({ made }: Mark<T>): T => made[made.length - 1];
const idOf = (mark: Mark<Item>): string => lastOf(mark).id;
const currentOf = <T extends Item>(items: T[], mark: Mark<T>): T | null =>
  items.find((x) => x.id === lastOf(mark).id) ?? null;
const isBack = <T extends Item>(items: T[], mark: Mark<T>): boolean => isSame(currentOf(items, mark), mark.before);
const isAiMade = <T extends Item>(items: T[], mark: Mark<T>): boolean =>
  mark.made.some((made) => isSame(made, currentOf(items, mark)));

function marksOf<T extends Item>(earlier: Mark<T>[], was: T[], now: T[], repeats: Map<string, string>): Mark<T>[] {
  const old = new Map(was.map((x) => [x.id, x]));
  const marks = new Map(earlier.map((m) => [idOf(m), m]));
  for (const item of now) {
    const before = old.get(item.id) ?? null;
    if (isSame(before, item)) continue;
    const mark = marks.get(item.id);
    const isOurs = mark && (isBack(was, mark) || isAiMade(was, mark));
    marks.set(
      item.id,
      isOurs
        ? { ...mark, made: [...mark.made, item] }
        : { before, made: [item], repeatOf: repeats.get(item.id) ?? null },
    );
  }
  return [...marks.values()];
}

export function markAiChanges(marks: AiMarks, before: Data, after: Data): AiMarks {
  const repeats = nextRepeats(before, after);
  return {
    areas: marksOf(marks.areas, before.areas, after.areas, repeats),
    projects: marksOf(marks.projects, before.projects, after.projects, repeats),
    tasks: marksOf(marks.tasks, before.tasks, after.tasks, repeats),
  };
}

function didTo(before: Item | null, after: Item): AiChanged["did"] {
  if (isTrashed(after)) return "deleted";
  if (after.completedAt !== null && (before === null || before.completedAt === null)) return "completed";
  return before === null ? "added" : "edited";
}

const changedOf = <T extends Project | Task>(kind: AiRef["kind"], items: T[], mark: Mark<T>): AiChanged => {
  const item = currentOf(items, mark) ?? lastOf(mark);
  return { did: didTo(mark.before, item), kind, id: item.id, name: nameOf(item) };
};

const isOnlyNextRepeat = (mark: Mark<Task>) => mark.repeatOf !== null && mark.made.length === 1;

export const describeMarks = (data: Data, { projects, tasks }: AiMarks): AiChanged[] => [
  ...projects.filter((m) => !isBack(data.projects, m)).map((m) => changedOf("project", data.projects, m)),
  ...tasks.filter((m) => !isBack(data.tasks, m) && !isOnlyNextRepeat(m)).map((m) => changedOf("task", data.tasks, m)),
];

export function aiReply(before: Data, after: Data, change: AiChange): (AiChanged & { version?: string })[] {
  const changed = describeMarks(after, markAiChanges(NO_MARKS, before, after));
  if (change.kind !== "add" && change.kind !== "update") return changed;
  return changed.map((c) => ({ ...c, version: memoOf(liveItem(after, c), "start").version }));
}

export const isReverted = (data: Data, { areas, projects, tasks }: AiMarks): boolean =>
  areas.every((m) => isBack(data.areas, m)) &&
  projects.every((m) => isBack(data.projects, m)) &&
  tasks.every((m) => isBack(data.tasks, m));

export function aiRevert(data: Data, marks: AiMarks): { command: Command | null; kept: AiChanged[] } {
  const repeatOf = new Map(marks.tasks.map((m) => [idOf(m), m.repeatOf]));
  const firstOf = (id: string): string => {
    const source = repeatOf.get(id);
    return source ? firstOf(source) : id;
  };
  const tasks = marks.tasks.filter((m) => !isBack(data.tasks, m));
  const touched = new Set(tasks.filter((m) => !isAiMade(data.tasks, m)).map((m) => firstOf(idOf(m))));
  const keptTasks = new Map(
    tasks.filter((m) => touched.has(firstOf(idOf(m)))).map((m) => [firstOf(idOf(m)), changedOf("task", data.tasks, m)]),
  );
  const taskPlaces = new Map(tasks.filter((m) => !touched.has(firstOf(idOf(m)))).map((m) => [idOf(m), m.before]));

  const isUsed = (projectId: string) =>
    data.tasks.some((t) => {
      const back = taskPlaces.get(t.id);
      return (back === undefined ? t : back)?.projectId === projectId;
    });
  const projects = marks.projects.filter((m) => !isBack(data.projects, m));
  const ours = projects.filter((m) => isAiMade(data.projects, m));
  const cannotGo = new Set(ours.filter((m) => m.before === null && isUsed(idOf(m))));
  const projectPlaces = new Map(ours.map((m) => [idOf(m), cannotGo.has(m) ? m.made[0] : m.before]));

  const areaPlaces = new Map(marks.areas.filter((m) => isAiMade(data.areas, m)).map((m) => [idOf(m), m.before]));

  const placesOf = <T extends Item>(places: Map<string, T | null>) => [...places].map(([id, to]) => ({ id, to }));
  return {
    command:
      taskPlaces.size + projectPlaces.size === 0
        ? null
        : {
            type: "putBack",
            areas: placesOf(areaPlaces),
            projects: placesOf(projectPlaces),
            tasks: placesOf(taskPlaces),
          },
    kept: [
      ...projects
        .filter((m) => !ours.includes(m) || cannotGo.has(m))
        .map((m) => changedOf("project", data.projects, m)),
      ...keptTasks.values(),
    ],
  };
}

function nextRepeats(before: Data, after: Data): Map<string, string> {
  const now = new Map(after.tasks.map((t) => [t.id, t]));
  const old = new Set(before.tasks.map((t) => t.id));
  const added = after.tasks.filter((t) => !old.has(t.id) && t.recurrence !== null);
  const sourceOf = new Map<string, string>();
  for (const task of before.tasks) {
    if (task.recurrence === null || isDone(task) || now.get(task.id)?.completedAt == null) continue;
    const next = added.find((t) => !sourceOf.has(t.id) && t.title === task.title && t.projectId === task.projectId);
    if (next) sourceOf.set(next.id, task.id);
  }
  return sourceOf;
}
