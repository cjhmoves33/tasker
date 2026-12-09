import type { Data } from './domain'

/** preload가 window.tasker로 내보내는 브리지 */
export type TaskerApi = {
  load(): Promise<Data>
  save(data: Data): Promise<void>
  /** 창이 닫힐 때 마지막 저장용. 저장이 끝날 때까지 기다린다. */
  saveSync(data: Data): void
}

export const IPC = {
  load: 'tasker:load',
  save: 'tasker:save',
  saveSync: 'tasker:save-sync',
} as const
