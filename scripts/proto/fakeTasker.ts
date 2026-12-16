import { type Data, addISODays, daysBetween, emptyData, toISODate } from "../../src/shared/domain";
import type { IpcResult, TaskerApi } from "../../src/shared/ipc";
import { isRecord } from "../../src/shared/isRecord";
import seedText from "../capture/seed.json?raw";

const SEED_TODAY = "2026-12-13";
const DATE_VALUE = /"(\d{4}-\d{2}-\d{2})(T[\d:]{8})?"/g;

const ok = <T>(value: T): IpcResult<T> => ({ ok: true, value });
const macOnly = { ok: false, reason: "맥 기능은 프로토타입에서 되지 않습니다" } as const;
const neverFires = () => () => {};

const isData = (value: unknown): value is Data => isRecord(value) && value.version === emptyData().version;

function seedAroundToday(): Data {
  // 요일이 정해진 반복과 주말이 어긋나지 않게 주 단위로만 옮긴다
  const days = Math.round(daysBetween(SEED_TODAY, toISODate(new Date())) / 7) * 7;
  const shifted = seedText.replace(DATE_VALUE, (_, date: string, time = "") => `"${addISODays(date, days)}${time}"`);
  const data: unknown = JSON.parse(shifted);
  if (!isData(data)) throw new Error("표본 데이터의 형식 버전이 지금 앱과 다릅니다");
  return data;
}

const fakeTasker: TaskerApi = {
  load: () => Promise.resolve(ok(seedAroundToday())),
  save: () => Promise.resolve(ok(undefined)),
  saveSync: () => ok(undefined),
  importData: () => Promise.resolve(ok(undefined)),
  onEdit: neverFires,
  onOpenSettings: neverFires,
  onFileMenu: neverFires,
  sendMenuBar: () => {},
  onMenuBarCheck: neverFires,
  onMenuBarOpen: neverFires,
  getLoginItem: () => Promise.resolve(macOnly),
  setLoginItem: () => Promise.resolve(macOnly),
  openLoginItemsSettings: () => Promise.resolve(macOnly),
  exportData: () => Promise.resolve(macOnly),
  openImportFile: () => Promise.resolve(macOnly),
  getAiConnection: () => Promise.resolve(macOnly),
  setAiConnection: () => Promise.resolve(macOnly),
  onAiQuestion: neverFires,
  sendAiReady: () => {},
  sendAiAnswer: () => {},
};

window.tasker = fakeTasker;
