import type { Data, MenuBarView } from "./domain";
import { isRecord } from "./isRecord";

/** IPC 결과. 실패는 예외 대신 이유를 담아 돌려준다(Electron이 예외 문구에 붙이는 접두어 없이). */
export type IpcResult<T = void> = { ok: true; value: T } | { ok: false; reason: string };

/** 돌려줄 값이 없는 IPC 결과인지. ok가 true면 value는 보지 않는다 */
export const isIpcResult = (v: unknown): v is IpcResult =>
  isRecord(v) && (v.ok === true || (v.ok === false && typeof v.reason === "string"));

/** 메뉴 막대 "편집"의 실행 취소·다시 실행 */
export type EditAction = "undo" | "redo";

/** 메뉴 막대 아이콘에서 창을 열 곳: 체크리스트 뷰의 오늘 범위("n개 더 보기"), 거기에 더해 빠른 추가 입력칸에 포커스("빠른 추가…") */
export type MenuBarOpenTarget = "today" | "quickAdd";

export const LOGIN_ITEM_STATUSES = ["enabled", "not-registered", "requires-approval", "not-found"] as const;
/**
 * 맥 켤 때 자동 실행: macOS 로그인 항목에서 읽은 Tasker의 상태(Electron `getLoginItemSettings().status`, 곧 `SMAppService.mainApp`의 상태).
 * 앱 데이터가 아니다. 켜져 있는 것은 'enabled'뿐이고, 'requires-approval'은 등록됐지만 시스템 설정에서 허용해야 하는 상태다.
 */
export type LoginItemStatus = (typeof LOGIN_ITEM_STATUSES)[number];

/** 파일 메뉴의 "내보내기…"·"가져오기…" */
export type FileMenuAction = "export" | "import";

/** 내보내기 결과: 고른 곳에 썼다 / 맥 저장 창에서 취소했다 */
export type ExportOutcome = "saved" | "canceled";

/** 부르면 그만 듣는다 */
type Unsubscribe = () => void;

/** preload가 window.tasker로 내보내는 브리지 */
export type TaskerApi = {
  load(): Promise<IpcResult<Data>>;
  save(data: Data): Promise<IpcResult>;
  /** 앱을 끝낼 때(창을 실제로 닫을 때) 마지막 저장용. 저장이 끝날 때까지 기다린다. */
  saveSync(data: Data): IpcResult;
  /** 메뉴 막대 "편집"에서 실행 취소·다시 실행을 고르면 알린다. */
  onEdit(listener: (action: EditAction) => void): Unsubscribe;
  /** 앱 메뉴의 "설정…"(⌘,)을 고르면 알린다. */
  onOpenSettings(listener: () => void): Unsubscribe;
  /** 메뉴 막대 아이콘의 메뉴 내용(도메인 menuBar 질의 결과)을 main에 보낸다. 답은 없다 */
  sendMenuBar(view: MenuBarView): void;
  /** 메뉴 막대 아이콘의 메뉴에서 할 일을 체크하면 그 id를 알린다. */
  onMenuBarCheck(listener: (taskId: string) => void): Unsubscribe;
  /** 메뉴 막대 아이콘의 "n개 더 보기"·"빠른 추가…": main이 창을 보인 뒤 열 곳을 알린다. */
  onMenuBarOpen(listener: (target: MenuBarOpenTarget) => void): Unsubscribe;
  /** 맥 켤 때 자동 실행: OS 로그인 항목에서 지금 상태를 읽는다 */
  getLoginItem(): Promise<IpcResult<LoginItemStatus>>;
  /** 맥 켤 때 자동 실행을 켜거나(등록) 끄고(해제), 곧바로 OS에서 다시 읽은 상태를 돌려준다. 켜졌는지는 돌려받은 상태로 판단한다 */
  setLoginItem(on: boolean): Promise<IpcResult<LoginItemStatus>>;
  /** 시스템 설정의 로그인 항목 화면을 연다 */
  openLoginItemsSettings(): Promise<IpcResult>;
  /**
   * 파일 메뉴의 "내보내기…"·"가져오기…"를 고르면 알린다. main이 창을 먼저 보인다.
   * 맥 파일 창에서 고른 경로는 main과 저장 모듈만 다룬다. 아래 셋 모두 경로를 화면에 돌려주지 않는다(실패 이유에도 없다).
   */
  onFileMenu(listener: (action: FileMenuAction) => void): Unsubscribe;
  /** 내보내기: 화면의 지금 데이터(저장을 기다리던 변경 포함)를 넘긴다. main이 맥 저장 창을 띄우고 고른 곳에 저장 파일과 같은 형식으로 쓴다 */
  exportData(data: Data): Promise<IpcResult<ExportOutcome>>;
  /** 가져오기 1단계: main이 맥 열기 창을 띄우고, 고른 파일을 불러오기와 같은 규칙으로 읽어 데이터를 돌려준다. 취소하면 null, 못 읽으면 실패(이유) */
  openImportFile(): Promise<IpcResult<Data | null>>;
  /** 가져오기 2단계(확인 뒤): 지금 데이터를 데이터 폴더에 사본으로 남기고 가져온 데이터로 바꿔 저장한다. 사본을 못 만들면 바꾸지 않는다 */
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

/** main이 앱 화면에 보내는 알림: 채널마다 보내는 값 */
export type AppEvents = {
  [IPC.edit]: EditAction;
  [IPC.openSettings]: undefined;
  [IPC.menuBarCheck]: string;
  [IPC.menuBarOpen]: MenuBarOpenTarget;
  [IPC.fileMenu]: FileMenuAction;
};
