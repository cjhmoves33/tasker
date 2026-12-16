import { type Command, DomainError, type DomainErrorCode, apply } from "./apply";
import { weekdayOf } from "./dates";
import { search } from "./queries";
import { remaining } from "./remaining";
import {
  type DetailRef,
  type Row,
  type TaskRow,
  type Scope,
  areaOf,
  indexOf,
  isDone,
  isOpenProject,
  isTrashed,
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
  type Ctx,
  type Data,
  type HolidayList,
  type ISODate,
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
  | "time-needs-date"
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

type Named = { id: string; name: string };
type Memo = { memo: string; memoLength?: number; version: string };

type AiTask = Memo & {
  kind: "task";
  id: string;
  title: string;
  done: boolean;
  slipped: boolean;
  scheduled: ISODate | null;
  time: string | null;
  recurrence: Recurrence | null;
  priority: Priority;
  tags: Named[];
  project: Named | null;
};

type AiProject = Memo & {
  kind: "project";
  id: string;
  name: string;
  done: boolean;
  area: Named | null;
  start: ISODate | null;
  due: ISODate;
  remaining: string;
  progress: Progress;
};

type AiItem = AiTask | AiProject;

type AiOverview = { today: ISODate; weekday: string; areas: Named[]; tags: Named[]; projects: AiProject[] };

export type AiSearch = { scope?: Exclude<Scope, { kind: "trash" }>; text?: string; skip?: number };

type AiFound = { items: AiItem[]; more: number };

type AiTaskFields = {
  scheduled?: ISODate | null;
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

type AiNewProject = {
  name: string;
  due: ISODate;
  start?: ISODate | null;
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

type AiProjectEdit = {
  id: string;
  version: string;
  name?: string;
  areaId?: string | null;
  start?: ISODate | null;
  due?: ISODate;
  memo?: AiMemoEdit;
};

export type AiChange =
  | { kind: "add"; projects?: AiNewProject[]; tasks?: AiNewTask[] }
  | { kind: "update"; projects?: AiProjectEdit[]; tasks?: AiTaskEdit[] }
  | { kind: "complete"; items: DetailRef[]; done: boolean }
  | { kind: "delete"; items: DetailRef[] };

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
    scheduled: task.scheduled,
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
    remaining: remaining(project.due, today, daysOffOf(data, holidays)).label,
    progress: progressOf(data, project.id),
    ...memoOf(project, view),
  };
}

const nameOf = (item: Task | Project): string => ("title" in item ? item.title : item.name);

function live<T extends Task | Project>(items: T[], id: string): T {
  const item = items.find((x) => x.id === id);
  if (!item || isTrashed(item)) throw new AiRejection("not-found", item ? nameOf(item) : id);
  return item;
}

const liveItem = (data: Data, { kind, id }: DetailRef): Task | Project =>
  kind === "task" ? live(data.tasks, id) : live(data.projects, id);

function aiItem(data: Data, ref: DetailRef, today: ISODate, holidays: HolidayList, view: MemoView): AiItem {
  const item = liveItem(data, ref);
  return "title" in item ? aiTask(data, item, today, view) : aiProject(data, item, today, holidays, view);
}

export function aiOverview(data: Data, today: ISODate, holidays: HolidayList): AiOverview {
  const areaIds = [...data.areas.map((a) => a.id), null];
  return {
    today,
    weekday: WEEKDAY_NAMES[weekdayOf(today) - 1],
    areas: data.areas.map(named),
    tags: data.tags.map(named),
    projects: areaIds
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
  const rows = hits ? hits.filter(isInScope) : (inScope ?? []);
  const shown = rows.slice(skip, skip + LISTED_ITEMS);
  return {
    items: shown.map(({ kind, id }) => aiItem(data, { kind, id }, today, holidays, "start")),
    more: Math.max(0, rows.length - skip - shown.length),
  };
}

export function aiGet(data: Data, refs: DetailRef[], today: ISODate, holidays: HolidayList): { items: AiItem[] } {
  return { items: refs.map((ref) => aiItem(data, ref, today, holidays, "whole")) };
}

function requireTags(data: Data, tagIds: string[], what: string): void {
  if (tagIds.some((id) => !indexOf(data).tagsById.has(id))) throw new AiRejection("unknown-tag", what);
}

function requireProject(data: Data, projectId: string | null | undefined, what: string): void {
  if (projectId && !projectOf(data, projectId)) throw new AiRejection("unknown-project", what);
}

function requireArea(data: Data, areaId: string | null | undefined, what: string): void {
  if (areaId && !data.areas.some((a) => a.id === areaId)) throw new AiRejection("unknown-area", what);
}

function newTaskCommands(data: Data, task: AiNewTask, id: string): Command[] {
  const { title, projectId = null, scheduled = null, time = null, memo, priority, recurrence, tagIds = [] } = task;
  if (time !== null && scheduled === null) throw new AiRejection("time-needs-date", title);
  requireProject(data, projectId, title);
  requireTags(data, tagIds, title);
  return [
    { type: "task.create", id, title, projectId, scheduled, time, memo },
    { type: "task.update", id, patch: given({ priority, tagIds: [...new Set(tagIds)] }) },
    ...(recurrence ? [{ type: "task.recur", id, recurrence } as const] : []),
  ];
}

function newProjectCommand(data: Data, project: AiNewProject, id: string): Command {
  const { name, due, start = null, areaId = null, memo } = project;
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
  const { id, title, projectId, scheduled, time, priority, recurrence, addTagIds = [], removeTagIds = [] } = edit;
  requireFresh(task, edit.version, edit.memo);
  if (time && (scheduled === undefined ? task.scheduled : scheduled) === null)
    throw new AiRejection("time-needs-date", task.title);
  requireProject(data, projectId, task.title);
  requireTags(data, addTagIds, task.title);
  const memo = edit.memo && editedMemo(task.memo, edit.memo);
  const kept = task.tagIds.filter((tagId) => !removeTagIds.includes(tagId));
  const tagIds = [...new Set([...kept, ...addTagIds])];
  return [
    ...(recurrence === null || (recurrence && scheduled)
      ? [{ type: "task.recur", id, recurrence: null } as const]
      : []),
    { type: "task.update", id, patch: given({ title, projectId, scheduled, time, priority, memo, tagIds }) },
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

const projectsFirst = (refs: DetailRef[]): DetailRef[] => [...refs].sort((a, b) => a.kind.localeCompare(b.kind));

const isTrashedIn = (data: Data, { kind, id }: DetailRef): boolean =>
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

type Mark<K extends DetailRef["kind"], T> = { kind: K; before: T | null; after: T; isNextRepeat: boolean };

export type AiMark = Mark<"task", Task> | Mark<"project", Project>;

export type AiChanged = Named & { did: "added" | "edited" | "completed" | "deleted"; kind: DetailRef["kind"] };

const isSame = (a: Task | Project | null | undefined, b: Task | Project | null | undefined): boolean =>
  a === b || JSON.stringify(a) === JSON.stringify(b);

function marksOf<T extends Task | Project>(earlier: { before: T | null; after: T }[], was: T[], now: T[]) {
  const old = new Map(was.map((x) => [x.id, x]));
  const marked = new Map(earlier.map((m) => [m.after.id, m]));
  return now.flatMap((after) => {
    const before = old.get(after.id) ?? null;
    if (isSame(before, after)) return [];
    const mark = marked.get(after.id);
    return [{ before: mark && isSame(mark.after, before) ? mark.before : before, after }];
  });
}

export function markAiChanges(marks: AiMark[], before: Data, after: Data): AiMark[] {
  const nextIds = nextRepeatIds(before, after);
  const projects = marks.filter((m) => m.kind === "project");
  const tasks = marks.filter((m) => m.kind === "task");
  const fresh: AiMark[] = [
    ...marksOf(projects, before.projects, after.projects).map((m) => ({
      ...m,
      kind: "project" as const,
      isNextRepeat: false,
    })),
    ...marksOf(tasks, before.tasks, after.tasks).map((m) => ({
      ...m,
      kind: "task" as const,
      isNextRepeat: nextIds.has(m.after.id),
    })),
  ];
  const freshIds = new Set(fresh.map((m) => m.after.id));
  return [...marks.filter((m) => !freshIds.has(m.after.id)), ...fresh].filter((m) => !isSame(m.before, m.after));
}

function didTo({ before, after }: AiMark): AiChanged["did"] {
  if (isTrashed(after)) return "deleted";
  if (after.completedAt !== null && (before === null || before.completedAt === null)) return "completed";
  return before === null ? "added" : "edited";
}

const changedOf = (mark: AiMark): AiChanged => ({
  did: didTo(mark),
  kind: mark.kind,
  id: mark.after.id,
  name: nameOf(mark.after),
});

export const describeMarks = (marks: AiMark[]): AiChanged[] => marks.filter((m) => !m.isNextRepeat).map(changedOf);

export function aiReply(before: Data, after: Data, change: AiChange): (AiChanged & { version?: string })[] {
  const hasRead = change.kind === "add" || change.kind === "update";
  return markAiChanges([], before, after)
    .filter((m) => !m.isNextRepeat)
    .map((m) => ({ ...changedOf(m), ...(hasRead ? { version: memoOf(m.after, "start").version } : {}) }));
}

const currentOf = (data: Data, { kind, after }: AiMark): Task | Project | null =>
  (kind === "task" ? data.tasks : data.projects).find((x) => x.id === after.id) ?? null;

export const isReverted = (data: Data, marks: AiMark[]): boolean =>
  marks.every((m) => isSame(currentOf(data, m), m.before));

export function aiRevert(data: Data, marks: AiMark[]): { command: Command | null; kept: AiChanged[] } {
  const isUntouched = (m: AiMark) => isSame(currentOf(data, m), m.after);
  const tasks = marks.filter((m) => m.kind === "task").filter(isUntouched);
  const taskPlaces = new Map(tasks.map((m) => [m.after.id, m.before]));
  const isStillUsed = (projectId: string) =>
    data.tasks.some((t) => {
      const back = taskPlaces.get(t.id);
      return (back === undefined ? t : back)?.projectId === projectId;
    });
  const projects = marks
    .filter((m) => m.kind === "project")
    .filter((m) => isUntouched(m) && !(m.before === null && isStillUsed(m.after.id)));
  const reverted = new Set([...tasks, ...projects].map((m) => m.after.id));
  return {
    command:
      reverted.size === 0
        ? null
        : {
            type: "putBack",
            projects: projects.map((m) => ({ id: m.after.id, to: m.before })),
            tasks: tasks.map((m) => ({ id: m.after.id, to: m.before })),
          },
    kept: describeMarks(marks.filter((m) => !reverted.has(m.after.id) && !isSame(currentOf(data, m), m.before))),
  };
}

function nextRepeatIds(before: Data, after: Data): Set<string> {
  const now = new Map(after.tasks.map((t) => [t.id, t]));
  const old = new Set(before.tasks.map((t) => t.id));
  const added = after.tasks.filter((t) => !old.has(t.id) && t.recurrence !== null);
  const next = new Set<string>();
  for (const task of before.tasks) {
    if (task.recurrence === null || isDone(task) || now.get(task.id)?.completedAt == null) continue;
    const found = added.find((t) => !next.has(t.id) && t.title === task.title && t.projectId === task.projectId);
    if (found) next.add(found.id);
  }
  return next;
}
