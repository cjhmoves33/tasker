import { pathToFileURL } from "node:url";
import type { MenuBarGroup, MenuBarTask, MenuBarView } from "../shared/domain";
import { LOGIN_ITEM_STATUSES, type LoginItemStatus } from "../shared/ipc";
import { isRecord } from "../shared/isRecord";

/** 앱 화면이 어디서 오는지: 패키지 앱은 번들의 index.html, 개발 중에는 개발 서버 */
export type AppLocation = { indexFile: string; devUrl?: string };

function parse(url: string): URL | null {
  try {
    return new URL(url);
  } catch {
    return null;
  }
}

/**
 * 창이 머물러도 되는 주소인가. preload 브리지(window.tasker)는 창에 붙어 있어서,
 * 다른 출처로 이동하면 그 페이지도 데이터를 읽고 쓸 수 있게 된다. 그래서 앱 화면 외에는 막는다.
 */
export function isAppUrl(url: string, app: AppLocation): boolean {
  const target = parse(url);
  if (!target) return false;
  if (app.devUrl) return target.origin === new URL(app.devUrl).origin;
  return target.protocol === "file:" && target.pathname === pathToFileURL(app.indexFile).pathname;
}

/** 외부 브라우저로 넘길 주소. http·https만 정규화해서 돌려주고, 나머지 스킴은 null. */
export function externalUrl(url: string): string | null {
  const target = parse(url);
  return target && (target.protocol === "https:" || target.protocol === "http:") ? target.href : null;
}

// ─── 화면이 보낸 메뉴 막대 내용 ──────────────────────────────────

const isCount = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0;
/** 메뉴가 머리 글자를 아는 묶음 종류 */
const GROUP_KINDS: readonly MenuBarGroup["kind"][] = ["slipped", "scheduled"];

/** 할 일 한 줄: id·제목은 문자열, 시각은 문자열 또는 null. 틀리면 null(메뉴 전체를 버린다) */
function taskFrom(v: unknown): MenuBarTask | null {
  if (!isRecord(v)) return null;
  const { id, title, time } = v;
  if (typeof id !== "string" || typeof title !== "string" || (time !== null && typeof time !== "string")) return null;
  return { id, title, time };
}

/**
 * 화면이 보낸 메뉴 막대 내용(도메인 menuBar 질의 결과)을 확인한다. 형식이 맞으면 아는 칸만 담은 새 값을, 틀리면 null을 돌려준다.
 * 메뉴 항목을 안전하게 만드는 데 필요한 것만 본다: 묶음 배열, 묶음 종류는 아는 값, 할 일의 id·제목은 문자열, 시각은 문자열 또는 null,
 * 개수(more·total)는 0 이상 정수. 묶음 순서·개수 산술·시각 형식 같은 질의 결과의 속은 다시 확인하지 않는다.
 * 질의가 바뀌었을 때 메뉴가 조용히 멈추지 않게 하려는 것이다. 시각은 메뉴 글자일 뿐이라 받은 글자 그대로 쓴다
 */
export function menuBarViewFrom(value: unknown): MenuBarView | null {
  if (!isRecord(value) || !Array.isArray(value.groups) || !isCount(value.more) || !isCount(value.total)) return null;
  const groups: MenuBarGroup[] = [];
  for (const g of value.groups) {
    if (!isRecord(g) || !Array.isArray(g.tasks)) return null;
    const kind = GROUP_KINDS.find((k) => k === g.kind);
    const tasks = g.tasks.map(taskFrom);
    if (!kind || tasks.some((t) => t === null)) return null;
    groups.push({ kind, tasks: tasks as MenuBarTask[] });
  }
  return { groups, more: value.more, total: value.total };
}

// ─── 맥 켤 때 자동 실행 ──────────────────────────────────

/** 화면이 보낸 자동 실행 켜기·끄기. 참·거짓이 아니면 null(등록도 해제도 하지 않는다) */
export function openAtLoginFrom(value: unknown): boolean | null {
  return typeof value === "boolean" ? value : null;
}

/** 로그인 항목 상태로 읽을 수 있는 값인지. OS(Electron)가 준 값과 개발용 장치 TASKER_LOGIN_ITEM 값을 거른다 */
export function loginItemStatusFrom(value: unknown): LoginItemStatus | null {
  return LOGIN_ITEM_STATUSES.find((s) => s === value) ?? null;
}
