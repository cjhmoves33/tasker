import { addISODays, dateOf, daysBetween, isISODate } from "./dates";
import { NO_PERIOD, isOneDay, movedPeriod, oneDay, periodFrom, periodProblem } from "./period";
import { makeRecurrence, nextStart } from "./recurrence";
import {
  type Scope,
  areaOf,
  isDone,
  isOpenArea,
  isOpenProject,
  isTrashed,
  isTrashedWith,
  isTrashedWithArea,
  quickAddSpec,
  restoredProjectOf,
} from "./scopes";
import {
  type Area,
  type Ctx,
  type Data,
  type ISODate,
  type LocalDateTime,
  PRIORITIES,
  type Period,
  type Priority,
  type Project,
  type Recurrence,
  type RecurrenceInput,
  type Tag,
  type Task,
} from "./types";

export type DomainErrorCode =
  | "name-required"
  | "title-required"
  | "due-required"
  | "invalid-date"
  | "start-after-due"
  | "not-found"
  | "not-allowed"
  | "project-completed"
  | "area-completed"
  | "invalid-priority"
  | "tag-exists"
  | "invalid-recurrence"
  | "recurrence-needs-date"
  | "task-completed"
  | "not-movable";

export class DomainError extends Error {
  constructor(readonly code: DomainErrorCode) {
    super(code);
    this.name = "DomainError";
  }
}

type PeriodKind = "area" | "project" | "task";
export type SchedulePlan = Period & { time: string | null; recurrence: RecurrenceInput | null };

export type Command =
  | { type: "area.create"; name: string }
  | ({ type: "project.create"; id?: string; name: string; areaId: string | null; memo?: string } & Period)
  | ({
      type: "task.create";
      id?: string;
      title: string;
      projectId: string | null;
      time: string | null;
      memo?: string;
    } & Period)
  | { type: "task.toggle"; id: string; done?: boolean }
  | { type: "project.complete"; id: string }
  | { type: "project.reopen"; id: string }
  | { type: "area.update"; id: string; patch: Partial<Pick<Area, "name" | "start" | "due" | "memo">> }
  | { type: "area.complete"; id: string }
  | { type: "area.reopen"; id: string }
  | { type: "area.delete"; id: string }
  | { type: "area.restore"; id: string }
  | { type: "area.purge"; id: string }
  | { type: "project.update"; id: string; patch: Partial<Pick<Project, "name" | "areaId" | "start" | "due" | "memo">> }
  | { type: "project.delete"; id: string }
  | { type: "project.restore"; id: string }
  | {
      type: "task.update";
      id: string;
      patch: Partial<Pick<Task, "title" | "projectId" | "start" | "due" | "time" | "memo" | "priority" | "tagIds">>;
    }
  | { type: "task.move"; id: string; date: ISODate; time: string | null; snapToSlotStart?: boolean }
  | { type: "period.move"; kind: PeriodKind; id: string; days: number }
  | { type: "task.delete"; id: string }
  | { type: "task.restore"; id: string }
  | { type: "task.purge"; id: string }
  | { type: "project.purge"; id: string }
  | { type: "trash.empty" }
  | { type: "task.tag"; id: string; name: string }
  | { type: "task.untag"; id: string; tagId: string }
  | { type: "tag.create"; name: string }
  | { type: "tag.rename"; id: string; name: string }
  | { type: "tag.delete"; id: string }
  | { type: "task.recur"; id: string; recurrence: RecurrenceInput | null }
  | { type: "task.schedule"; id: string; plan: SchedulePlan | null }
  | {
      type: "quickAdd";
      scope: Scope;
      title: string;
      start?: ISODate | null;
      due?: ISODate | null;
      time?: string | null;
      recurrence?: RecurrenceInput | null;
      tagIds?: string[];
    }
  | { type: "dayOff.add"; date: ISODate }
  | { type: "dayOff.remove"; date: ISODate }
  | { type: "dayOff.cancel"; date: ISODate }
  | { type: "batch"; commands: Command[] }
  | { type: "putBack"; areas: PlaceBack<Area>[]; projects: PlaceBack<Project>[]; tasks: PlaceBack<Task>[] };

type PlaceBack<T> = { id: string; to: T | null };

type TaskCreate = Extract<Command, { type: "task.create" }>;

function requireText(text: string, whenBlank: "name-required" | "title-required"): string {
  const trimmed = text.trim();
  if (!trimmed) throw new DomainError(whenBlank);
  return trimmed;
}
const requireName = (name: string) => requireText(name, "name-required");
const requireTitle = (title: string) => requireText(title, "title-required");

function requireDate(iso: string): void {
  if (!isISODate(iso)) throw new DomainError("invalid-date");
}

function requirePeriod(period: Period): void {
  const problem = periodProblem(period);
  if (problem) throw new DomainError(problem);
}

function requirePriority(priority: Priority): void {
  if (!PRIORITIES.includes(priority)) throw new DomainError("invalid-priority");
}

function requireArea(data: Data, areaId: string | null): void {
  if (areaId !== null) findLive(data.areas, areaId);
}

function requireOpenArea(data: Data, areaId: string | null): void {
  if (areaId !== null && !isOpenArea(findLive(data.areas, areaId))) throw new DomainError("area-completed");
}

export function apply(data: Data, command: Command, ctx: Ctx): Data {
  switch (command.type) {
    case "area.create": {
      const name = requireName(command.name);
      return { ...data, areas: [...data.areas, newArea(ctx, name)] };
    }
    case "project.create": {
      const name = requireName(command.name);
      requirePeriod(command);
      requireOpenArea(data, command.areaId);
      return {
        ...data,
        projects: [
          ...data.projects,
          {
            id: command.id ?? ctx.newId(),
            name,
            areaId: command.areaId,
            start: command.start,
            due: command.due,
            memo: command.memo ?? "",
            completedAt: null,
            createdAt: ctx.now,
            deletedAt: null,
            deletedWithArea: false,
          },
        ],
      };
    }
    case "task.create":
      return createTask(data, command, [], ctx).data;
    case "project.complete": {
      const project = findLive(data.projects, command.id);
      return completeProjects(data, (p) => p.id === project.id, ctx.now);
    }
    case "project.reopen": {
      const project = findLive(data.projects, command.id);
      const area = areaOf(data, project);
      const reopened = replaceProject(data, { ...project, completedAt: null });
      return area && !isOpenArea(area) ? replaceArea(reopened, { ...area, completedAt: null }) : reopened;
    }
    case "area.update": {
      const next = { ...findLive(data.areas, command.id), ...command.patch };
      next.name = requireName(next.name);
      requirePeriod(next);
      return replaceArea(data, next);
    }
    case "area.complete": {
      const area = findLive(data.areas, command.id);
      const completed = completeProjects(data, (p) => p.areaId === area.id, ctx.now);
      return replaceArea(completed, { ...area, completedAt: ctx.now });
    }
    case "area.reopen": {
      const area = findLive(data.areas, command.id);
      return replaceArea(data, { ...area, completedAt: null });
    }
    case "area.delete": {
      const area = findLive(data.areas, command.id);
      const trashed = trashProjects(data, (p) => p.areaId === area.id, { deletedWithArea: true }, ctx.now);
      return replaceArea(trashed, { ...area, deletedAt: ctx.now });
    }
    case "area.restore": {
      const area = findTrashed(data.areas, command.id);
      const restored = replaceArea(data, { ...area, deletedAt: null });
      return data.projects
        .filter((p) => isTrashedWithArea(p, area.id))
        .reduce((next, project) => restoreProject(next, project), restored);
    }
    case "project.update": {
      const current = findLive(data.projects, command.id);
      const next = { ...current, ...command.patch };
      next.name = requireName(next.name);
      requirePeriod(next);
      if (next.areaId !== current.areaId) requireOpenArea(data, next.areaId);
      else requireArea(data, next.areaId);
      return replaceProject(data, next);
    }
    case "project.delete": {
      const project = findLive(data.projects, command.id);
      return trashProjects(data, (p) => p.id === project.id, { deletedWithArea: false }, ctx.now);
    }
    case "project.restore":
      return restoreProject(data, findTrashed(data.projects, command.id));
    case "task.update": {
      const current = findLive(data.tasks, command.id);
      const next = { ...current, ...command.patch };
      next.title = requireTitle(next.title);
      if (next.projectId !== current.projectId) requireOpenProject(data, next.projectId);
      else requireProject(data, next.projectId);
      requirePeriod(next);
      if (next.start === null && next.recurrence !== null) throw new DomainError("recurrence-needs-date");
      requirePriority(next.priority);
      command.patch.tagIds?.forEach((tagId) => find(data.tags, tagId));
      return replaceTask(data, withTimeOnlyOnOneDay(next));
    }
    case "task.move": {
      const task = findLive(data.tasks, command.id);
      if (isDone(task)) throw new DomainError("not-movable");
      requireDate(command.date);
      const time = command.snapToSlotStart && command.time !== null ? timeSlotStart(command.time) : command.time;
      const hasOneDate = task.start === null || task.due === null;
      const period = time !== null && hasOneDate ? oneDay(command.date) : periodFrom(task, command.date);
      return replaceTask(data, withTimeOnlyOnOneDay({ ...task, ...period, time }));
    }
    case "period.move":
      return movePeriods(data, command.kind, command.id, command.days);
    case "task.delete": {
      const task = findLive(data.tasks, command.id);
      return replaceTask(data, { ...task, deletedAt: ctx.now, deletedWithProject: false });
    }
    case "task.restore": {
      const task = findTrashed(data.tasks, command.id);
      const project = restoredProjectOf(data, task);
      const restored: Task = { ...task, projectId: project?.id ?? null, deletedAt: null, deletedWithProject: false };
      if (project && project.completedAt !== null)
        return replaceTask(data, completed(restored, task.completedAt ?? project.completedAt));
      return replaceTask(data, restored);
    }
    case "task.purge": {
      const task = findTrashed(data.tasks, command.id);
      return removeFromTrash(data, (item) => item === task);
    }
    case "project.purge": {
      const project = findTrashed(data.projects, command.id);
      return removeFromTrash(data, (item) => item === project);
    }
    case "area.purge": {
      const area = findTrashed(data.areas, command.id);
      return removeFromTrash(data, (item) => item === area);
    }
    case "trash.empty":
      return removeFromTrash(data, () => true);
    case "quickAdd": {
      const { scope, title } = command;
      const spec = quickAddSpec(scope);
      if (!spec) throw new DomainError("not-allowed");
      if (spec.creates === "task") {
        const asked = { start: command.start ?? null, due: command.due ?? null };
        const period = scope.kind === "today" || scope.kind === "next7" ? startingToday(asked, ctx.today) : asked;
        const projectId = scope.kind === "project" ? scope.projectId : null;
        const scopeTagIds = scope.kind === "tag" ? [scope.tagId] : [];
        const tagIds = [...new Set([...scopeTagIds, ...(command.tagIds ?? [])])];
        tagIds.forEach((tagId) => find(data.tags, tagId));
        const created = createTask(data, { title, projectId, ...period, time: command.time ?? null }, tagIds, ctx);
        if (!command.recurrence) return created.data;
        return apply(created.data, { type: "task.recur", id: created.task.id, recurrence: command.recurrence }, ctx);
      }
      const areaId = scope.kind === "area" ? scope.areaId : null;
      const { start = null, due = null } = command;
      if (scope.kind === "deadlines" && due === null) throw new DomainError("due-required");
      return apply(data, { type: "project.create", name: title, areaId, start, due }, ctx);
    }
    case "task.tag": {
      const task = findLive(data.tasks, command.id);
      const name = requireTagName(command.name);
      const existing = tagNamed(data, name);
      const tag: Tag = existing ?? { id: ctx.newId(), name };
      if (task.tagIds.includes(tag.id)) return data;
      const tags = existing ? data.tags : [...data.tags, tag];
      return replaceTask({ ...data, tags }, { ...task, tagIds: [...task.tagIds, tag.id] });
    }
    case "task.untag": {
      const task = findLive(data.tasks, command.id);
      return replaceTask(data, withoutTag(task, command.tagId));
    }
    case "tag.create": {
      const name = requireTagName(command.name);
      if (tagNamed(data, name)) throw new DomainError("tag-exists");
      return { ...data, tags: [...data.tags, { id: ctx.newId(), name }] };
    }
    case "tag.rename": {
      const tag = find(data.tags, command.id);
      const name = requireTagName(command.name);
      if (tagNamed(data, name, tag.id)) throw new DomainError("tag-exists");
      return { ...data, tags: data.tags.map((t) => (t.id === tag.id ? { ...t, name } : t)) };
    }
    case "tag.delete": {
      const tag = find(data.tags, command.id);
      return {
        ...data,
        tags: data.tags.filter((t) => t.id !== tag.id),
        tasks: data.tasks.map((t) => (t.tagIds.includes(tag.id) ? withoutTag(t, tag.id) : t)),
      };
    }
    case "task.recur": {
      const task = findLive(data.tasks, command.id);
      return replaceTask(data, withRecurrence(data, task, command.recurrence));
    }
    case "task.schedule": {
      const task = findLive(data.tasks, command.id);
      const { start, due, time, recurrence } = command.plan ?? { ...NO_PERIOD, time: null, recurrence: null };
      requirePeriod({ start, due });
      const planned = withTimeOnlyOnOneDay({ ...task, start, due, time, recurrence: null });
      return replaceTask(data, withRecurrence(data, planned, recurrence));
    }
    case "dayOff.add":
    case "dayOff.remove":
    case "dayOff.cancel": {
      requireDate(command.date);
      const { date } = command;
      const { added, removed } = data.daysOff;
      const shouldBeAdded = command.type === "dayOff.add";
      const shouldBeRemoved = command.type === "dayOff.remove";
      if (added.includes(date) === shouldBeAdded && removed.includes(date) === shouldBeRemoved) return data;
      const place = (dates: ISODate[], has: boolean) =>
        has ? [...new Set([...dates, date])].sort() : dates.filter((d) => d !== date);
      return { ...data, daysOff: { added: place(added, shouldBeAdded), removed: place(removed, shouldBeRemoved) } };
    }
    case "task.toggle": {
      const task = findLive(data.tasks, command.id);
      if (command.done === isDone(task)) return data;
      if (isDone(task)) return replaceTask(data, { ...task, completedAt: null });
      const checked = replaceTask(data, completed(task, ctx.now));
      const { recurrence, start } = task;
      return recurrence && start !== null ? repeatNext(checked, task, recurrence, start, ctx) : checked;
    }
    case "batch":
      return command.commands.reduce((d, c) => apply(d, c, ctx), data);
    case "putBack": {
      const withAreas = { ...data, areas: placedBack(data.areas, command.areas, (a) => a) };
      const projects = placedBack(data.projects, command.projects, (p) => ({
        ...p,
        areaId: areaOf(withAreas, p)?.id ?? null,
      }));
      const withProjects = reopenAreasOfOpenProjects({ ...withAreas, projects });
      const tasks = placedBack(data.tasks, command.tasks, (t) => ({
        ...t,
        projectId: restoredProjectOf(withProjects, t)?.id ?? null,
        tagIds: t.tagIds.filter((tagId) => data.tags.some((tag) => tag.id === tagId)),
      }));
      return { ...withProjects, tasks };
    }
  }
}

function reopenAreasOfOpenProjects(data: Data): Data {
  const used = new Set(data.projects.filter((p) => isOpenProject(p) && !isTrashed(p)).map((p) => p.areaId));
  return {
    ...data,
    areas: data.areas.map((a) => (used.has(a.id) && !isOpenArea(a) ? { ...a, completedAt: null } : a)),
  };
}

function placedBack<T extends { id: string }>(items: T[], places: PlaceBack<T>[], fit: (item: T) => T): T[] {
  const back = new Map(places.map(({ id, to }) => [id, to]));
  return items.flatMap((item) => {
    const to = back.get(item.id);
    if (to === undefined) return [item];
    return to === null ? [] : [fit(to)];
  });
}

function find<T extends { id: string }>(items: T[], id: string): T {
  const item = items.find((x) => x.id === id);
  if (!item) throw new DomainError("not-found");
  return item;
}

type Trashable = Area | Project | Task;

function findLive<T extends Trashable>(items: T[], id: string): T {
  const item = find(items, id);
  if (isTrashed(item)) throw new DomainError("not-found");
  return item;
}

function findTrashed<T extends Trashable>(items: T[], id: string): T {
  const item = find(items, id);
  if (!isTrashed(item)) throw new DomainError("not-found");
  return item;
}

function requireProject(data: Data, projectId: string | null): void {
  if (projectId !== null) findLive(data.projects, projectId);
}

function openProjectBlockedBy(data: Data, projectId: string | null): DomainErrorCode | null {
  if (projectId === null) return null;
  const project = data.projects.find((p) => p.id === projectId);
  if (!project || isTrashed(project)) return "not-found";
  return isOpenProject(project) ? null : "project-completed";
}

function requireOpenProject(data: Data, projectId: string | null): void {
  const blocked = openProjectBlockedBy(data, projectId);
  if (blocked) throw new DomainError(blocked);
}

export function recurBlockedBy(data: Data, task: Task): DomainErrorCode | null {
  if (isDone(task)) return "task-completed";
  if (task.start === null) return "recurrence-needs-date";
  return openProjectBlockedBy(data, task.projectId);
}

function withRecurrence(data: Data, task: Task, input: RecurrenceInput | null): Task {
  if (input === null) return { ...task, recurrence: null };
  const blocked = recurBlockedBy(data, task);
  if (blocked || task.start === null) throw new DomainError(blocked ?? "recurrence-needs-date");
  if (input.until !== null) requireDate(input.until);
  const recurrence = makeRecurrence(input, task.start, task.recurrence);
  if (!recurrence) throw new DomainError("invalid-recurrence");
  return { ...task, recurrence };
}

export const TIME_SLOT_MINUTES = 30;

function timeSlotStart(time: string): string {
  const [hours, minutes] = time.split(":");
  const start = Math.floor(Number(minutes) / TIME_SLOT_MINUTES) * TIME_SLOT_MINUTES;
  return `${hours}:${String(start).padStart(2, "0")}`;
}

function requireTagName(name: string): string {
  return requireName(name.trim().replace(/^#+/, ""));
}

export const isSameTagName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

const tagNamed = (data: Data, name: string, exceptId?: string): Tag | undefined =>
  data.tags.find((t) => t.id !== exceptId && isSameTagName(t.name, name));

const withoutTag = (task: Task, tagId: string): Task => ({ ...task, tagIds: task.tagIds.filter((id) => id !== tagId) });

const withTimeOnlyOnOneDay = (task: Task): Task => (isOneDay(task) ? task : { ...task, time: null });

function startingToday(period: Period, today: ISODate): Period {
  if (period.start !== null) return period;
  if (period.due === null) return oneDay(today);
  return { start: period.due < today ? null : today, due: period.due };
}

const newArea = (ctx: Ctx, name: string): Area => ({
  id: ctx.newId(),
  name,
  ...NO_PERIOD,
  memo: "",
  completedAt: null,
  createdAt: ctx.now,
  deletedAt: null,
});

function newTask(ctx: Ctx, fields: Pick<Task, "title" | "projectId" | keyof Period> & Partial<Task>): Task {
  const { id = ctx.newId(), ...rest } = fields;
  return {
    id,
    time: null,
    memo: "",
    completedAt: null,
    createdAt: ctx.now,
    priority: "none",
    tagIds: [],
    recurrence: null,
    deletedAt: null,
    deletedWithProject: false,
    ...rest,
  };
}

function createTask(
  data: Data,
  fields: Omit<TaskCreate, "type">,
  tagIds: string[],
  ctx: Ctx,
): { data: Data; task: Task } {
  const title = requireTitle(fields.title);
  requireOpenProject(data, fields.projectId);
  const { id, projectId, start, due, time, memo = "" } = fields;
  requirePeriod({ start, due });
  const task = withTimeOnlyOnOneDay(newTask(ctx, { id, title, projectId, start, due, time, memo, tagIds }));
  return { data: { ...data, tasks: [...data.tasks, task] }, task };
}

const completed = (t: Task, at: LocalDateTime): Task => ({ ...t, completedAt: at, recurrence: null });

function completeProjects(data: Data, isChosen: (p: Project) => boolean, at: LocalDateTime): Data {
  const chosen = new Set(data.projects.filter((p) => !isTrashed(p) && isChosen(p)).map((p) => p.id));
  return {
    ...data,
    projects: data.projects.map((p) => (chosen.has(p.id) && isOpenProject(p) ? { ...p, completedAt: at } : p)),
    tasks: data.tasks.map((t) =>
      t.projectId !== null && chosen.has(t.projectId) && !isDone(t) && !isTrashed(t) ? completed(t, at) : t,
    ),
  };
}

function trashProjects(
  data: Data,
  isChosen: (p: Project) => boolean,
  mark: Pick<Project, "deletedWithArea">,
  at: LocalDateTime,
): Data {
  const chosen = new Set(data.projects.filter((p) => !isTrashed(p) && isChosen(p)).map((p) => p.id));
  return {
    ...data,
    projects: data.projects.map((p) => (chosen.has(p.id) ? { ...p, ...mark, deletedAt: at } : p)),
    tasks: data.tasks.map((t) =>
      t.projectId !== null && chosen.has(t.projectId) && !isTrashed(t)
        ? { ...t, deletedAt: at, deletedWithProject: true }
        : t,
    ),
  };
}

function restoreProject(data: Data, project: Project): Data {
  const area = areaOf(data, project);
  const restored = {
    ...replaceProject(data, { ...project, areaId: area?.id ?? null, deletedAt: null, deletedWithArea: false }),
    tasks: data.tasks.map((t) =>
      isTrashedWith(t, project.id) ? { ...t, deletedAt: null, deletedWithProject: false } : t,
    ),
  };
  return area && area.completedAt !== null && isOpenProject(project)
    ? completeProjects(restored, (p) => p.id === project.id, area.completedAt)
    : restored;
}

function movePeriods(data: Data, kind: PeriodKind, id: string, days: number): Data {
  const moved = <T extends Period>(item: T): T => ({ ...item, ...movedPeriod(item, days) });
  if (kind === "task") {
    const task = findLive(data.tasks, id);
    if (isDone(task)) throw new DomainError("not-movable");
    return replaceTask(data, moved(task));
  }
  const container = findLive(kind === "area" ? data.areas : data.projects, id);
  if (container.completedAt !== null) throw new DomainError("not-movable");
  const isInside = (p: Project) => (kind === "area" ? p.areaId === id : p.id === id);
  const projects = new Set(
    data.projects.filter((p) => isInside(p) && isOpenProject(p) && !isTrashed(p)).map((p) => p.id),
  );
  return {
    ...data,
    areas: kind === "area" ? data.areas.map((a) => (a.id === id ? moved(a) : a)) : data.areas,
    projects: data.projects.map((p) => (projects.has(p.id) ? moved(p) : p)),
    tasks: data.tasks.map((t) =>
      t.projectId !== null && projects.has(t.projectId) && !isDone(t) && !isTrashed(t) ? moved(t) : t,
    ),
  };
}

function repeatNext(data: Data, task: Task, rule: Recurrence, start: ISODate, ctx: Ctx): Data {
  const nextDate = nextStart(rule, start, ctx.today);
  if (nextDate === null) return data;
  const { title, projectId, time, memo, priority, tagIds } = task;
  const next = newTask(ctx, {
    title,
    projectId,
    ...movedPeriod(task, daysBetween(start, nextDate)),
    time,
    memo: uncheckBoxes(memo),
    priority,
    tagIds,
    recurrence: rule,
  });
  return { ...data, tasks: [...data.tasks, next] };
}

function uncheckBoxes(memo: string): string {
  return memo.replace(/^([ \t]*[-*+][ \t]+)\[[xX]\]/gm, "$1[ ]");
}

export const TRASH_KEEP_DAYS = 30;

export function purgeExpired(data: Data, today: ISODate): Data {
  const isExpired = (item: Trashable) => isTrashed(item) && addISODays(dateOf(item.deletedAt), TRASH_KEEP_DAYS) < today;
  return removeFromTrash(data, isExpired);
}

function removeFromTrash(data: Data, isGone: (item: Trashable) => boolean): Data {
  const ids = (items: Trashable[]) => new Set(items.filter((x) => isTrashed(x) && isGone(x)).map((x) => x.id));
  return removeItems(data, { areas: ids(data.areas), projects: ids(data.projects), tasks: ids(data.tasks) });
}

export type Gone = Record<"areas" | "projects" | "tasks", ReadonlySet<string>>;

export function removeItems(data: Data, gone: Gone): Data {
  const areas = new Set(data.areas.filter((a) => gone.areas.has(a.id)).map((a) => a.id));
  const isGoneProject = (p: Project) =>
    gone.projects.has(p.id) || (p.areaId !== null && areas.has(p.areaId) && isTrashedWithArea(p, p.areaId));
  const projects = new Set(data.projects.filter(isGoneProject).map((p) => p.id));
  const isGoneTask = (t: Task) =>
    gone.tasks.has(t.id) || (t.projectId !== null && projects.has(t.projectId) && isTrashedWith(t, t.projectId));
  if (areas.size === 0 && projects.size === 0 && !data.tasks.some(isGoneTask)) return data;
  return {
    ...data,
    areas: data.areas.filter((a) => !areas.has(a.id)),
    projects: data.projects
      .filter((p) => !projects.has(p.id))
      .map((p) => (p.areaId !== null && areas.has(p.areaId) ? { ...p, areaId: null } : p)),
    tasks: data.tasks
      .filter((t) => !isGoneTask(t))
      .map((t) => (t.projectId !== null && projects.has(t.projectId) ? { ...t, projectId: null } : t)),
  };
}

const replaceArea = (data: Data, area: Area): Data => ({
  ...data,
  areas: data.areas.map((a) => (a.id === area.id ? area : a)),
});
const replaceProject = (data: Data, project: Project): Data => ({
  ...data,
  projects: data.projects.map((p) => (p.id === project.id ? project : p)),
});
const replaceTask = (data: Data, task: Task): Data => ({
  ...data,
  tasks: data.tasks.map((t) => (t.id === task.id ? task : t)),
});
