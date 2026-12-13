import { type IpcRendererEvent, contextBridge, ipcRenderer } from "electron";
import type { Data, MenuBarView } from "../shared/domain";
import { type EditAction, type FileMenuAction, IPC, type MenuBarOpenTarget, type TaskerApi } from "../shared/ipc";

/**
 * main이 보내는 알림 하나를 듣는다. 돌려받은 함수를 부르면 그만 듣는다.
 * 화면에는 main이 보낸 값만 넘긴다. 이벤트 객체(안에 ipcRenderer가 있다)는 브리지 밖으로 내보내지 않는다.
 */
function listen(channel: string, onMessage: (value: unknown) => void): () => void {
  const handler = (_e: IpcRendererEvent, value: unknown) => onMessage(value);
  ipcRenderer.on(channel, handler);
  return () => {
    ipcRenderer.removeListener(channel, handler);
  };
}

const api: TaskerApi = {
  load: () => ipcRenderer.invoke(IPC.load),
  save: (data: Data) => ipcRenderer.invoke(IPC.save, data),
  saveSync: (data: Data) => ipcRenderer.sendSync(IPC.saveSync, data),
  onEdit: (listener) => listen(IPC.edit, (action) => listener(action as EditAction)),
  onOpenSettings: (listener) => listen(IPC.openSettings, () => listener()),
  sendMenuBar: (view: MenuBarView) => ipcRenderer.send(IPC.menuBar, view),
  onMenuBarCheck: (listener) => listen(IPC.menuBarCheck, (taskId) => listener(taskId as string)),
  onMenuBarOpen: (listener) => listen(IPC.menuBarOpen, (target) => listener(target as MenuBarOpenTarget)),
  getLoginItem: () => ipcRenderer.invoke(IPC.loginItemGet),
  setLoginItem: (on: boolean) => ipcRenderer.invoke(IPC.loginItemSet, on),
  openLoginItemsSettings: () => ipcRenderer.invoke(IPC.loginItemsSettingsOpen),
  onFileMenu: (listener) => listen(IPC.fileMenu, (action) => listener(action as FileMenuAction)),
  exportData: (data: Data) => ipcRenderer.invoke(IPC.exportData, data),
  openImportFile: () => ipcRenderer.invoke(IPC.importOpen),
  importData: (current: Data, incoming: Data) => ipcRenderer.invoke(IPC.importData, current, incoming),
};

contextBridge.exposeInMainWorld("tasker", api);
