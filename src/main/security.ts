import { pathToFileURL } from 'node:url'
import { MENU_BAR_LIMIT, type MenuBarGroup, type MenuBarTask, type MenuBarView } from '../shared/domain'
import { LOGIN_ITEM_STATUSES, type LoginItemStatus } from '../shared/ipc'

/** 앱 화면이 어디서 오는지: 패키지 앱은 번들의 index.html, 개발 중에는 개발 서버 */
export type AppLocation = { indexFile: string; devUrl?: string }

function parse(url: string): URL | null {
  try {
    return new URL(url)
  } catch {
    return null
  }
}

/**
 * 창이 머물러도 되는 주소인가. preload 브리지(window.tasker)는 창에 붙어 있어서,
 * 다른 출처로 이동하면 그 페이지도 데이터를 읽고 쓸 수 있게 된다. 그래서 앱 화면 외에는 막는다.
 */
export function isAppUrl(url: string, app: AppLocation): boolean {
  const target = parse(url)
  if (!target) return false
  if (app.devUrl) return target.origin === new URL(app.devUrl).origin
  return target.protocol === 'file:' && target.pathname === pathToFileURL(app.indexFile).pathname
}

/** 외부 브라우저로 넘길 주소. http·https만 정규화해서 돌려주고, 나머지 스킴은 null. */
export function externalUrl(url: string): string | null {
  const target = parse(url)
  return target && (target.protocol === 'https:' || target.protocol === 'http:') ? target.href : null
}

// ─── 화면이 보낸 메뉴 막대 내용 ──────────────────────────────────

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isCount = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0
/** 묶음 순서: 오늘 범위처럼 밀린 할 일 → 오늘 */
const GROUP_ORDER: MenuBarGroup['kind'][] = ['slipped', 'scheduled']

/**
 * 할 일 한 줄. id·제목이 틀리면 null(메뉴 전체를 버린다).
 * 시각이 HH:mm이 아니면 그 시각만 null로 받는다. 할 일 하나의 시각 때문에 메뉴 전체가 멈추지 않게 한다
 */
function taskFrom(v: unknown): MenuBarTask | null {
  if (!isRecord(v)) return null
  const { id, title, time } = v
  if (typeof id !== 'string' || !id || typeof title !== 'string') return null
  return { id, title, time: typeof time === 'string' && /^\d{2}:\d{2}$/.test(time) ? time : null }
}

/**
 * 화면이 보낸 메뉴 막대 내용(도메인 menuBar 질의 결과)을 확인한다. 형식이 맞으면 아는 칸만 담은 새 값을, 틀리면 null을 돌려준다.
 * 메뉴 항목을 만들기 전에 거른다: 묶음은 밀린 할 일 → 오늘 순서로 한 번씩, 빈 묶음 없음, 할 일의 id·제목(시각은 HH:mm이 아니면 null로 받음),
 * 보이는 할 일은 MENU_BAR_LIMIT개까지(그보다 적으면 남은 수 없음), 보이는 수 + 남은 수 = 전체 수.
 */
export function menuBarViewFrom(value: unknown): MenuBarView | null {
  if (!isRecord(value) || !Array.isArray(value.groups) || !isCount(value.more) || !isCount(value.total)) return null
  const groups: MenuBarGroup[] = []
  let order = 0
  for (const g of value.groups) {
    if (!isRecord(g) || !Array.isArray(g.tasks) || g.tasks.length === 0) return null
    const at = GROUP_ORDER.indexOf(g.kind as MenuBarGroup['kind'])
    if (at < order) return null
    order = at + 1
    const tasks = g.tasks.map(taskFrom)
    if (tasks.some((t) => t === null)) return null
    groups.push({ kind: GROUP_ORDER[at], tasks: tasks as MenuBarTask[] })
  }
  const shown = groups.reduce((n, g) => n + g.tasks.length, 0)
  if (shown > MENU_BAR_LIMIT || (shown < MENU_BAR_LIMIT && value.more > 0) || shown + value.more !== value.total) return null
  return { groups, more: value.more, total: value.total }
}

// ─── 맥 켤 때 자동 실행 ──────────────────────────────────

/** 화면이 보낸 자동 실행 켜기·끄기. 참·거짓이 아니면 null(등록도 해제도 하지 않는다) */
export function openAtLoginFrom(value: unknown): boolean | null {
  return typeof value === 'boolean' ? value : null
}

/** 로그인 항목 상태로 읽을 수 있는 값인지. OS(Electron)가 준 값과 개발용 장치 TASKER_LOGIN_ITEM 값을 거른다 */
export function loginItemStatusFrom(value: unknown): LoginItemStatus | null {
  return LOGIN_ITEM_STATUSES.find((s) => s === value) ?? null
}
