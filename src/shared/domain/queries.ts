import { remaining } from './remaining'
import { type GroupKind, type ProjectRow, type Scope, type TaskRow, progressOf, projectRow, scopeView, taskRow } from './scopes'
import type { Data, ISODate, Progress, Project, Remaining, Task } from './types'

// ─── 사이드바 ────────────────────────────────────────────────

export type ProjectNav = { id: string; name: string; remaining: Remaining; progress: Progress }

export type Sidebar = {
  counts: { today: number; next7: number; deadlines: number; inbox: number }
  areas: { id: string; name: string; projects: ProjectNav[] }[]
  unclassified: ProjectNav[]
}

const byDue = (a: Project, b: Project) => a.due.localeCompare(b.due) || a.name.localeCompare(b.name)

/** 범위 보기에서 지정한 그룹들의 줄 수. 사이드바 숫자와 목록이 늘 같게 하려고 범위 보기를 그대로 쓴다. */
function countOf(data: Data, scope: Scope, today: ISODate, kinds: GroupKind[]): number {
  return scopeView(data, scope, today)
    .groups.filter((g) => kinds.includes(g.kind))
    .reduce((n, g) => n + g.rows.length, 0)
}

export function sidebar(data: Data, today: ISODate): Sidebar {
  const navOf = (areaId: string | null): ProjectNav[] =>
    data.projects
      .filter((p) => p.areaId === areaId && p.completedAt === null)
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

/** 걸러 보기 단위: 리스트 id, 'unclassified'(미분류 업무), 'inbox'(기본함 할 일) */
export type CalendarFilterKey = string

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
  const keyOfProject = (p: Project | undefined): CalendarFilterKey => (p ? (p.areaId ?? 'unclassified') : 'inbox')
  const visible = (key: CalendarFilterKey) => !filter.hidden.includes(key)

  const projects = data.projects
    .filter((p) => p.completedAt === null && visible(keyOfProject(p)))
    .map((p) => ({
      id: p.id,
      name: p.name,
      start: p.start ?? p.due,
      due: p.due,
      remaining: remaining(p.due, today),
      filterKey: keyOfProject(p),
    }))

  const tasks = data.tasks
    .filter((t): t is Task & { scheduled: ISODate } => t.scheduled !== null)
    .map((t) => ({ t, key: keyOfProject(data.projects.find((p) => p.id === t.projectId)) }))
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
  | { kind: 'task'; task: Task; row: TaskRow }

export function detail(data: Data, ref: DetailRef, today: ISODate): Detail | null {
  if (ref.kind === 'project') {
    const project = data.projects.find((p) => p.id === ref.id)
    return project ? { kind: 'project', project, row: projectRow(data, project, today) } : null
  }
  const task = data.tasks.find((t) => t.id === ref.id)
  return task ? { kind: 'task', task, row: taskRow(data, task, today) } : null
}
