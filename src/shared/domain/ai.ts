import { type Command, DomainError, type DomainErrorCode, apply } from "./apply";
import { weekdayOf } from "./dates";
import { search } from "./queries";
import { remaining } from "./remaining";
import {
  type DetailRef,
  type Row,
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

export type AiProblem = DomainErrorCode | "changed-since-read" | "memo-partly-read" | "time-needs-date" | "unknown-tag";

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

export function aiFind(data: Data, asked: AiSearch, today: ISODate, holidays: HolidayList): AiFound {
  const { text = "", skip = 0 } = asked;
  const scope = asked.scope ?? (text ? null : ({ kind: "today" } as const));
  if (scope && resolveScope(data, scope) !== scope) throw new AiRejection("not-found", scopeId(scope));
  const inScope = scope ? scopeView(data, scope, today, holidays).groups.flatMap((g) => g.rows) : null;
  const hits = text ? search(data, text, today, holidays) : null;
  const scopeIds = inScope && new Set(inScope.map((r) => r.id));
  const isInScope = (r: Row) =>
    !scopeIds || scopeIds.has(r.id) || (r.kind === "task" && r.project !== null && scopeIds.has(r.project.id));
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

function newTaskCommands(data: Data, task: AiNewTask, id: string): Command[] {
  const { title, projectId = null, scheduled = null, time = null, memo, priority, recurrence, tagIds = [] } = task;
  if (time !== null && scheduled === null) throw new AiRejection("time-needs-date", title);
  requireTags(data, tagIds, title);
  return [
    { type: "task.create", id, title, projectId, scheduled, time, memo },
    { type: "task.update", id, patch: given({ priority, tagIds: [...new Set(tagIds)] }) },
    ...(recurrence ? [{ type: "task.recur", id, recurrence } as const] : []),
  ];
}

function newProjectCommand({ name, due, start = null, areaId = null, memo }: AiNewProject, id: string): Command {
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

function projectEditCommand(project: Project, edit: AiProjectEdit): Command {
  const { id, name, areaId, start, due } = edit;
  requireFresh(project, edit.version, edit.memo);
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
  const addTask = (task: AiNewTask) => add(task.title, newTaskCommands(draft, task, ctx.newId()));

  switch (change.kind) {
    case "add":
      for (const project of change.projects ?? []) {
        const projectId = ctx.newId();
        add(project.name, [newProjectCommand(project, projectId)]);
        for (const task of project.tasks ?? []) addTask({ ...task, projectId });
      }
      change.tasks?.forEach(addTask);
      break;
    case "update":
      for (const edit of change.projects ?? []) {
        const project = live(draft.projects, edit.id);
        add(project.name, [projectEditCommand(project, edit)]);
      }
      for (const edit of change.tasks ?? []) {
        const task = live(draft.tasks, edit.id);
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

export type AiChanged = Named & {
  did: "added" | "edited" | "completed" | "deleted";
  kind: DetailRef["kind"];
  version: string;
};

function didTo(before: Task | Project | undefined, after: Task | Project): AiChanged["did"] | null {
  if (before === after) return null;
  if (!before) return "added";
  if (isTrashed(after) && !isTrashed(before)) return "deleted";
  if (after.completedAt !== null && before.completedAt === null) return "completed";
  return contentHash(before) === contentHash(after) ? null : "edited";
}

export function aiChanges(before: Data, after: Data): AiChanged[] {
  const changesIn = (kind: DetailRef["kind"], was: (Task | Project)[], now: (Task | Project)[]): AiChanged[] => {
    const old = new Map(was.map((x) => [x.id, x]));
    return now.flatMap((x) => {
      const did = didTo(old.get(x.id), x);
      return did ? [{ did, kind, id: x.id, name: nameOf(x), version: memoOf(x, "start").version }] : [];
    });
  };
  const nextIds = nextRepeatIds(before, after);
  return [
    ...changesIn("project", before.projects, after.projects),
    ...changesIn("task", before.tasks, after.tasks).filter((c) => !nextIds.has(c.id)),
  ];
}

export const aiTouches = (data: Data, command: Command, ctx: Ctx, { kind, id }: DetailRef): boolean =>
  aiChanges(data, apply(data, command, ctx)).some((c) => c.kind === kind && c.id === id);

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
