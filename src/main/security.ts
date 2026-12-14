import { pathToFileURL } from "node:url";
import { type MenuBarGroup, type MenuBarTask, type MenuBarView, TODAY_GROUPS } from "../shared/domain";
import { LOGIN_ITEM_STATUSES, type LoginItemStatus } from "../shared/ipc";
import { isRecord } from "../shared/isRecord";

/** 앱 화면이 어디서 오는지: 패키지 앱은 번들의 index.html, 개발 중에는 개발 서버 */
export type AppLocation = { indexFile: string; devUrl?: string };

/**
 * 창이 머물러도 되는 주소인가. preload 브리지(window.tasker)는 창에 붙어 있어서,
 * 다른 출처로 이동하면 그 페이지도 데이터를 읽고 쓸 수 있게 된다. 그래서 앱 화면 외에는 막는다.
 */
export function isAppUrl(url: string, app: AppLocation): boolean {
  const target = URL.parse(url);
  if (!target) return false;
  if (app.devUrl) return target.origin === new URL(app.devUrl).origin;
  return target.protocol === "file:" && target.pathname === pathToFileURL(app.indexFile).pathname;
}

/** 외부 브라우저로 넘길 주소. http·https만 정규화해서 돌려주고, 나머지 스킴은 null. */
export function externalUrl(url: string): string | null {
  const target = URL.parse(url);
  return target && (target.protocol === "https:" || target.protocol === "http:") ? target.href : null;
}

const isCount = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0;

function taskFrom(v: unknown): MenuBarTask | null {
  if (!isRecord(v)) return null;
  const { id, title, time } = v;
  if (typeof id !== "string" || typeof title !== "string" || (time !== null && typeof time !== "string")) return null;
  return { id, title, time };
}

/**
 * 화면이 보낸 메뉴 막대 아이콘의 메뉴 내용(도메인 menuBar 질의 결과)을 확인한다. 형식이 맞으면 아는 칸만 담은 새 값을, 틀리면 null을 돌려준다.
 */
export function menuBarViewFrom(value: unknown): MenuBarView | null {
  if (!isRecord(value) || !Array.isArray(value.groups) || !isCount(value.more) || !isCount(value.total)) return null;
  const groups: MenuBarGroup[] = [];
  for (const g of value.groups) {
    if (!isRecord(g) || !Array.isArray(g.tasks)) return null;
    const kind = TODAY_GROUPS.find((k) => k === g.kind);
    const tasks = g.tasks.map(taskFrom).filter((t) => t !== null);
    if (!kind || tasks.length !== g.tasks.length) return null;
    groups.push({ kind, tasks });
  }
  return { groups, more: value.more, total: value.total };
}

/** 화면이 보낸 자동 실행 켜기·끄기. 참·거짓이 아니면 null(등록도 해제도 하지 않는다) */
export function openAtLoginFrom(value: unknown): boolean | null {
  return typeof value === "boolean" ? value : null;
}

export function loginItemStatusFrom(value: unknown): LoginItemStatus | null {
  return LOGIN_ITEM_STATUSES.find((s) => s === value) ?? null;
}
