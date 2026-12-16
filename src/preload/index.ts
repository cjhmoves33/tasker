import { type IpcRendererEvent, contextBridge, ipcRenderer } from "electron";
import { type AppEvents, IPC, type TaskerApi, isIpcResult } from "../shared/ipc";

// 이벤트 객체에는 ipcRenderer가 들어 있어 화면에 넘기지 않는다.
function listen<C extends keyof AppEvents>(channel: C, onMessage: (value: AppEvents[C]) => void): () => void {
  const handler = (_e: IpcRendererEvent, value: AppEvents[C]) => onMessage(value);
  ipcRenderer.on(channel, handler);
  return () => {
    ipcRenderer.removeListener(channel, handler);
  };
}

const api: TaskerApi = {
  load: () => ipcRenderer.invoke(IPC.load),
  save: (data) => ipcRenderer.invoke(IPC.save, data),
  saveSync: (data) => {
    const reply: unknown = ipcRenderer.sendSync(IPC.saveSync, data);
    return isIpcResult(reply) ? reply : { ok: false, reason: "저장 결과를 알 수 없습니다" };
  },
  onEdit: (listener) => listen(IPC.edit, listener),
  onOpenSettings: (listener) => listen(IPC.openSettings, () => listener()),
  sendMenuBar: (view) => ipcRenderer.send(IPC.menuBar, view),
  onMenuBarCheck: (listener) => listen(IPC.menuBarCheck, listener),
  onMenuBarOpen: (listener) => listen(IPC.menuBarOpen, listener),
  getLoginItem: () => ipcRenderer.invoke(IPC.loginItemGet),
  setLoginItem: (on) => ipcRenderer.invoke(IPC.loginItemSet, on),
  openLoginItemsSettings: () => ipcRenderer.invoke(IPC.loginItemsSettingsOpen),
  onFileMenu: (listener) => listen(IPC.fileMenu, listener),
  exportData: (data) => ipcRenderer.invoke(IPC.exportData, data),
  openImportFile: () => ipcRenderer.invoke(IPC.importOpen),
  importData: (current, incoming) => ipcRenderer.invoke(IPC.importData, current, incoming),
  getAiConnection: () => ipcRenderer.invoke(IPC.aiConnectionGet),
  setAiConnection: (on) => ipcRenderer.invoke(IPC.aiConnectionSet, on),
  onAiQuestion: (listener) => listen(IPC.aiQuestion, listener),
  sendAiReady: () => ipcRenderer.send(IPC.aiReady),
  sendAiAnswer: (id, answer) => ipcRenderer.send(IPC.aiAnswer, id, answer),
};

contextBridge.exposeInMainWorld("tasker", api);
