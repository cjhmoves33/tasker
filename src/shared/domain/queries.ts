import { remaining } from './remaining'
import {
  type GroupKind,
  type ProjectRow,
  type Scope,
  type TaskRow,
  byDue,
  isOpenProject,
  progressOf,
  projectRow,
  scopeView,
  taskRow,
} from './scopes'
import type { Data, ISODate, Progress, Project, Remaining, Task } from './types'

// ─── 사이드바 ────────────────────────────────────────────────

export type ProjectNav = { id: string; name: string; remaining: Remaining; progress: Progress }

export type Sidebar = {
  counts: { today: number; next7: number; deadlines: number; inbox: number }
  areas: { id: string; name: string; projects: ProjectNav[] }[]
  unclassified: ProjectNav[]
}

/** 범위 보기에서 지정한 그룹들의 줄 수. 사이드바 숫자와 목록이 늘 같게 하려고 범위 보기를 그대로 쓴다. */
function countOf(data: Data, scope: Scope, today: ISODate, kinds: GroupKind[]): number {
  return scopeView(data, scope, today)
    .groups.filter((g) => kinds.includes(g.kind))
    .reduce((n, g) => n + g.rows.length, 0)
}

export function sidebar(data: Data, today: ISODate): Sidebar {
  const navOf = (areaId: string | null): ProjectNav[] =>
    data.projects
      .filter((p) => p.areaId === areaId && isOpenProject(p))
      .sort(byDue)
      .map((p) => ({ id: p.id, name: p.name, remaining: remaining(p.due, today), progress: progressOf(data, p.id) }))
  return {
    counts: {
      today: countOf(data, { kind: 'today' }, today, ['slipped', 'scheduled']),
      next7: countOf(data, { kind: 'next7' }, today, ['slipped', 'date']),
      deadlines: countOf(data, { kind: 'deadlines' }, today, ['overdue', 'soon']),
      inbox: countOf(data, { kind: 'inbox' }, today, ['open']),
    },
    areas: data.areas.map((a) => ({ id: a.id, name: a.name, projects: navOf(a.id) })),
    unclassified: navOf(null),
  }
}

// ─── 캘린더 ──────────────────────────────────────────────────

/** 걸러 보기 단위: 리스트 id, 미분류 업무, 기본함 할 일 */
export type CalendarFilterKey = string
export const FILTER_UNCLASSIFIED: CalendarFilterKey = 'unclassified'
export const FILTER_INBOX: CalendarFilterKey = 'inbox'

export type CalendarProject = {
  id: string
  name: string
  start: ISODate
  due: ISODate
  remaining: Remaining
  filterKey: CalendarFilterKey
}

export type CalendarTask = {
  id: string
  title: string
  date: ISODate
  time: string | null
  done: boolean
  slipped: boolean
  afterDue: boolean
  projectId: string | null
  filterKey: CalendarFilterKey
}

export type CalendarView = { projects: CalendarProject[]; tasks: CalendarTask[] }

export function calendar(data: Data, filter: { hidden: CalendarFilterKey[] }, today: ISODate): CalendarView {
  /** 업무는 소속 리스트(없으면 미분류), 업무 없는 할 일은 기본함 */
  const filterKeyOf = (p: Project | undefined): CalendarFilterKey => (p ? (p.areaId ?? FILTER_UNCLASSIFIED) : FILTER_INBOX)
  const visible = (key: CalendarFilterKey) => !filter.hidden.includes(key)

  const projects = data.projects
    .filter((p) => isOpenProject(p) && visible(filterKeyOf(p)))
    .map((p) => ({
      id: p.id,
      name: p.name,
      start: p.start ?? p.due,
      due: p.due,
      remaining: remaining(p.due, today),
      filterKey: filterKeyOf(p),
    }))

  const tasks = data.tasks
    .filter((t): t is Task & { scheduled: ISODate } => t.scheduled !== null)
    .map((t) => ({ t, key: filterKeyOf(data.projects.find((p) => p.id === t.projectId)) }))
    .filter(({ key }) => visible(key))
    .map(({ t, key }) => {
      const row = taskRow(data, t, today)
      return {
        id: t.id,
        title: t.title,
        date: t.scheduled,
        time: t.time,
        done: row.done,
        slipped: row.slipped,
        afterDue: row.afterDue,
        projectId: t.projectId,
        filterKey: key,
      }
    })

  return { projects, tasks }
}

// ─── 검색 ────────────────────────────────────────────────────

/** 제목과 메모에서 찾는다. 대소문자를 가리지 않고, 완료된 것은 뒤에 둔다. */
export function search(data: Data, query: string, today: ISODate): (ProjectRow | TaskRow)[] {
  const q = query.trim().toLowerCase()
  if (!q) return []
  const hit = (...texts: string[]) => texts.some((x) => x.toLowerCase().includes(q))
  const rows: (ProjectRow | TaskRow)[] = [
    ...data.projects.filter((p) => hit(p.name, p.memo)).map((p) => projectRow(data, p, today)),
    ...data.tasks.filter((t) => hit(t.title, t.memo)).map((t) => taskRow(data, t, today)),
  ]
  return rows.sort((a, b) => Number(a.done) - Number(b.done))
}

// ─── 상세 ────────────────────────────────────────────────────

export type DetailRef = { kind: 'project' | 'task'; id: string }
export type Detail =
  | { kind: 'project'; project: Project; row: ProjectRow }
  | {
      kind: 'task'
      task: Task
      row: TaskRow
      /** 이 할 일을 옮길 수 있는 업무: 진행 중 업무와 지금 소속된 업무 */
      projectOptions: { id: string; name: string; due: ISODate }[]
    }

export function detail(data: Data, ref: DetailRef, today: ISODate): Detail | null {
  if (ref.kind === 'project') {
    const project = data.projects.find((p) => p.id === ref.id)
    return project ? { kind: 'project', project, row: projectRow(data, project, today) } : null
  }
  const task = data.tasks.find((t) => t.id === ref.id)
  if (!task) return null
  const projectOptions = data.projects
    .filter((p) => isOpenProject(p) || p.id === task.projectId)
    .map((p) => ({ id: p.id, name: p.name, due: p.due }))
  return { kind: 'task', task, row: taskRow(data, task, today), projectOptions }
}
