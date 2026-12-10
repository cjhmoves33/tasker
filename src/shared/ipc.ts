import type { Data } from './domain'

/** IPC 결과. 실패는 예외 대신 이유를 담아 돌려준다(Electron이 예외 문구에 붙이는 접두어 없이). */
export type IpcResult<T = void> = ({ ok: true } & (T extends void ? unknown : { value: T })) | { ok: false; reason: string }

/** 메뉴 막대 "편집"의 실행 취소·다시 실행 */
export type EditAction = 'undo' | 'redo'

/** preload가 window.tasker로 내보내는 브리지 */
export type TaskerApi = {
  load(): Promise<IpcResult<Data>>
  save(data: Data): Promise<IpcResult>
  /** 창이 닫힐 때 마지막 저장용. 저장이 끝날 때까지 기다린다. */
  saveSync(data: Data): IpcResult
  /** 메뉴 막대 "편집"에서 실행 취소·다시 실행을 고르면 알린다. 돌려받은 함수를 부르면 그만 듣는다. */
  onEdit(listener: (action: EditAction) => void): () => void
}

export const IPC = {
  load: 'tasker:load',
  save: 'tasker:save',
  saveSync: 'tasker:save-sync',
  edit: 'tasker:edit',
} as const
