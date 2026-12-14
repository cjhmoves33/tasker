import type { Data, MenuBarView } from "./domain";
import { isRecord } from "./isRecord";

/** IPC 결과. 실패는 예외 대신 이유를 담아 돌려준다(Electron이 예외 문구에 붙이는 접두어 없이). */
export type IpcResult<T = void> = { ok: true; value: T } | { ok: false; reason: string };

export const isIpcResult = (v: unknown): v is IpcResult =>
  isRecord(v) && (v.ok === true || (v.ok === false && typeof v.reason === "string"));

export type EditAction = "undo" | "redo";

export type MenuBarOpenTarget = "today" | "quickAdd";

export const LOGIN_ITEM_STATUSES = ["enabled", "not-registered", "requires-approval", "not-found"] as const;
export type LoginItemStatus = (typeof LOGIN_ITEM_STATUSES)[number];

export type FileMenuAction = "export" | "import";

export type ExportOutcome = "saved" | "canceled";

type Unsubscribe = () => void;

export type TaskerApi = {
  load(): Promise<IpcResult<Data>>;
  save(data: Data): Promise<IpcResult>;
  saveSync(data: Data): IpcResult;
  onEdit(listener: (action: EditAction) => void): Unsubscribe;
  onOpenSettings(listener: () => void): Unsubscribe;
  sendMenuBar(view: MenuBarView): void;
  onMenuBarCheck(listener: (taskId: string) => void): Unsubscribe;
  onMenuBarOpen(listener: (target: MenuBarOpenTarget) => void): Unsubscribe;
  getLoginItem(): Promise<IpcResult<LoginItemStatus>>;
  setLoginItem(on: boolean): Promise<IpcResult<LoginItemStatus>>;
  openLoginItemsSettings(): Promise<IpcResult>;
  onFileMenu(listener: (action: FileMenuAction) => void): Unsubscribe;
  exportData(data: Data): Promise<IpcResult<ExportOutcome>>;
  openImportFile(): Promise<IpcResult<Data | null>>;
  importData(current: Data, incoming: Data): Promise<IpcResult>;
};

export const IPC = {
  load: "tasker:load",
  save: "tasker:save",
  saveSync: "tasker:save-sync",
  edit: "tasker:edit",
  openSettings: "tasker:open-settings",
  menuBar: "tasker:menu-bar",
  menuBarCheck: "tasker:menu-bar-check",
  menuBarOpen: "tasker:menu-bar-open",
  loginItemGet: "tasker:login-item-get",
  loginItemSet: "tasker:login-item-set",
  loginItemsSettingsOpen: "tasker:login-items-settings-open",
  fileMenu: "tasker:file-menu",
  exportData: "tasker:export-data",
  importOpen: "tasker:import-open",
  importData: "tasker:import-data",
} as const;

export type AppEvents = {
  [IPC.edit]: EditAction;
  [IPC.openSettings]: undefined;
  [IPC.menuBarCheck]: string;
  [IPC.menuBarOpen]: MenuBarOpenTarget;
  [IPC.fileMenu]: FileMenuAction;
};
