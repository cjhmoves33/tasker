import { isValid, parseISO } from 'date-fns'
import { toISODate } from './dates'
import { type Scope, isDone, isOpenProject, quickAddSpec } from './scopes'
import { type Ctx, type Data, type ISODate, PRIORITIES, type Priority, type Project, type Tag, type Task } from './types'

export type DomainErrorCode =
  | 'name-required'
  | 'due-required'
  | 'invalid-date'
  | 'start-after-due'
  | 'not-found'
  | 'not-allowed'
  | 'project-completed'
  | 'invalid-priority'
  | 'tag-exists'

export class DomainError extends Error {
  constructor(readonly code: DomainErrorCode) {
    super(code)
    this.name = 'DomainError'
  }
}

export type Command =
  | { type: 'area.create'; name: string }
  | { type: 'project.create'; name: string; areaId: string | null; start: ISODate | null; due: ISODate | null; memo?: string }
  | { type: 'task.create'; title: string; projectId: string | null; scheduled: ISODate | null; time: string | null; memo?: string }
  | { type: 'task.toggle'; id: string }
  | { type: 'project.complete'; id: string }
  | { type: 'project.reopen'; id: string }
  | { type: 'area.rename'; id: string; name: string }
  | { type: 'area.delete'; id: string }
  | { type: 'project.update'; id: string; patch: Partial<Pick<Project, 'name' | 'areaId' | 'start' | 'due' | 'memo'>> }
  | { type: 'project.delete'; id: string }
  | { type: 'task.update'; id: string; patch: Partial<Pick<Task, 'title' | 'projectId' | 'scheduled' | 'time' | 'memo' | 'priority'>> }
  | { type: 'task.delete'; id: string }
  /** 이름으로 태그를 붙인다. 같은 이름(대소문자 무시)의 태그가 없으면 새로 만든다 */
  | { type: 'task.tag'; id: string; name: string }
  | { type: 'task.untag'; id: string; tagId: string }
  /** 붙은 할 일 모두에 반영된다. 다른 태그와 같은 이름(대소문자 무시)은 거부한다 */
  | { type: 'tag.rename'; id: string; name: string }
  /** 태그만 지운다. 붙어 있던 할 일은 남고 태그만 떨어진다 */
  | { type: 'tag.delete'; id: string }
  /** 범위에 맞는 것을 만든다. 업무를 만드는 범위면 due가 필요하다. */
  | { type: 'quickAdd'; scope: Scope; title: string; due?: ISODate }

type TaskCreate = Extract<Command, { type: 'task.create' }>

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

function requireName(name: string): string {
  const trimmed = name.trim()
  if (!trimmed) throw new DomainError('name-required')
  return trimmed
}

/** 'yyyy-MM-dd' 형식이고 달력에 있는 날짜인지 본다. 2026-02-31 같은 날짜는 거부한다. */
function requireDate(iso: string): void {
  const date = parseISO(iso)
  if (!ISO_DATE.test(iso) || !isValid(date) || toISODate(date) !== iso) throw new DomainError('invalid-date')
}

function requirePeriod(start: ISODate | null, due: ISODate | null): asserts due is ISODate {
  if (!due) throw new DomainError('due-required')
  requireDate(due)
  if (start !== null) requireDate(start)
  if (start !== null && start > due) throw new DomainError('start-after-due')
}

function requirePriority(priority: Priority): void {
  if (!PRIORITIES.includes(priority)) throw new DomainError('invalid-priority')
}

function requireArea(data: Data, areaId: string | null): void {
  if (areaId !== null && !data.areas.some((a) => a.id === areaId)) throw new DomainError('not-found')
}

/** 명령 하나를 적용한 새 Data를 돌려준다. 모든 변경은 여기로만 들어온다. */
export function apply(data: Data, command: Command, ctx: Ctx): Data {
  switch (command.type) {
    case 'area.create': {
      const name = requireName(command.name)
      return { ...data, areas: [...data.areas, { id: ctx.newId(), name, createdAt: ctx.now }] }
    }
    case 'project.create': {
      const name = requireName(command.name)
      requirePeriod(command.start, command.due)
      requireArea(data, command.areaId)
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
            memo: command.memo ?? '',
            completedAt: null,
            createdAt: ctx.now,
            deletedAt: null,
          },
        ],
      }
    }
    case 'task.create':
      return createTask(data, command, [], ctx)
    case 'project.complete': {
      const project = find(data.projects, command.id)
      return {
        ...replaceProject(data, { ...project, completedAt: ctx.now }),
        tasks: data.tasks.map((t) => (t.projectId === project.id && !isDone(t) ? { ...t, completedAt: ctx.now } : t)),
      }
    }
    case 'project.reopen': {
      const project = find(data.projects, command.id)
      return replaceProject(data, { ...project, completedAt: null })
    }
    case 'area.rename': {
      const area = find(data.areas, command.id)
      const name = requireName(command.name)
      return { ...data, areas: data.areas.map((a) => (a.id === area.id ? { ...a, name } : a)) }
    }
    case 'area.delete': {
      const area = find(data.areas, command.id)
      return {
        ...data,
        areas: data.areas.filter((a) => a.id !== area.id),
        projects: data.projects.map((p) => (p.areaId === area.id ? { ...p, areaId: null } : p)),
      }
    }
    case 'project.update': {
      const next = { ...find(data.projects, command.id), ...command.patch }
      next.name = requireName(next.name)
      requirePeriod(next.start, next.due)
      requireArea(data, next.areaId)
      return replaceProject(data, next)
    }
    case 'project.delete': {
      const project = find(data.projects, command.id)
      return {
        ...data,
        projects: data.projects.filter((p) => p.id !== project.id),
        tasks: data.tasks.filter((t) => t.projectId !== project.id),
      }
    }
    case 'task.update': {
      const current = find(data.tasks, command.id)
      const next = { ...current, ...command.patch }
      next.title = requireName(next.title)
      // 이미 완료된 업무 안의 할 일은 고칠 수 있지만, 완료된 업무로 새로 옮길 수는 없다
      if (next.projectId !== current.projectId) requireOpenProject(data, next.projectId)
      else requireProject(data, next.projectId)
      if (next.scheduled !== null) requireDate(next.scheduled)
      if (next.scheduled === null) next.time = null
      requirePriority(next.priority)
      return replaceTask(data, next)
    }
    case 'task.delete': {
      const task = find(data.tasks, command.id)
      return { ...data, tasks: data.tasks.filter((t) => t.id !== task.id) }
    }
    case 'quickAdd': {
      const { scope, title } = command
      const spec = quickAddSpec(scope)
      if (!spec) throw new DomainError('not-allowed')
      if (spec.creates === 'task') {
        const scheduled = scope.kind === 'today' || scope.kind === 'next7' ? ctx.today : null
        const projectId = scope.kind === 'project' ? scope.projectId : null
        // 태그 범위: 그 태그를 붙인 기본함 할 일
        const tagIds = scope.kind === 'tag' ? [find(data.tags, scope.tagId).id] : []
        return createTask(data, { title, projectId, scheduled, time: null }, tagIds, ctx)
      }
      const areaId = scope.kind === 'area' ? scope.areaId : null
      return apply(data, { type: 'project.create', name: title, areaId, start: null, due: command.due ?? null }, ctx)
    }
    case 'task.tag': {
      const task = find(data.tasks, command.id)
      const name = requireTagName(command.name)
      const existing = tagNamed(data, name)
      const tag: Tag = existing ?? { id: ctx.newId(), name }
      if (task.tagIds.includes(tag.id)) return data
      const tags = existing ? data.tags : [...data.tags, tag]
      return replaceTask({ ...data, tags }, { ...task, tagIds: [...task.tagIds, tag.id] })
    }
    case 'task.untag': {
      const task = find(data.tasks, command.id)
      return replaceTask(data, withoutTag(task, command.tagId))
    }
    case 'tag.rename': {
      const tag = find(data.tags, command.id)
      const name = requireTagName(command.name)
      if (tagNamed(data, name, tag.id)) throw new DomainError('tag-exists')
      return { ...data, tags: data.tags.map((t) => (t.id === tag.id ? { ...t, name } : t)) }
    }
    case 'tag.delete': {
      const tag = find(data.tags, command.id)
      return {
        ...data,
        tags: data.tags.filter((t) => t.id !== tag.id),
        tasks: data.tasks.map((t) => (t.tagIds.includes(tag.id) ? withoutTag(t, tag.id) : t)),
      }
    }
    case 'task.toggle': {
      const task = find(data.tasks, command.id)
      return replaceTask(data, { ...task, completedAt: isDone(task) ? null : ctx.now })
    }
  }
}

function find<T extends { id: string }>(items: T[], id: string): T {
  const item = items.find((x) => x.id === id)
  if (!item) throw new DomainError('not-found')
  return item
}

function requireProject(data: Data, projectId: string | null): void {
  if (projectId !== null) find(data.projects, projectId)
}

/** 할 일을 새로 넣을 업무: 있어야 하고, 완료되지 않았어야 한다 */
function requireOpenProject(data: Data, projectId: string | null): void {
  if (projectId === null) return
  if (!isOpenProject(find(data.projects, projectId))) throw new DomainError('project-completed')
}

/** 태그 이름: 앞뒤 공백과 앞에 붙인 #을 뗀다. 화면이 #회의처럼 보여 주므로 그대로 입력해도 같은 이름이 된다 */
function requireTagName(name: string): string {
  return requireName(name.trim().replace(/^#+/, ''))
}

/** 같은 이름의 태그(exceptId는 빼고). 대소문자 없이 견준다 */
const tagNamed = (data: Data, name: string, exceptId?: string): Tag | undefined =>
  data.tags.find((t) => t.id !== exceptId && t.name.toLowerCase() === name.toLowerCase())

const withoutTag = (task: Task, tagId: string): Task => ({ ...task, tagIds: task.tagIds.filter((id) => id !== tagId) })

/** 할 일을 새로 만든다. 빠른 추가는 범위의 태그를 처음부터 붙여 만든다 */
function createTask(data: Data, fields: Omit<TaskCreate, 'type'>, tagIds: string[], ctx: Ctx): Data {
  const title = requireName(fields.title)
  requireOpenProject(data, fields.projectId)
  if (fields.scheduled !== null) requireDate(fields.scheduled)
  const task: Task = {
    id: ctx.newId(),
    title,
    projectId: fields.projectId,
    scheduled: fields.scheduled,
    time: fields.scheduled ? fields.time : null,
    memo: fields.memo ?? '',
    completedAt: null,
    createdAt: ctx.now,
    priority: 'none',
    tagIds,
    recurrence: null,
    deletedAt: null,
    deletedWithProject: false,
  }
  return { ...data, tasks: [...data.tasks, task] }
}

const replaceProject = (data: Data, project: Project): Data => ({
  ...data,
  projects: data.projects.map((p) => (p.id === project.id ? project : p)),
})
const replaceTask = (data: Data, task: Task): Data => ({ ...data, tasks: data.tasks.map((t) => (t.id === task.id ? task : t)) })
