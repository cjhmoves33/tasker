import { differenceInCalendarDays, parseISO } from "date-fns";
import { addISODays, dateOf, isISODate } from "./dates";
import { makeRecurrence, nextScheduled } from "./recurrence";
import {
  type Scope,
  areaOf,
  isDone,
  isMovableProject,
  isMovableTask,
  isOpenProject,
  isTrashed,
  isTrashedWith,
  quickAddSpec,
  restoredProjectOf,
} from "./scopes";
import {
  type Ctx,
  type Data,
  type ISODate,
  type LocalDateTime,
  PRIORITIES,
  type Priority,
  type Project,
  type Recurrence,
  type RecurrenceInput,
  type Tag,
  type Task,
} from "./types";

export type DomainErrorCode =
  | "name-required"
  | "due-required"
  | "invalid-date"
  | "start-after-due"
  | "not-found"
  | "not-allowed"
  | "project-completed"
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

export type Command =
  | { type: "area.create"; name: string }
  | {
      type: "project.create";
      name: string;
      areaId: string | null;
      start: ISODate | null;
      due: ISODate | null;
      memo?: string;
    }
  | {
      type: "task.create";
      title: string;
      projectId: string | null;
      scheduled: ISODate | null;
      time: string | null;
      memo?: string;
    }
  /** 할 일 체크를 켜고 끈다. done을 주면 그 상태로 맞추고, 이미 그 상태면 데이터를 그대로 돌려준다 */
  | { type: "task.toggle"; id: string; done?: boolean }
  | { type: "project.complete"; id: string }
  | { type: "project.reopen"; id: string }
  | { type: "area.rename"; id: string; name: string }
  | { type: "area.delete"; id: string }
  | { type: "project.update"; id: string; patch: Partial<Pick<Project, "name" | "areaId" | "start" | "due" | "memo">> }
  /** 마감을 due로 옮기고, 시작일이 있으면 같은 날수만큼 옮긴다 */
  | { type: "project.move"; id: string; due: ISODate }
  /** 휴지통으로 보낸다. 그때 휴지통 밖에 있던 소속 할 일도 함께 간다 */
  | { type: "project.delete"; id: string }
  /** 휴지통에서 꺼낸다. 함께 지운 할 일도 돌아온다 */
  | { type: "project.restore"; id: string }
  | {
      type: "task.update";
      id: string;
      patch: Partial<Pick<Task, "title" | "projectId" | "scheduled" | "time" | "memo" | "priority">>;
    }
  /** inTimeSlot: 주·일 뷰의 시간 칸에 놓았다. 시각을 그 시각이 든 30분 칸의 시작으로 맞춘다(09:45 → 09:30) */
  | { type: "task.move"; id: string; scheduled: ISODate; time: string | null; inTimeSlot?: boolean }
  /** 휴지통으로 보낸다 */
  | { type: "task.delete"; id: string }
  /** 휴지통에서 꺼내 원래 업무로 돌린다. 그 업무가 휴지통에 있거나 없으면 기본함으로 간다 */
  | { type: "task.restore"; id: string }
  /** 휴지통의 할 일을 영구 삭제한다 */
  | { type: "task.purge"; id: string }
  /** 휴지통의 업무를 영구 삭제한다. 함께 지운 할 일도 영구 삭제된다 */
  | { type: "project.purge"; id: string }
  | { type: "trash.empty" }
  /** 이름으로 태그를 붙인다. 같은 이름(대소문자 무시)의 태그가 없으면 새로 만든다 */
  | { type: "task.tag"; id: string; name: string }
  | { type: "task.untag"; id: string; tagId: string }
  /** 붙은 할 일 모두에 반영된다. 다른 태그와 같은 이름(대소문자 무시)은 거부한다 */
  | { type: "tag.rename"; id: string; name: string }
  /** 태그만 지운다. 붙어 있던 할 일은 남고 태그만 떨어진다 */
  | { type: "tag.delete"; id: string }
  /** 반복 규칙을 정하거나 고친다. null이면 없앤다 */
  | { type: "task.recur"; id: string; recurrence: RecurrenceInput | null }
  /**
   * 범위에 맞는 것을 만든다. 업무를 만드는 범위면 due가 필요하다.
   * 할 일을 만드는 범위는 빠른 추가 문장 해석 결과(parseQuickAdd)의 예정일·시각·반복을 함께 받는다.
   * 받은 예정일이 없으면 범위의 기본값이다.
   * 업무를 만드는 범위는 due만 쓴다. 업무에는 예정일·시각·반복이 없다.
   */
  | {
      type: "quickAdd";
      scope: Scope;
      title: string;
      due?: ISODate | null;
      scheduled?: ISODate | null;
      time?: string | null;
      recurrence?: RecurrenceInput | null;
    }
  /** 날짜를 쉬는 날로 직접 더한다(회사 휴무, 연차). 쉬는 날에서 뺀 날이었으면 그 표시를 지운다 */
  | { type: "dayOff.add"; date: ISODate }
  /** 날짜를 쉬는 날에서 직접 뺀다(공휴일이지만 출근하는 날). 직접 더한 날이었으면 그 표시를 지운다 */
  | { type: "dayOff.remove"; date: ISODate }
  /** 직접 더하거나 뺀 것을 취소한다. 그 날은 공휴일 목록 그대로가 된다 */
  | { type: "dayOff.cancel"; date: ISODate };

type TaskCreate = Extract<Command, { type: "task.create" }>;

function requireName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) throw new DomainError("name-required");
  return trimmed;
}

function requireDate(iso: string): void {
  if (!isISODate(iso)) throw new DomainError("invalid-date");
}

export type Period = Pick<Project, "start" | "due">;

/** 업무 기간이 규칙에 맞지 않는 이유. 맞으면 null이다: 마감이 있어야 하고, 날짜는 달력에 있어야 하고, 시작일은 마감보다 늦을 수 없다. */
export function periodProblem(start: ISODate | null, due: ISODate | null): DomainErrorCode | null {
  if (!due) return "due-required";
  if (!isISODate(due) || (start !== null && !isISODate(start))) return "invalid-date";
  return start !== null && start > due ? "start-after-due" : null;
}

function requirePeriod(start: ISODate | null, due: ISODate | null): asserts due is ISODate {
  const problem = periodProblem(start, due);
  if (problem) throw new DomainError(problem);
}

/** 기간을 마감이 due가 되게 통째로 옮긴다. 시작일이 있으면 같은 날수만큼 옮긴다(없으면 마감만). */
export function shiftedPeriod(period: Period, due: ISODate): Period {
  const days = differenceInCalendarDays(parseISO(due), parseISO(period.due));
  return { start: period.start === null ? null : addISODays(period.start, days), due };
}

function requirePriority(priority: Priority): void {
  if (!PRIORITIES.includes(priority)) throw new DomainError("invalid-priority");
}

function requireArea(data: Data, areaId: string | null): void {
  if (areaId !== null && !data.areas.some((a) => a.id === areaId)) throw new DomainError("not-found");
}

/** 명령 하나를 적용한 새 Data를 돌려준다. 모든 변경은 여기로만 들어온다. */
export function apply(data: Data, command: Command, ctx: Ctx): Data {
  switch (command.type) {
    case "area.create": {
      const name = requireName(command.name);
      return { ...data, areas: [...data.areas, { id: ctx.newId(), name, createdAt: ctx.now }] };
    }
    case "project.create": {
      const name = requireName(command.name);
      requirePeriod(command.start, command.due);
      requireArea(data, command.areaId);
      return {
        ...data,
        projects: [
          ...data.projects,
          {
            id: ctx.newId(),
            name,
            areaId: command.areaId,
            start: command.start,
            due: command.due,
            memo: command.memo ?? "",
            completedAt: null,
            createdAt: ctx.now,
            deletedAt: null,
          },
        ],
      };
    }
    case "task.create":
      return createTask(data, command, [], ctx).data;
    case "project.complete": {
      const project = findLive(data.projects, command.id);
      return {
        ...replaceProject(data, { ...project, completedAt: ctx.now }),
        tasks: data.tasks.map((t) =>
          t.projectId === project.id && !isDone(t) && !isTrashed(t) ? completed(t, ctx.now) : t,
        ),
      };
    }
    case "project.reopen": {
      const project = findLive(data.projects, command.id);
      return replaceProject(data, { ...project, completedAt: null });
    }
    case "area.rename": {
      const area = find(data.areas, command.id);
      const name = requireName(command.name);
      return { ...data, areas: data.areas.map((a) => (a.id === area.id ? { ...a, name } : a)) };
    }
    case "area.delete": {
      const area = find(data.areas, command.id);
      return {
        ...data,
        areas: data.areas.filter((a) => a.id !== area.id),
        projects: data.projects.map((p) => (p.areaId === area.id ? { ...p, areaId: null } : p)),
      };
    }
    case "project.update": {
      const next = { ...findLive(data.projects, command.id), ...command.patch };
      next.name = requireName(next.name);
      requirePeriod(next.start, next.due);
      requireArea(data, next.areaId);
      return replaceProject(data, next);
    }
    case "project.move": {
      const project = findLive(data.projects, command.id);
      if (!isMovableProject(project)) throw new DomainError("not-movable");
      requireDate(command.due);
      return replaceProject(data, { ...project, ...shiftedPeriod(project, command.due) });
    }
    case "project.delete": {
      const project = findLive(data.projects, command.id);
      return {
        ...replaceProject(data, { ...project, deletedAt: ctx.now }),
        tasks: data.tasks.map((t) =>
          t.projectId === project.id && !isTrashed(t) ? { ...t, deletedAt: ctx.now, deletedWithProject: true } : t,
        ),
      };
    }
    case "project.restore": {
      const project = findTrashed(data.projects, command.id);
      return {
        ...replaceProject(data, { ...project, areaId: areaOf(data, project)?.id ?? null, deletedAt: null }),
        tasks: data.tasks.map((t) =>
          isTrashedWith(t, project.id) ? { ...t, deletedAt: null, deletedWithProject: false } : t,
        ),
      };
    }
    case "task.update": {
      const current = findLive(data.tasks, command.id);
      const next = { ...current, ...command.patch };
      next.title = requireName(next.title);
      if (next.projectId !== current.projectId) requireOpenProject(data, next.projectId);
      else requireProject(data, next.projectId);
      if (next.scheduled !== null) requireDate(next.scheduled);
      if (next.scheduled === null) next.time = null;
      if (next.scheduled === null && next.recurrence !== null) throw new DomainError("recurrence-needs-date");
      requirePriority(next.priority);
      return replaceTask(data, next);
    }
    case "task.move": {
      const task = findLive(data.tasks, command.id);
      if (!isMovableTask(task)) throw new DomainError("not-movable");
      requireDate(command.scheduled);
      const time = command.inTimeSlot && command.time !== null ? timeSlotStart(command.time) : command.time;
      return replaceTask(data, { ...task, scheduled: command.scheduled, time });
    }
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
    case "trash.empty":
      return removeFromTrash(data, () => true);
    case "quickAdd": {
      const { scope, title } = command;
      const spec = quickAddSpec(scope);
      if (!spec) throw new DomainError("not-allowed");
      if (spec.creates === "task") {
        const scheduled = command.scheduled ?? (scope.kind === "today" || scope.kind === "next7" ? ctx.today : null);
        const projectId = scope.kind === "project" ? scope.projectId : null;
        const tagIds = scope.kind === "tag" ? [find(data.tags, scope.tagId).id] : [];
        const created = createTask(data, { title, projectId, scheduled, time: command.time ?? null }, tagIds, ctx);
        if (!command.recurrence) return created.data;
        return apply(created.data, { type: "task.recur", id: created.task.id, recurrence: command.recurrence }, ctx);
      }
      const areaId = scope.kind === "area" ? scope.areaId : null;
      return apply(data, { type: "project.create", name: title, areaId, start: null, due: command.due ?? null }, ctx);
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
      if (command.recurrence === null) return replaceTask(data, { ...task, recurrence: null });
      const blocked = recurBlockedBy(data, task);
      const { scheduled } = task;
      if (blocked || scheduled === null) throw new DomainError(blocked ?? "recurrence-needs-date");
      if (command.recurrence.until !== null) requireDate(command.recurrence.until);
      const recurrence = makeRecurrence(command.recurrence, scheduled, task.recurrence);
      if (!recurrence) throw new DomainError("invalid-recurrence");
      return replaceTask(data, { ...task, recurrence });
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
      const { recurrence, scheduled } = task;
      return recurrence && scheduled !== null ? repeatNext(checked, task, recurrence, scheduled, ctx) : checked;
    }
  }
}

function find<T extends { id: string }>(items: T[], id: string): T {
  const item = items.find((x) => x.id === id);
  if (!item) throw new DomainError("not-found");
  return item;
}

function findLive<T extends Task | Project>(items: T[], id: string): T {
  const item = find(items, id);
  if (isTrashed(item)) throw new DomainError("not-found");
  return item;
}

function findTrashed<T extends Task | Project>(items: T[], id: string): T {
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

/** 반복 규칙을 정할 수 없는 이유. 정할 수 있으면 null이다. */
export function recurBlockedBy(data: Data, task: Task): DomainErrorCode | null {
  if (isDone(task)) return "task-completed";
  if (task.scheduled === null) return "recurrence-needs-date";
  return openProjectBlockedBy(data, task.projectId);
}

/** 캘린더 주·일 뷰의 시간 칸 길이(분) */
export const TIME_SLOT_MINUTES = 30;

function timeSlotStart(time: string): string {
  const [hours, minutes] = time.split(":");
  const start = Math.floor(Number(minutes) / TIME_SLOT_MINUTES) * TIME_SLOT_MINUTES;
  return `${hours}:${String(start).padStart(2, "0")}`;
}

function requireTagName(name: string): string {
  return requireName(name.trim().replace(/^#+/, ""));
}

const tagNamed = (data: Data, name: string, exceptId?: string): Tag | undefined =>
  data.tags.find((t) => t.id !== exceptId && t.name.toLowerCase() === name.toLowerCase());

const withoutTag = (task: Task, tagId: string): Task => ({ ...task, tagIds: task.tagIds.filter((id) => id !== tagId) });

function newTask(ctx: Ctx, fields: Pick<Task, "title" | "projectId" | "scheduled"> & Partial<Task>): Task {
  return {
    id: ctx.newId(),
    time: null,
    memo: "",
    completedAt: null,
    createdAt: ctx.now,
    priority: "none",
    tagIds: [],
    recurrence: null,
    deletedAt: null,
    deletedWithProject: false,
    ...fields,
  };
}

function createTask(
  data: Data,
  fields: Omit<TaskCreate, "type">,
  tagIds: string[],
  ctx: Ctx,
): { data: Data; task: Task } {
  const title = requireName(fields.title);
  requireOpenProject(data, fields.projectId);
  if (fields.scheduled !== null) requireDate(fields.scheduled);
  const task = newTask(ctx, {
    title,
    projectId: fields.projectId,
    scheduled: fields.scheduled,
    time: fields.scheduled ? fields.time : null,
    memo: fields.memo ?? "",
    tagIds,
  });
  return { data: { ...data, tasks: [...data.tasks, task] }, task };
}

const completed = (t: Task, at: LocalDateTime): Task => ({ ...t, completedAt: at, recurrence: null });

function repeatNext(data: Data, task: Task, rule: Recurrence, scheduled: ISODate, ctx: Ctx): Data {
  const nextDate = nextScheduled(rule, scheduled, ctx.today);
  if (nextDate === null) return data;
  const { title, projectId, time, memo, priority, tagIds } = task;
  const next = newTask(ctx, {
    title,
    projectId,
    scheduled: nextDate,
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

/** 정리할 것이 없으면 data를 그대로 돌려준다. */
export function purgeExpired(data: Data, today: ISODate): Data {
  const isExpired = (item: Task | Project) =>
    isTrashed(item) && addISODays(dateOf(item.deletedAt), TRASH_KEEP_DAYS) < today;
  return removeFromTrash(data, isExpired);
}

function removeFromTrash(data: Data, isGone: (item: Task | Project) => boolean): Data {
  const ids = (items: (Task | Project)[]) => new Set(items.filter((x) => isTrashed(x) && isGone(x)).map((x) => x.id));
  return removeItems(data, ids(data.projects), ids(data.tasks));
}

/** 없앨 것이 없으면 data를 그대로 돌려준다. */
export function removeItems(data: Data, projectIds: ReadonlySet<string>, taskIds: ReadonlySet<string>): Data {
  const gone = new Set(data.projects.filter((p) => projectIds.has(p.id)).map((p) => p.id));
  const isGoneTask = (t: Task) =>
    taskIds.has(t.id) || (t.projectId !== null && gone.has(t.projectId) && isTrashedWith(t, t.projectId));
  if (gone.size === 0 && !data.tasks.some(isGoneTask)) return data;
  return {
    ...data,
    projects: data.projects.filter((p) => !gone.has(p.id)),
    tasks: data.tasks
      .filter((t) => !isGoneTask(t))
      .map((t) => (t.projectId !== null && gone.has(t.projectId) ? { ...t, projectId: null } : t)),
  };
}

const replaceProject = (data: Data, project: Project): Data => ({
  ...data,
  projects: data.projects.map((p) => (p.id === project.id ? project : p)),
});
const replaceTask = (data: Data, task: Task): Data => ({
  ...data,
  tasks: data.tasks.map((t) => (t.id === task.id ? task : t)),
});
