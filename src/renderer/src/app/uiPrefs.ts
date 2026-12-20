import { CALENDAR_PERIODS, type CalendarPeriod } from "../views/CalendarView";
import { SIDEBAR_SIZE } from "./panelLayout";

function readPref<T>(key: string, parse: (saved: string | null) => T, fallback: T): T {
  try {
    return parse(localStorage.getItem(key));
  } catch {
    return fallback;
  }
}

function writePrefBestEffort(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {}
}

const CALENDAR_PERIOD_KEY = "tasker.calendarPeriod";

export function loadCalendarPeriod(): CalendarPeriod {
  return readPref(CALENDAR_PERIOD_KEY, (saved) => CALENDAR_PERIODS.find((p) => p === saved) ?? "month", "month");
}

export function saveCalendarPeriod(period: CalendarPeriod): void {
  writePrefBestEffort(CALENDAR_PERIOD_KEY, period);
}

export const SIDEBAR_SIZE_KEY = "tasker.sidebar";
export const DETAIL_SIZE_KEY = "tasker.detailPanel";
const SIDEBAR_COLLAPSED_KEY = "tasker.sidebarCollapsed";

export function loadSidebarWidthSavedBeforeDrag(): number {
  return readPref(
    `astryx-resizable:${SIDEBAR_SIZE_KEY}`,
    (saved) => {
      const region: unknown = JSON.parse(saved ?? "null");
      const isSized = typeof region === "object" && region !== null && "size" in region;
      return isSized && typeof region.size === "number" ? region.size : SIDEBAR_SIZE.default;
    },
    SIDEBAR_SIZE.default,
  );
}

export function loadSidebarCollapsed(): boolean {
  return readPref(SIDEBAR_COLLAPSED_KEY, (saved) => saved === "true", false);
}

export function saveSidebarCollapsed(isCollapsed: boolean): void {
  writePrefBestEffort(SIDEBAR_COLLAPSED_KEY, String(isCollapsed));
}

const TIMELINE_FOLDED_KEY = "tasker.timelineFolded";

export function loadTimelineFolded(): ReadonlySet<string> {
  const none: ReadonlySet<string> = new Set();
  return readPref(
    TIMELINE_FOLDED_KEY,
    (saved) => {
      const keys: unknown = JSON.parse(saved ?? "[]");
      return Array.isArray(keys) ? new Set(keys.filter((key) => typeof key === "string")) : none;
    },
    none,
  );
}

export function saveTimelineFolded(folded: ReadonlySet<string>): void {
  writePrefBestEffort(TIMELINE_FOLDED_KEY, JSON.stringify([...folded]));
}
