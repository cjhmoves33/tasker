import { type IpcRendererEvent, contextBridge, ipcRenderer } from 'electron'
import type { Data } from '../shared/domain'
import { type EditAction, IPC, type TaskerApi } from '../shared/ipc'

const api: TaskerApi = {
  load: () => ipcRenderer.invoke(IPC.load),
  save: (data: Data) => ipcRenderer.invoke(IPC.save, data),
  saveSync: (data: Data) => ipcRenderer.sendSync(IPC.saveSync, data),
  onEdit: (listener) => {
    const handler = (_e: IpcRendererEvent, action: EditAction) => listener(action)
    ipcRenderer.on(IPC.edit, handler)
    return () => {
      ipcRenderer.removeListener(IPC.edit, handler)
    }
  },
  onOpenSettings: (listener) => {
    const handler = () => listener()
    ipcRenderer.on(IPC.openSettings, handler)
    return () => {
      ipcRenderer.removeListener(IPC.openSettings, handler)
    }
  },
}

contextBridge.exposeInMainWorld('tasker', api)
