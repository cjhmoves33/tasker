import { contextBridge, ipcRenderer } from 'electron'
import type { Data } from '../shared/domain'
import { IPC, type TaskerApi } from '../shared/ipc'

const api: TaskerApi = {
  load: () => ipcRenderer.invoke(IPC.load),
  save: (data: Data) => ipcRenderer.invoke(IPC.save, data),
  saveSync: (data: Data) => {
    ipcRenderer.sendSync(IPC.saveSync, data)
  },
}

contextBridge.exposeInMainWorld('tasker', api)
