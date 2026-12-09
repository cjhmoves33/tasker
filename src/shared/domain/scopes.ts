import { addDays, parseISO } from 'date-fns'
import { toISODate } from './dates'
import { remaining } from './remaining'
import type { Data, ISODate, Progress, Project, Remaining, Task } from './types'

export type Scope =
  | { kind: 'today' }
  | { kind: 'next7' }
  | { kind: 'deadlines' }
  | { kind: 'inbox' }
  | { kind: 'area'; areaId: string }
  | { kind: 'project'; projectId: string }
  | { kind: 'unclassified' }
  | { kind: 'completed' }

export type TaskRow = {
  kind: 'task'
  id: string
  title: string
  done: boolean
  scheduled: ISODate | null
  time: string | null
  /** 밀린 할 일 */
  slipped: boolean
  /** 예정일이 소속 업무 마감보다 늦다 */
  afterDue: boolean
  project: { id: string; name: string; remaining: Remaining } | null
}

export type ProjectRow = {
  kind: 'project'
  id: string
  title: string
  done: boolean
  area: { id: string; name: string } | null
  start: ISODate | null
  due: ISODate
  remaining: Remaining
  progress: Progress
}

export type Row = TaskRow | ProjectRow

export type GroupKind = 'slipped' | 'scheduled' | 'done' | 'date' | 'overdue' | 'soon' | 'later' | 'open' | 'completedOn'
export type Group = { kind: GroupKind; date?: ISODate; rows: Row[] }
export type QuickAddSpec = { creates: 'task' | 'project'; needsDue: boolean }
export type ScopeView = { groups: Group[]; quickAdd: QuickAddSpec | null }

/** 범위의 입력창이 무엇을 만드는지. null이면 입력창이 없다. */
export function quickAddSpec(scope: Scope): QuickAddSpec | null {
  switch (scope.kind) {
    case 'today':
    case 'next7':
    case 'inbox':
    case 'project':
      return { creates: 'task', needsDue: false }
    case 'area':
    case 'deadlines':
    case 'unclassified':
      return { creates: 'project', needsDue: true }
    case 'completed':
      return null
  }
}

const isDone = (t: Task) => t.completedAt !== null
const completedOn = (t: Task) => t.completedAt?.slice(0, 10) ?? null
const isSlipped = (t: Task, today: ISODate) => !isDone(t) && t.scheduled !== null && t.scheduled < today

/** 시각 없는 할 일 먼저(만든 순서), 그다음 시각 순 */
const byTime = (a: Task, b: Task) =>
  (a.time ?? '').localeCompare(b.time ?? '') || a.createdAt.localeCompare(b.createdAt)
const bySchedule = (a: Task, b: Task) => (a.scheduled ?? '9999').localeCompare(b.scheduled ?? '9999') || byTime(a, b)
const byCompletedDesc = (a: Task, b: Task) => (b.completedAt ?? '').localeCompare(a.completedAt ?? '')

export function taskRow(data: Data, t: Task, today: ISODate): TaskRow {
  const project: Project | undefined = data.projects.find((p) => p.id === t.projectId)
  return {
    kind: 'task',
    id: t.id,
    title: t.title,
    done: isDone(t),
    scheduled: t.scheduled,
    time: t.time,
    slipped: isSlipped(t, today),
    afterDue: !!project && t.scheduled !== null && t.scheduled > project.due,
    project: project ? { id: project.id, name: project.name, remaining: remaining(project.due, today) } : null,
  }
}

export const isOpenProject = (p: Project) => p.completedAt === null
export const byDue = (a: Project, b: Project) => a.due.localeCompare(b.due) || a.name.localeCompare(b.name)

export function progressOf(data: Data, projectId: string): Progress {
  const tasks = data.tasks.filter((t) => t.projectId === projectId)
  return { done: tasks.filter(isDone).length, total: tasks.length }
}

export function projectRow(data: Data, p: Project, today: ISODate): ProjectRow {
  const area = data.areas.find((a) => a.id === p.areaId)
  return {
    kind: 'project',
    id: p.id,
    title: p.name,
    done: p.completedAt !== null,
    area: area ? { id: area.id, name: area.name } : null,
    start: p.start,
    due: p.due,
    remaining: remaining(p.due, today),
    progress: progressOf(data, p.id),
  }
}

function group(kind: GroupKind, rows: Row[], date?: ISODate): Group[] {
  return rows.length ? [{ kind, rows, ...(date ? { date } : {}) }] : []
}

export function scopeView(data: Data, scope: Scope, today: ISODate): ScopeView {
  // 완료된 업무에는 할 일을 새로 넣을 수 없으므로 입력창을 두지 않는다
  const closedProject =
    scope.kind === 'project' && data.projects.some((p) => p.id === scope.projectId && p.completedAt !== null)
  return { groups: groupsOf(data, scope, today), quickAdd: closedProject ? null : quickAddSpec(scope) }
}

/** 지워진 리스트·업무를 가리키는 범위는 오늘로 돌린다. 나머지는 그대로 둔다. */
export function resolveScope(data: Data, scope: Scope): Scope {
  if (scope.kind === 'area' && !data.areas.some((a) => a.id === scope.areaId)) return { kind: 'today' }
  if (scope.kind === 'project' && !data.projects.some((p) => p.id === scope.projectId)) return { kind: 'today' }
  return scope
}

function groupsOf(data: Data, scope: Scope, today: ISODate): Group[] {
  const rowsOf = (tasks: Task[]) => tasks.map((t) => taskRow(data, t, today))
  switch (scope.kind) {
    case 'today':
      return [
        ...group('slipped', rowsOf(data.tasks.filter((t) => isSlipped(t, today)).sort(bySchedule))),
        ...group('scheduled', rowsOf(data.tasks.filter((t) => !isDone(t) && t.scheduled === today).sort(byTime))),
        ...group('done', rowsOf(data.tasks.filter((t) => completedOn(t) === today).sort(byCompletedDesc))),
      ]
    case 'next7': {
      const dates = Array.from({ length: 7 }, (_, i) => toISODate(addDays(parseISO(today), i)))
      return [
        ...group('slipped', rowsOf(data.tasks.filter((t) => isSlipped(t, today)).sort(bySchedule))),
        ...dates.flatMap((d) => group('date', rowsOf(data.tasks.filter((t) => !isDone(t) && t.scheduled === d).sort(byTime)), d)),
        ...group('done', rowsOf(data.tasks.filter((t) => completedOn(t) === today).sort(byCompletedDesc))),
      ]
    }
    case 'deadlines': {
      const rows = data.projects
        .filter(isOpenProject)
        .sort(byDue)
        .map((p) => projectRow(data, p, today))
      return [
        ...group('overdue', rows.filter((r) => r.remaining.state === 'overdue')),
        ...group('soon', rows.filter((r) => r.remaining.state === 'soon')),
        ...group('later', rows.filter((r) => r.remaining.state === 'normal')),
      ]
    }
    case 'inbox':
      return taskList(data.tasks.filter((t) => t.projectId === null))
    case 'project':
      return taskList(data.tasks.filter((t) => t.projectId === scope.projectId))
    case 'area':
      return projectList(data.projects.filter((p) => p.areaId === scope.areaId))
    case 'unclassified':
      return projectList(data.projects.filter((p) => p.areaId === null))
    case 'completed': {
      const done: { at: string; row: Row }[] = [
        ...data.projects.filter((p) => p.completedAt).map((p) => ({ at: p.completedAt!, row: projectRow(data, p, today) as Row })),
        ...data.tasks.filter((t) => t.completedAt).map((t) => ({ at: t.completedAt!, row: taskRow(data, t, today) as Row })),
      ].sort((a, b) => b.at.localeCompare(a.at))
      const days = [...new Set(done.map((d) => d.at.slice(0, 10)))]
      return days.flatMap((day) => group('completedOn', done.filter((d) => d.at.startsWith(day)).map((d) => d.row), day))
    }
  }

  function taskList(tasks: Task[]): Group[] {
    return [
      ...group('open', rowsOf(tasks.filter((t) => !isDone(t)).sort(bySchedule))),
      ...group('done', rowsOf(tasks.filter(isDone).sort(byCompletedDesc))),
    ]
  }

  function projectList(projects: Project[]): Group[] {
    return group('open', projects.filter(isOpenProject).sort(byDue).map((p) => projectRow(data, p, today)))
  }
}
