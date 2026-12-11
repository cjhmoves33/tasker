import type { Data, MenuBarView } from './domain'

/** IPC 결과. 실패는 예외 대신 이유를 담아 돌려준다(Electron이 예외 문구에 붙이는 접두어 없이). */
export type IpcResult<T = void> = ({ ok: true } & (T extends void ? unknown : { value: T })) | { ok: false; reason: string }

/** 메뉴 막대 "편집"의 실행 취소·다시 실행 */
export type EditAction = 'undo' | 'redo'

/** 메뉴 막대 아이콘에서 창을 열 곳: 체크리스트 뷰의 오늘 범위("n개 더 보기"), 거기에 더해 빠른 추가 입력칸에 포커스("빠른 추가…") */
export type MenuBarOpenTarget = 'today' | 'quickAdd'

/**
 * 맥 켤 때 자동 실행: macOS 로그인 항목에서 읽은 Tasker의 상태(Electron `getLoginItemSettings().status`, 곧 `SMAppService.mainApp`의 상태).
 * 앱 데이터가 아니다. 켜져 있는 것은 'enabled'뿐이고, 'requires-approval'은 등록됐지만 시스템 설정에서 허용해야 하는 상태다.
 */
export type LoginItemStatus = 'enabled' | 'not-registered' | 'requires-approval' | 'not-found'
export const LOGIN_ITEM_STATUSES: readonly LoginItemStatus[] = ['enabled', 'not-registered', 'requires-approval', 'not-found']

/** preload가 window.tasker로 내보내는 브리지 */
export type TaskerApi = {
  load(): Promise<IpcResult<Data>>
  save(data: Data): Promise<IpcResult>
  /** 앱을 끝낼 때(창을 실제로 닫을 때) 마지막 저장용. 저장이 끝날 때까지 기다린다. */
  saveSync(data: Data): IpcResult
  /** 메뉴 막대 "편집"에서 실행 취소·다시 실행을 고르면 알린다. 돌려받은 함수를 부르면 그만 듣는다. */
  onEdit(listener: (action: EditAction) => void): () => void
  /** 앱 메뉴의 "설정…"(⌘,)을 고르면 알린다. 화면은 새 창 없이 설정 화면을 띄운다. 돌려받은 함수를 부르면 그만 듣는다. */
  onOpenSettings(listener: () => void): () => void
  /** 메뉴 막대 아이콘의 메뉴 내용(도메인 menuBar 질의 결과)을 main에 보낸다. 데이터나 오늘이 바뀔 때마다 보낸다. 답은 없다 */
  sendMenuBar(view: MenuBarView): void
  /** 메뉴 막대 아이콘의 메뉴에서 할 일을 체크하면 그 id를 알린다. 화면이 체크 명령을 적용한다. 돌려받은 함수를 부르면 그만 듣는다. */
  onMenuBarCheck(listener: (taskId: string) => void): () => void
  /** 메뉴 막대 아이콘의 "n개 더 보기"·"빠른 추가…": main이 창을 보인 뒤 열 곳을 알린다. 돌려받은 함수를 부르면 그만 듣는다. */
  onMenuBarOpen(listener: (target: MenuBarOpenTarget) => void): () => void
  /** 맥 켤 때 자동 실행: OS 로그인 항목에서 지금 상태를 읽는다. 설정 화면을 열 때마다 부른다 */
  getLoginItem(): Promise<IpcResult<LoginItemStatus>>
  /** 맥 켤 때 자동 실행을 켜거나(등록) 끄고(해제), 곧바로 OS에서 다시 읽은 상태를 돌려준다. 켜졌는지는 돌려받은 상태로 판단한다 */
  setLoginItem(on: boolean): Promise<IpcResult<LoginItemStatus>>
  /** 시스템 설정의 로그인 항목 화면을 연다(자동 실행을 켜지 못했을 때의 안내 버튼) */
  openLoginItemsSettings(): Promise<IpcResult>
}

export const IPC = {
  load: 'tasker:load',
  save: 'tasker:save',
  saveSync: 'tasker:save-sync',
  edit: 'tasker:edit',
  openSettings: 'tasker:open-settings',
  menuBar: 'tasker:menu-bar',
  menuBarCheck: 'tasker:menu-bar-check',
  menuBarOpen: 'tasker:menu-bar-open',
  loginItemGet: 'tasker:login-item-get',
  loginItemSet: 'tasker:login-item-set',
  loginItemsSettingsOpen: 'tasker:login-items-settings-open',
} as const
