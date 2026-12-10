import { addISODays } from './dates'
import { remaining } from './remaining'
import { type Data, type ISODate, PRIORITIES, type Priority, type Progress, type Project, type Remaining, type Tag, type Task } from './types'

export type Scope =
  | { kind: 'today' }
  | { kind: 'next7' }
  | { kind: 'deadlines' }
  | { kind: 'inbox' }
  | { kind: 'area'; areaId: string }
  | { kind: 'project'; projectId: string }
  | { kind: 'unclassified' }
  | { kind: 'tag'; tagId: string }
  | { kind: 'completed' }

export type TaskRow = {
  kind: 'task'
  id: string
  title: string
  done: boolean
  scheduled: ISODate | null
  time: string | null
  priority: Priority
  /** 붙은 태그, 붙인 순서 */
  tags: Tag[]
  /** 반복 규칙이 있다 */
  recurring: boolean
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
    case 'tag':
      return { creates: 'task', needsDue: false }
    case 'area':
    case 'deadlines':
    case 'unclassified':
      return { creates: 'project', needsDue: true }
    case 'completed':
      return null
  }
}

// ─── 판정과 정렬 ─────────────────────────────────────────────

export const isDone = (t: Task) => t.completedAt !== null
export const isOpenProject = (p: Project) => p.completedAt === null
const completedOn = (t: Task) => t.completedAt?.slice(0, 10) ?? null
const isSlipped = (t: Task, today: ISODate) => !isDone(t) && t.scheduled !== null && t.scheduled < today
const isAfterDue = (t: Task, project: Project | undefined) => !!project && t.scheduled !== null && t.scheduled > project.due

/** 같은 날 안의 순서: 시각 없는 할 일 먼저(우선순위 순, 같으면 만든 순서), 그다음 시각 순(같으면 만든 순서) */
const byTime = (a: Task, b: Task) =>
  (a.time ?? '').localeCompare(b.time ?? '') ||
  (a.time === null ? PRIORITIES.indexOf(a.priority) - PRIORITIES.indexOf(b.priority) : 0) ||
  a.createdAt.localeCompare(b.createdAt)
const bySchedule = (a: Task, b: Task) => (a.scheduled ?? '9999').localeCompare(b.scheduled ?? '9999') || byTime(a, b)
const byCompletedDesc = (a: Task, b: Task) => (b.completedAt ?? '').localeCompare(a.completedAt ?? '')
const byDue = (a: Project, b: Project) => a.due.localeCompare(b.due) || a.name.localeCompare(b.name)

// ─── 데이터 하나당 한 번 만드는 색인 ───────────────────────────
// Data는 바뀔 때마다 새 객체이므로(apply는 늘 새 Data를 돌려준다) 객체를 키로 기억해 두면 된다.

type Index = {
  projectsById: Map<string, Project>
  tagsById: Map<string, Tag>
  progressByProject: Map<string, Progress>
  /** 검색용: id → 소문자로 바꾼 제목과 메모(할 일은 붙은 태그 이름까지) */
  searchText: Map<string, string>
}
const indexes = new WeakMap<Data, Index>()

export function indexOf(data: Data): Index {
  const cached = indexes.get(data)
  if (cached) return cached
  const progressByProject = new Map<string, Progress>()
  for (const t of data.tasks) {
    if (t.projectId === null) continue
    const p = progressByProject.get(t.projectId) ?? { done: 0, total: 0 }
    progressByProject.set(t.projectId, { done: p.done + (isDone(t) ? 1 : 0), total: p.total + 1 })
  }
  const tagsById = new Map(data.tags.map((t) => [t.id, t]))
  // 화면처럼 #회의로 넣어 두어, #을 붙여 찾아도 걸린다
  const tagNames = (t: Task) => t.tagIds.map((id) => `#${tagsById.get(id)?.name ?? ''}`).join('\n')
  const index: Index = {
    projectsById: new Map(data.projects.map((p) => [p.id, p])),
    tagsById,
    progressByProject,
    searchText: new Map([
      ...data.projects.map((p) => [p.id, `${p.name}\n${p.memo}`.toLowerCase()] as const),
      ...data.tasks.map((t) => [t.id, `${t.title}\n${t.memo}\n${tagNames(t)}`.toLowerCase()] as const),
    ]),
  }
  indexes.set(data, index)
  return index
}

export const projectOf = (data: Data, projectId: string | null) =>
  projectId === null ? undefined : indexOf(data).projectsById.get(projectId)
export const progressOf = (data: Data, projectId: string): Progress =>
  indexOf(data).progressByProject.get(projectId) ?? { done: 0, total: 0 }
/** 할 일에 붙은 태그, 붙인 순서 */
const tagsOf = (data: Data, t: Task): Tag[] => {
  const { tagsById } = indexOf(data)
  return t.tagIds.flatMap((id) => tagsById.get(id) ?? [])
}
/** 지정한 리스트(null이면 미분류)의 진행 중 업무, 마감 순 */
export const openProjectsOf = (data: Data, areaId: string | null) =>
  data.projects.filter((p) => p.areaId === areaId && isOpenProject(p)).sort(byDue)

// ─── 줄 만들기 ───────────────────────────────────────────────

export function taskRow(data: Data, t: Task, today: ISODate): TaskRow {
  const project = projectOf(data, t.projectId)
  return {
    kind: 'task',
    id: t.id,
    title: t.title,
    done: isDone(t),
    scheduled: t.scheduled,
    time: t.time,
    priority: t.priority,
    tags: tagsOf(data, t),
    recurring: t.recurrence !== null,
    slipped: isSlipped(t, today),
    afterDue: isAfterDue(t, project),
    project: project ? { id: project.id, name: project.name, remaining: remaining(project.due, today) } : null,
  }
}

/** 캘린더처럼 업무 정보가 필요 없는 곳에서 쓰는 가벼운 판정 */
export const taskFlags = (data: Data, t: Task, today: ISODate) => ({
  done: isDone(t),
  slipped: isSlipped(t, today),
  afterDue: isAfterDue(t, projectOf(data, t.projectId)),
})

export function projectRow(data: Data, p: Project, today: ISODate): ProjectRow {
  const area = data.areas.find((a) => a.id === p.areaId)
  return {
    kind: 'project',
    id: p.id,
    title: p.name,
    done: !isOpenProject(p),
    area: area ? { id: area.id, name: area.name } : null,
    start: p.start,
    due: p.due,
    remaining: remaining(p.due, today),
    progress: progressOf(data, p.id),
  }
}

// ─── 범위 ────────────────────────────────────────────────────

function group(kind: GroupKind, rows: Row[], date?: ISODate): Group[] {
  return rows.length ? [{ kind, rows, ...(date ? { date } : {}) }] : []
}

export function scopeView(data: Data, scope: Scope, today: ISODate): ScopeView {
  // 완료된 업무에는 할 일을 새로 넣을 수 없으므로 입력창을 두지 않는다
  const project = scope.kind === 'project' ? projectOf(data, scope.projectId) : undefined
  const closed = project !== undefined && !isOpenProject(project)
  return { groups: groupsOf(data, scope, today), quickAdd: closed ? null : quickAddSpec(scope) }
}

/** 지워진 리스트·업무·태그를 가리키는 범위는 오늘로 돌린다. 나머지는 그대로 둔다. */
export function resolveScope(data: Data, scope: Scope): Scope {
  if (scope.kind === 'area' && !data.areas.some((a) => a.id === scope.areaId)) return { kind: 'today' }
  if (scope.kind === 'project' && !projectOf(data, scope.projectId)) return { kind: 'today' }
  if (scope.kind === 'tag' && !indexOf(data).tagsById.has(scope.tagId)) return { kind: 'today' }
  return scope
}

function groupsOf(data: Data, scope: Scope, today: ISODate): Group[] {
  const rowsOf = (tasks: Task[]) => tasks.map((t) => taskRow(data, t, today))
  const projectRows = (projects: Project[]) => projects.map((p) => projectRow(data, p, today))
  // 오늘·다음 7일이 함께 쓰는 그룹
  const slipped = () => group('slipped', rowsOf(data.tasks.filter((t) => isSlipped(t, today)).sort(bySchedule)))
  const openOn = (day: ISODate) => rowsOf(data.tasks.filter((t) => !isDone(t) && t.scheduled === day).sort(byTime))
  const doneToday = () => group('done', rowsOf(data.tasks.filter((t) => completedOn(t) === today).sort(byCompletedDesc)))

  switch (scope.kind) {
    case 'today':
      return [...slipped(), ...group('scheduled', openOn(today)), ...doneToday()]
    case 'next7': {
      const days = Array.from({ length: 7 }, (_, i) => addISODays(today, i))
      return [...slipped(), ...days.flatMap((d) => group('date', openOn(d), d)), ...doneToday()]
    }
    case 'deadlines': {
      const rows = projectRows(data.projects.filter(isOpenProject).sort(byDue))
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
      return group('open', projectRows(openProjectsOf(data, scope.areaId)))
    case 'unclassified':
      return group('open', projectRows(openProjectsOf(data, null)))
    case 'tag':
      return group('open', rowsOf(data.tasks.filter((t) => !isDone(t) && t.tagIds.includes(scope.tagId)).sort(bySchedule)))
    case 'completed':
      return completedGroups()
  }

  function taskList(tasks: Task[]): Group[] {
    return [
      ...group('open', rowsOf(tasks.filter((t) => !isDone(t)).sort(bySchedule))),
      ...group('done', rowsOf(tasks.filter(isDone).sort(byCompletedDesc))),
    ]
  }

  /** 완료한 날짜별로, 최근 것부터. 이미 시각 순으로 정렬돼 있으니 한 번 훑으며 붙어 있는 것끼리 묶는다. */
  function completedGroups(): Group[] {
    const done: { at: string; row: Row }[] = [
      ...data.projects.filter((p) => !isOpenProject(p)).map((p) => ({ at: p.completedAt!, row: projectRow(data, p, today) as Row })),
      ...data.tasks.filter(isDone).map((t) => ({ at: t.completedAt!, row: taskRow(data, t, today) as Row })),
    ].sort((a, b) => b.at.localeCompare(a.at))
    const groups: Group[] = []
    for (const { at, row } of done) {
      const day = at.slice(0, 10)
      const last = groups.at(-1)
      if (last?.date === day) last.rows.push(row)
      else groups.push({ kind: 'completedOn', date: day, rows: [row] })
    }
    return groups
  }
}

/** 항목이 속한 범위: 업무는 그 업무, 할 일은 소속 업무(없으면 기본함) */
export function homeScopeOf(data: Data, ref: { kind: 'project' | 'task'; id: string }): Scope {
  if (ref.kind === 'project') return { kind: 'project', projectId: ref.id }
  const task = data.tasks.find((t) => t.id === ref.id)
  return task?.projectId ? { kind: 'project', projectId: task.projectId } : { kind: 'inbox' }
}
