import { pathToFileURL } from "node:url";
import { type MenuBarGroup, type MenuBarTask, type MenuBarView, TODAY_GROUPS } from "../shared/domain";
import { LOGIN_ITEM_STATUSES, type LoginItemStatus } from "../shared/ipc";
import { isRecord } from "../shared/isRecord";

export type AppLocation = { kind: "bundle"; indexFile: string } | { kind: "devServer"; url: string };

export function isAppUrl(url: string, app: AppLocation): boolean {
  const target = URL.parse(url);
  if (!target) return false;
  if (app.kind === "devServer") return target.origin === new URL(app.url).origin;
  return target.protocol === "file:" && target.pathname === pathToFileURL(app.indexFile).pathname;
}

const OPENED_OUTSIDE = new Set(["https:", "http:", "mailto:", "tel:"]);

export function externalUrl(url: string): string | null {
  const target = URL.parse(url);
  return target && OPENED_OUTSIDE.has(target.protocol) ? target.href : null;
}

const isCount = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0;

function taskFrom(v: unknown): MenuBarTask | null {
  if (!isRecord(v)) return null;
  const { id, title, time } = v;
  if (typeof id !== "string" || typeof title !== "string" || (time !== null && typeof time !== "string")) return null;
  return { id, title, time };
}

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

export function openAtLoginFrom(value: unknown): boolean | null {
  return typeof value === "boolean" ? value : null;
}

export function loginItemStatusFrom(value: unknown): LoginItemStatus | null {
  return LOGIN_ITEM_STATUSES.find((s) => s === value) ?? null;
}
