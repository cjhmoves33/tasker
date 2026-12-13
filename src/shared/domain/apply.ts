import { differenceInCalendarDays, parseISO } from "date-fns";
import { addISODays, dateOf, isISODate } from "./dates";
import { makeRecurrence, nextScheduled } from "./recurrence";
import {
  type Scope,
  isDone,
  isMovableProject,
  isMovableTask,
  isOpenProject,
  isTrashed,
  isTrashedWith,
  quickAddSpec,
  restoredAreaOf,
  restoredProjectOf,
} from "./scopes";
import {
  type Ctx,
  type Data,
  type ISODate,
  PRIORITIES,
  type Priority,
  type Project,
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
  /** 할 일 체크를 켜고 끈다. done을 주면 그 상태로 맞추고, 이미 그 상태면 데이터를 그대로 돌려준다(메뉴 막대 아이콘의 체크) */
  | { type: "task.toggle"; id: string; done?: boolean }
  | { type: "project.complete"; id: string }
  | { type: "project.reopen"; id: string }
  | { type: "area.rename"; id: string; name: string }
  | { type: "area.delete"; id: string }
  | { type: "project.update"; id: string; patch: Partial<Pick<Project, "name" | "areaId" | "start" | "due" | "memo">> }
  /** 캘린더에서 업무 막대를 끌어 옮긴다. 마감을 due로 옮기고, 시작일이 있으면 같은 날수만큼 옮긴다 */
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
  /**
   * 캘린더에서 할 일을 끌어 옮긴다. 예정일을 scheduled로, 시각을 time으로 바꾼다(null이면 지운다).
   * 시각은 놓은 자리를 따른다: 월 뷰는 원래 시각, 주·일 뷰의 시간 칸은 놓은 시각, 종일 줄은 null.
   * inTimeSlot: 주·일 뷰의 시간 칸에 놓았다. 시각을 그 시각이 든 30분 칸의 시작으로 맞춘다(09:45 → 09:30)
   */
  | { type: "task.move"; id: string; scheduled: ISODate; time: string | null; inTimeSlot?: boolean }
  /** 휴지통으로 보낸다 */
  | { type: "task.delete"; id: string }
  /** 휴지통에서 꺼내 원래 업무로 돌린다. 그 업무가 휴지통에 있거나 없으면 기본함으로 간다 */
  | { type: "task.restore"; id: string }
  /** 휴지통의 할 일을 영구 삭제한다 */
  | { type: "task.purge"; id: string }
  /** 휴지통의 업무를 영구 삭제한다. 함께 지운 할 일도 영구 삭제된다 */
  | { type: "project.purge"; id: string }
  /** 휴지통 비우기: 휴지통의 모든 업무와 할 일을 영구 삭제한다 */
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
   * 할 일을 만드는 범위는 빠른 추가 문장 해석 결과(parseQuickAdd)의 예정일·시각·반복을 함께 받는다(spec-v3 "도메인: 명령").
   * 받은 예정일이 없으면 범위의 기본값이고, 받은 값이 하나도 없으면(null이거나 없음) v2와 같다.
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

/** 'yyyy-MM-dd' 형식이고 달력에 있는 날짜인지 본다. 2026-02-31 같은 날짜는 거부한다. */
function requireDate(iso: string): void {
  if (!isISODate(iso)) throw new DomainError("invalid-date");
}

/** 업무의 기간: 시작일(없을 수 있다)과 마감 */
export type Period = Pick<Project, "start" | "due">;

/**
 * 업무 기간이 규칙에 맞지 않는 이유. 맞으면 null이다: 마감이 있어야 하고, 날짜는 달력에 있어야 하고, 시작일은 마감보다 늦을 수 없다.
 * 업무 만들기·고치기(requirePeriod)와 타임라인 끌기 미리보기(놓으면 거부될 기간을 미리 보인다)가 함께 쓴다
 */
export function periodProblem(start: ISODate | null, due: ISODate | null): DomainErrorCode | null {
  if (!due) return "due-required";
  if (!isISODate(due) || (start !== null && !isISODate(start))) return "invalid-date";
  return start !== null && start > due ? "start-after-due" : null;
}

function requirePeriod(start: ISODate | null, due: ISODate | null): asserts due is ISODate {
  const problem = periodProblem(start, due);
  if (problem) throw new DomainError(problem);
}

/**
 * 기간을 마감이 due가 되게 통째로 옮긴다. 시작일이 있으면 같은 날수만큼 옮긴다(없으면 마감만).
 * 업무 옮기기(project.move)와 타임라인 끌기 미리보기가 함께 쓴다
 */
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
      return createTask(data, command, [], ctx);
    case "project.complete": {
      const project = findLive(data.projects, command.id);
      return {
        ...replaceProject(data, { ...project, completedAt: ctx.now }),
        // 반복 할 일도 완료하되 다음 할 일은 만들지 않는다. 규칙은 버려지므로 업무를 되돌려도 반복은 살아나지 않는다.
        // 휴지통의 할 일은 건드리지 않는다. 복원할 때 업무가 완료돼 있으면 그때 완료하고 반복을 버린다(task.restore)
        tasks: data.tasks.map((t) =>
          t.projectId === project.id && !isDone(t) && !isTrashed(t)
            ? { ...t, completedAt: ctx.now, recurrence: null }
            : t,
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
      // 휴지통의 업무도 미분류로 옮긴다. 그래서 리스트가 지워진 업무를 복원하면 미분류로 간다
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
      // 날짜를 고치려면 상세 패널에서 한다
      if (!isMovableProject(project)) throw new DomainError("not-movable");
      requireDate(command.due);
      return replaceProject(data, { ...project, ...shiftedPeriod(project, command.due) });
    }
    case "project.delete": {
      // 업무와, 그때 휴지통 밖에 있던 소속 할 일을 같은 시각에 휴지통으로 보낸다. 그 전에 따로 지운 할 일은 묶지 않는다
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
        ...replaceProject(data, { ...project, areaId: restoredAreaOf(data, project)?.id ?? null, deletedAt: null }),
        tasks: data.tasks.map((t) =>
          isTrashedWith(t, project.id) ? { ...t, deletedAt: null, deletedWithProject: false } : t,
        ),
      };
    }
    case "task.update": {
      const current = findLive(data.tasks, command.id);
      const next = { ...current, ...command.patch };
      next.title = requireName(next.title);
      // 이미 완료된 업무 안의 할 일은 고칠 수 있지만, 완료된 업무로 새로 옮길 수는 없다
      if (next.projectId !== current.projectId) requireOpenProject(data, next.projectId);
      else requireProject(data, next.projectId);
      if (next.scheduled !== null) requireDate(next.scheduled);
      if (next.scheduled === null) next.time = null;
      // 반복 할 일에는 예정일이 늘 있다. 예정일을 지우려면 반복 규칙을 먼저 없앤다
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
      // 휴지통으로 보낸다. 반복 규칙은 그대로 두어 복원하면 반복도 돌아온다
      const task = findLive(data.tasks, command.id);
      return replaceTask(data, { ...task, deletedAt: ctx.now, deletedWithProject: false });
    }
    case "task.restore": {
      const task = findTrashed(data.tasks, command.id);
      // 업무가 휴지통에 있거나 없으면 기본함으로 간다
      const project = restoredProjectOf(data, task);
      const restored: Task = { ...task, projectId: project?.id ?? null, deletedAt: null, deletedWithProject: false };
      // 완료된 업무에는 남은 할 일도 반복 할 일도 없다(v1 4.3, 사용자 이야기 11).
      // 그 업무로 돌아가면 업무 완료가 했을 대로 그 시각에 완료하고 반복을 버린다
      if (project && !isOpenProject(project))
        return replaceTask(data, {
          ...restored,
          completedAt: task.completedAt ?? project.completedAt,
          recurrence: null,
        });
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
        // 받은 예정일이 없으면 범위의 기본값: 오늘·다음 7일은 오늘, 그 밖은 없음
        const scheduled = command.scheduled ?? (scope.kind === "today" || scope.kind === "next7" ? ctx.today : null);
        const projectId = scope.kind === "project" ? scope.projectId : null;
        // 태그 범위: 그 태그를 붙인 기본함 할 일
        const tagIds = scope.kind === "tag" ? [find(data.tags, scope.tagId).id] : [];
        const created = createTask(data, { title, projectId, scheduled, time: command.time ?? null }, tagIds, ctx);
        if (!command.recurrence) return created;
        // 반복 규칙도 이 명령 안에서 정한다. 그래서 만들기와 반복이 실행 취소 한 단계다.
        // 규칙 검사(예정일이 있어야 함 등)는 반복 규칙 정하기(task.recur)와 같다
        return apply(
          created,
          { type: "task.recur", id: created.tasks.at(-1)!.id, recurrence: command.recurrence },
          ctx,
        );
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
      if (blocked) throw new DomainError(blocked);
      if (command.recurrence.until !== null) requireDate(command.recurrence.until);
      const recurrence = makeRecurrence(command.recurrence, task.scheduled!, task.recurrence);
      if (!recurrence) throw new DomainError("invalid-recurrence");
      return replaceTask(data, { ...task, recurrence });
    }
    case "dayOff.add":
    case "dayOff.remove":
    case "dayOff.cancel": {
      // 쉬는 날 = 공휴일 + added − removed. 한 날짜는 added와 removed 가운데 한쪽에만 둔다.
      // 공휴일 목록은 도메인 바깥에서 넣으므로 여기서는 공휴일인지 보지 않는다
      requireDate(command.date);
      const { date } = command;
      const { added, removed } = data.daysOff;
      const shouldBeAdded = command.type === "dayOff.add";
      const shouldBeRemoved = command.type === "dayOff.remove";
      // 바뀐 것이 없으면 그대로 돌려준다. daysOff가 새 객체면 쉬는 날 색인을 새로 만든다(daysOff.ts)
      if (added.includes(date) === shouldBeAdded && removed.includes(date) === shouldBeRemoved) return data;
      const place = (dates: ISODate[], has: boolean) =>
        has ? [...new Set([...dates, date])].sort() : dates.filter((d) => d !== date);
      return { ...data, daysOff: { added: place(added, shouldBeAdded), removed: place(removed, shouldBeRemoved) } };
    }
    case "task.toggle": {
      const task = findLive(data.tasks, command.id);
      // 이미 바라는 상태면 바꾸지 않는다. 같은 데이터라 실행 취소 단계로도 남지 않는다(record)
      if (command.done === isDone(task)) return data;
      if (isDone(task)) return replaceTask(data, { ...task, completedAt: null });
      // 완료, 다음 할 일 만들기, 규칙 옮기기가 명령 하나다. 그래서 실행 취소 한 번에 모두 되돌아간다
      const checked = replaceTask(data, { ...task, completedAt: ctx.now, recurrence: null });
      return task.recurrence ? repeatNext(checked, task, ctx) : checked;
    }
  }
}

function find<T extends { id: string }>(items: T[], id: string): T {
  const item = items.find((x) => x.id === id);
  if (!item) throw new DomainError("not-found");
  return item;
}

/** 휴지통 밖의 업무·할 일. 휴지통에 있는 것은 없는 것으로 본다: 복원 말고는 바꿀 수 없고, 휴지통의 업무에는 할 일을 넣을 수 없다 */
function findLive<T extends Task | Project>(items: T[], id: string): T {
  const item = find(items, id);
  if (isTrashed(item)) throw new DomainError("not-found");
  return item;
}

/** 휴지통에 있는 업무·할 일. 복원할 대상이다 */
function findTrashed<T extends Task | Project>(items: T[], id: string): T {
  const item = find(items, id);
  if (!isTrashed(item)) throw new DomainError("not-found");
  return item;
}

function requireProject(data: Data, projectId: string | null): void {
  if (projectId !== null) findLive(data.projects, projectId);
}

/** 할 일을 새로 넣을 업무: 있어야 하고(휴지통 밖), 완료되지 않았어야 한다. 넣을 수 있으면 null */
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

/**
 * 반복 규칙을 정할 수 없는 이유(task.recur). 정할 수 있으면 null이다. 상세 패널도 이 판정을 받아 쓴다(detail).
 * 반복 규칙은 예정일이 있는 열린 할 일만 가진다. 완료하면 다음 할 일로 옮겨 가기 때문이다.
 * 반복하면 할 일이 새로 생기는데, 완료된 업무에는 할 일을 넣을 수 없다.
 */
export function recurBlockedBy(data: Data, task: Task): DomainErrorCode | null {
  if (isDone(task)) return "task-completed";
  if (task.scheduled === null) return "recurrence-needs-date";
  return openProjectBlockedBy(data, task.projectId);
}

/** 캘린더 주·일 뷰의 시간 칸 길이(분). 끌어 놓은 할 일의 시각은 이 칸의 시작에 맞춘다(docs/spec-v2.md "캘린더") */
const TIME_SLOT_MINUTES = 30;

/** 'HH:mm' 시각이 든 시간 칸의 시작. 09:45 → 09:30, 10:10 → 10:00 */
function timeSlotStart(time: string): string {
  const [hours, minutes] = time.split(":");
  const start = Math.floor(Number(minutes) / TIME_SLOT_MINUTES) * TIME_SLOT_MINUTES;
  return `${hours}:${String(start).padStart(2, "0")}`;
}

/** 태그 이름: 앞뒤 공백과 앞에 붙인 #을 뗀다. 화면이 #회의처럼 보여 주므로 그대로 입력해도 같은 이름이 된다 */
function requireTagName(name: string): string {
  return requireName(name.trim().replace(/^#+/, ""));
}

/** 같은 이름의 태그(exceptId는 빼고). 대소문자 없이 견준다 */
const tagNamed = (data: Data, name: string, exceptId?: string): Tag | undefined =>
  data.tags.find((t) => t.id !== exceptId && t.name.toLowerCase() === name.toLowerCase());

const withoutTag = (task: Task, tagId: string): Task => ({ ...task, tagIds: task.tagIds.filter((id) => id !== tagId) });

/** 새 할 일 하나. 정하지 않은 값은 기본값(메모 없음, 열림, 우선순위 없음, 태그·반복 없음, 휴지통 밖)이다 */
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

/** 할 일을 새로 만든다. 빠른 추가는 범위의 태그를 처음부터 붙여 만든다 */
function createTask(data: Data, fields: Omit<TaskCreate, "type">, tagIds: string[], ctx: Ctx): Data {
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
  return { ...data, tasks: [...data.tasks, task] };
}

/**
 * 완료한 반복 할 일의 다음 할 일을 만들고 반복 규칙을 그리로 옮긴다.
 * 다음 예정일은 "지금 예정일과 오늘 중 늦은 날" 다음의 첫 반복 날짜다. 업무 마감보다 늦어도 만든다(v1 경고).
 * 끝나는 날보다 늦으면 만들지 않고 반복이 끝난다. task는 완료하기 전의 반복 할 일이다.
 * 완료된 업무 안에는 반복 할 일이 없다(업무를 완료하면 규칙을 버리고, 완료된 업무 안에서는 규칙을 정할 수 없다).
 */
function repeatNext(data: Data, task: Task, ctx: Ctx): Data {
  const rule = task.recurrence!;
  const scheduled = nextScheduled(rule, task.scheduled!, ctx.today);
  if (scheduled === null) return data;
  const { title, projectId, time, memo, priority, tagIds } = task;
  const next = newTask(ctx, {
    title,
    projectId,
    scheduled,
    time,
    memo: uncheckBoxes(memo),
    priority,
    tagIds,
    recurrence: rule,
  });
  return { ...data, tasks: [...data.tasks, next] };
}

/**
 * 메모의 체크한 마크다운 상자를 빈 상자로 바꾼다. 반복 할 일의 메모를 매번 쓰는 체크리스트로 쓰기 위해서다(사용자 이야기 79).
 * 목록 기호(-·*·+) 바로 뒤의 [x]·[X]만 바꾼다. 번호 목록이나 본문 속 [x]는 그대로다
 */
function uncheckBoxes(memo: string): string {
  return memo.replace(/^([ \t]*[-*+][ \t]+)\[[xX]\]/gm, "$1[ ]");
}

/** 휴지통에 들어간 지 이만큼 다 지나면 저절로 영구 삭제된다(사용자 이야기 54) */
export const TRASH_KEEP_DAYS = 30;

/**
 * 30일 지난 휴지통 항목을 영구 삭제한다. 정리는 날짜가 바뀔 때 하므로 날짜로 센다.
 * 지운 시각과 상관없이 30일이 다 지난 뒤에 정리되도록, 지운 날로부터 31일째 되는 날 정리한다(11/09에 지웠으면 12/10).
 * 사람의 조작이 아니므로 명령이 아니고 실행 취소 이력에도 넣지 않는다. 이력에는 history.ts의 purgeExpiredTrash로 적용한다.
 * 정리할 것이 없으면 data를 그대로 돌려준다.
 */
export function purgeExpired(data: Data, today: ISODate): Data {
  const isExpired = (item: Task | Project) =>
    isTrashed(item) && addISODays(dateOf(item.deletedAt!), TRASH_KEEP_DAYS) < today;
  return removeFromTrash(data, isExpired);
}

/** 휴지통에서 고른 항목을 영구 삭제한다 */
function removeFromTrash(data: Data, isGone: (item: Task | Project) => boolean): Data {
  const ids = (items: (Task | Project)[]) => new Set(items.filter((x) => isTrashed(x) && isGone(x)).map((x) => x.id));
  return removeItems(data, ids(data.projects), ids(data.tasks));
}

/**
 * 고른 업무와 할 일을 데이터에서 없앤다. 업무와 함께 지운 할 일(isTrashedWith)도 함께 없앤다.
 * 그 업무의 다른 할 일은 남기고 업무를 비워 둔다. 휴지통에 따로 지운 할 일이면 복원할 때 기본함으로 간다(사용자 이야기 51).
 * 휴지통 밖 항목도 없앨 수 있는 것은 30일 정리를 이력의 사본에 적용할 때 쓰기 때문이다(purgeExpiredTrash).
 * 없앨 것이 없으면 data를 그대로 돌려준다.
 */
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
