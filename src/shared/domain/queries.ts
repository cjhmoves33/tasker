import { type CalendarDay, daysOffOf } from './daysOff'
import { remaining } from './remaining'
import {
  type GroupKind,
  type ProjectRow,
  type Scope,
  type TaskRow,
  bySchedule,
  indexOf,
  isOpenProject,
  openProjectsOf,
  projectOf,
  projectRow,
  scopeView,
  taskFlags,
  taskRow,
} from './scopes'
import type { Data, HolidayList, ISODate, Progress, Project, Remaining, Tag, Task } from './types'

// ─── 사이드바 ────────────────────────────────────────────────

/** 모든 태그, 이름 순. 사이드바 태그 구역과 상세 패널의 선택지가 같은 순서를 쓴다 */
const tagsByName = (data: Data): Tag[] => [...data.tags].sort((a, b) => a.name.localeCompare(b.name, 'ko'))

export type ProjectNav = { id: string; name: string; remaining: Remaining; progress: Progress }

export type Sidebar = {
  counts: { today: number; next7: number; deadlines: number; inbox: number }
  areas: { id: string; name: string; projects: ProjectNav[] }[]
  unclassified: ProjectNav[]
  /** 태그 구역: 이름 순. 개수는 태그 범위의 진행 중인 할 일 수 */
  tags: { id: string; name: string; count: number }[]
}

/** 범위 보기에서 지정한 그룹들의 줄 수. 사이드바 숫자와 목록이 늘 같게 하려고 범위 보기를 그대로 쓴다. */
function countOf(data: Data, scope: Scope, today: ISODate, holidays: HolidayList, kinds: GroupKind[]): number {
  return scopeView(data, scope, today, holidays)
    .groups.filter((g) => kinds.includes(g.kind))
    .reduce((n, g) => n + g.rows.length, 0)
}

export function sidebar(data: Data, today: ISODate, holidays: HolidayList): Sidebar {
  // 리스트 범위의 업무 목록과 같은 규칙(진행 중, 마감 순)으로 만든다
  const navOf = (areaId: string | null): ProjectNav[] =>
    openProjectsOf(data, areaId).map((p) => {
      const row = projectRow(data, p, today, holidays)
      return { id: row.id, name: row.title, remaining: row.remaining, progress: row.progress }
    })
  return {
    counts: {
      today: countOf(data, { kind: 'today' }, today, holidays, ['slipped', 'scheduled']),
      next7: countOf(data, { kind: 'next7' }, today, holidays, ['slipped', 'date']),
      deadlines: countOf(data, { kind: 'deadlines' }, today, holidays, ['overdue', 'soon']),
      inbox: countOf(data, { kind: 'inbox' }, today, holidays, ['open']),
    },
    areas: data.areas.map((a) => ({ id: a.id, name: a.name, projects: navOf(a.id) })),
    unclassified: navOf(null),
    tags: tagsByName(data).map((t) => ({ ...t, count: countOf(data, { kind: 'tag', tagId: t.id }, today, holidays, ['open']) })),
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
  filterKey: CalendarFilterKey
}

export type CalendarView = {
  projects: CalendarProject[]
  tasks: CalendarTask[]
  /** 공휴일이거나 쉬는 날인 날, 날짜 순. 쉬는 날은 날짜 숫자를 빨갛게, 공휴일이면 이름을 작게 붙인다 */
  days: CalendarDay[]
}

/** 업무는 소속 리스트(없으면 미분류), 업무 없는 할 일은 기본함 */
const filterKeyOf = (p: Project | undefined): CalendarFilterKey => (p ? (p.areaId ?? FILTER_UNCLASSIFIED) : FILTER_INBOX)

export function calendar(data: Data, filter: { hidden: CalendarFilterKey[] }, today: ISODate, holidays: HolidayList): CalendarView {
  const visible = (key: CalendarFilterKey) => !filter.hidden.includes(key)
  const live = indexOf(data)
  const off = daysOffOf(data, holidays)

  const projects = live.projects
    .filter((p) => isOpenProject(p) && visible(filterKeyOf(p)))
    .map((p) => ({
      id: p.id,
      name: p.name,
      start: p.start ?? p.due,
      due: p.due,
      remaining: remaining(p.due, today, off),
      filterKey: filterKeyOf(p),
    }))

  // 같은 날 안의 순서는 체크리스트 뷰와 같다(시각 없는 것 우선순위 순 → 시각 순). 화면은 이 순서를 캘린더 칸 안 순서로 넘긴다
  const tasks = [...live.tasks].sort(bySchedule).flatMap((t) => {
    const key = filterKeyOf(projectOf(data, t.projectId))
    if (t.scheduled === null || !visible(key)) return []
    return [{ id: t.id, title: t.title, date: t.scheduled, time: t.time, ...taskFlags(data, t, today), filterKey: key }]
  })

  return { projects, tasks, days: off.days }
}

// ─── 검색 ────────────────────────────────────────────────────

/** 제목과 메모, 할 일에 붙은 태그 이름에서 찾는다. 대소문자를 가리지 않고, 완료된 것은 뒤에 둔다. 휴지통에 있는 것은 찾지 않는다. */
export function search(data: Data, query: string, today: ISODate, holidays: HolidayList): (ProjectRow | TaskRow)[] {
  const q = query.trim().toLowerCase()
  if (!q) return []
  const { searchText, projects, tasks } = indexOf(data)
  const hit = (id: string) => searchText.get(id)?.includes(q) ?? false
  const rows: (ProjectRow | TaskRow)[] = [
    ...projects.filter((p) => hit(p.id)).map((p) => projectRow(data, p, today, holidays)),
    ...tasks.filter((t) => hit(t.id)).map((t) => taskRow(data, t, today, holidays)),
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
      /** 이 할 일을 옮길 수 있는 업무: 휴지통 밖의 진행 중 업무와 지금 소속된 업무 */
      projectOptions: { id: string; name: string; due: ISODate }[]
      /** 붙일 수 있는 태그: 모든 태그, 이름 순 */
      tagOptions: Tag[]
    }

export function detail(data: Data, ref: DetailRef, today: ISODate, holidays: HolidayList): Detail | null {
  if (ref.kind === 'project') {
    const project = projectOf(data, ref.id)
    return project ? { kind: 'project', project, row: projectRow(data, project, today, holidays) } : null
  }
  // 휴지통에 있는 항목은 상세가 없다(패널이 닫힌다)
  const { tasks, projects } = indexOf(data)
  const task = tasks.find((t) => t.id === ref.id)
  if (!task) return null
  const projectOptions = projects
    .filter((p) => isOpenProject(p) || p.id === task.projectId)
    .map((p) => ({ id: p.id, name: p.name, due: p.due }))
  return { kind: 'task', task, row: taskRow(data, task, today, holidays), projectOptions, tagOptions: tagsByName(data) }
}
