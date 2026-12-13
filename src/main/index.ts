import { basename, join } from "node:path";
import {
  BrowserWindow,
  type IpcMainEvent,
  type IpcMainInvokeEvent,
  Menu,
  type OpenDialogOptions,
  type SaveDialogOptions,
  app,
  dialog,
  ipcMain,
  nativeTheme,
  shell,
} from "electron";
import { type AppEvents, type EditAction, type ExportOutcome, IPC, type IpcResult } from "../shared/ipc";
import { backupFileName } from "./backupFile";
import { LOGIN_ITEMS_SETTINGS_URL, createLoginItem } from "./loginItem";
import { createMenuBarIcon } from "./menuBarIcon";
import { createPersistence } from "./persistence";
import { type AppLocation, externalUrl, isAppUrl, menuBarViewFrom, openAtLoginFrom } from "./security";

const devEnv = (name: string): string | undefined => (app.isPackaged ? undefined : process.env[name]);

const devDataDir = devEnv("TASKER_DATA_DIR");
const dataDir = devDataDir ?? app.getPath("userData");
// 데이터 폴더를 바꿨으면 Chromium 저장소(화면 설정을 두는 localStorage 등)도 그 안으로 옮긴다.
// 개발·확인 실행이 실제 앱의 화면 설정(마지막에 본 캘린더 뷰)을 바꾸지 않게 한다.
if (devDataDir) app.setPath("userData", join(devDataDir, "chromium"));
const persistence = createPersistence({ dir: dataDir, now: () => new Date() });

const initialState = devEnv("TASKER_STATE");
const isHidden = devEnv("TASKER_HIDDEN") === "1";

const appLocation: AppLocation = {
  indexFile: join(__dirname, "../renderer/index.html"),
  devUrl: devEnv("ELECTRON_RENDERER_URL"),
};

function checkFromApp(e: IpcMainEvent | IpcMainInvokeEvent): void {
  const url = e.senderFrame?.url ?? "";
  if (!isAppUrl(url, appLocation)) throw new Error(`앱 화면이 아닌 곳의 요청을 거부했습니다: ${url}`);
}
function failed(err: unknown): { ok: false; reason: string } {
  console.error("[ipc]", err);
  return { ok: false, reason: err instanceof Error ? err.message : String(err) };
}

function fromApp<T>(e: IpcMainEvent | IpcMainInvokeEvent, work: () => T): IpcResult<T> {
  try {
    checkFromApp(e);
    return { ok: true, value: work() };
  } catch (err) {
    return failed(err);
  }
}

async function fromAppAsync<T>(e: IpcMainInvokeEvent, work: () => Promise<T>): Promise<IpcResult<T>> {
  try {
    checkFromApp(e);
    return { ok: true, value: await work() };
  } catch (err) {
    return failed(err);
  }
}

ipcMain.handle(IPC.load, (e) => fromApp(e, () => persistence.load()));
ipcMain.handle(IPC.save, (e, data: unknown) => fromApp(e, () => persistence.save(data)));
// 앱을 끝낼 때(창을 실제로 닫을 때)의 동기 저장. fromApp이 예외를 결과로 바꾸므로 반드시 응답해서 화면이 멈추지 않는다.
ipcMain.on(IPC.saveSync, (e, data: unknown) => {
  e.returnValue = fromApp(e, () => persistence.save(data));
});

function openOutside(url: string, reason: string): void {
  const target = externalUrl(url);
  if (isHidden) console.log(`[${reason}]`, url);
  else if (target) void shell.openExternal(target);
}

app.on("web-contents-created", (_e, contents) => {
  // 다른 출처로 이동하면 그 페이지에도 preload 브리지(window.tasker)가 붙는다.
  contents.on("will-navigate", (event, url) => {
    if (isAppUrl(url, appLocation)) return;
    event.preventDefault();
    openOutside(url, "blocked-navigation");
  });
  contents.setWindowOpenHandler(({ url }) => {
    openOutside(url, "blocked-window-open");
    return { action: "deny" };
  });
});

// 기본 역할(role: 'undo')은 입력칸의 글자만 다루므로 쓰지 않고 화면에 알린다.
function sendEdit(action: EditAction): void {
  const contents = BrowserWindow.getFocusedWindow()?.webContents;
  if (!contents) return;
  if (contents.isDevToolsFocused()) contents.devToolsWebContents?.[action]();
  else contents.send(IPC.edit, action);
}

function setAppMenu(): void {
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        label: app.name,
        submenu: [
          { role: "about", label: `${app.name}에 관하여` },
          { type: "separator" },
          { label: "설정…", accelerator: "CmdOrCtrl+,", click: () => showAndSend(IPC.openSettings, undefined) },
          { type: "separator" },
          { role: "services", label: "서비스" },
          { type: "separator" },
          { role: "hide", label: `${app.name} 가리기` },
          { role: "hideOthers", label: "기타 가리기" },
          { role: "unhide", label: "모두 보기" },
          { type: "separator" },
          { role: "quit", label: `${app.name} 종료` },
        ],
      },
      {
        label: "파일",
        submenu: [
          { label: "내보내기…", click: () => showAndSend(IPC.fileMenu, "export") },
          { label: "가져오기…", click: () => showAndSend(IPC.fileMenu, "import") },
          { type: "separator" },
          { role: "close", label: "윈도우 닫기" },
        ],
      },
      {
        label: "편집",
        submenu: [
          { label: "실행 취소", accelerator: "CmdOrCtrl+Z", click: () => sendEdit("undo") },
          { label: "다시 실행", accelerator: "Shift+CmdOrCtrl+Z", click: () => sendEdit("redo") },
          { type: "separator" },
          { role: "cut", label: "오려두기" },
          { role: "copy", label: "복사하기" },
          { role: "paste", label: "붙여넣기" },
          { role: "selectAll", label: "모두 선택" },
        ],
      },
      {
        label: "보기",
        submenu: [
          { role: "reload", label: "다시 로드" },
          { role: "forceReload", label: "강제로 다시 로드" },
          ...(app.isPackaged ? [] : [{ role: "toggleDevTools", label: "개발자 도구" } as const]),
          { type: "separator" },
          { role: "resetZoom", label: "실제 크기" },
          { role: "zoomIn", label: "확대" },
          { role: "zoomOut", label: "축소" },
          { type: "separator" },
          { role: "togglefullscreen", label: "전체 화면" },
        ],
      },
      {
        label: "윈도우",
        role: "windowMenu",
        submenu: [
          { role: "minimize", label: "최소화" },
          { role: "zoom", label: "확대/축소" },
          { type: "separator" },
          { role: "front", label: "모두 앞으로 가져오기" },
        ],
      },
    ]),
  );
}

let mainWindow: BrowserWindow | null = null;
// 종료 경로(⌘Q, 앱 메뉴 "Tasker 종료", Dock의 "종료", 로그아웃·시스템 종료, app.quit())는 모두 before-quit을 먼저 보낸다.
let quitting = false;

function showWindow(): void {
  if (isHidden || !mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
}

function sendToApp<C extends keyof AppEvents>(channel: C, value: AppEvents[C]): void {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(channel, value);
}

function showAndSend<C extends keyof AppEvents>(channel: C, value: AppEvents[C]): void {
  showWindow();
  sendToApp(channel, value);
}

function hideInsteadOfClosing(win: BrowserWindow): void {
  win.on("close", (event) => {
    if (quitting) return;
    event.preventDefault();
    // 전체 화면 창을 그대로 숨기면 macOS에 빈 전체 화면 공간이 남을 수 있다. 전체 화면을 먼저 끝내고 숨긴다.
    if (win.isFullScreen()) {
      win.once("leave-full-screen", () => win.hide());
      win.setFullScreen(false);
    } else {
      win.hide();
    }
  });
  win.on("closed", () => {
    if (mainWindow === win) mainWindow = null;
  });
}

function createWindow(): void {
  const width = 1320;
  const height = 860;
  const win = new BrowserWindow({
    width,
    height,
    minWidth: 960,
    minHeight: 600,
    show: !isHidden,
    enableLargerThanScreen: isHidden,
    title: "Tasker",
    webPreferences: {
      preload: join(__dirname, "../preload/index.js"),
      // 숨긴 화면의 타이머를 늦추지 않는다. 창이 숨은 동안에도 1분마다 오늘을 다시 계산하고(메뉴 막대 아이콘이 자정 뒤에 바뀜),
      // 300ms 묶음 저장도 제때 보낸다.
      backgroundThrottling: false,
    },
  });
  // 숨긴 창은 화면이 작아도 이 크기를 지킨다. 시나리오의 끌기 거리와 창 폭 조건이 이 크기를 기준으로 쓰였고,
  // 화면이 작은 맥(#30의 GitHub 맥 시험에서는 1024×768)에서도 같은 크기로 돌아야 한다. macOS는 처음 만들 때 창을 화면에 맞춰 줄이므로,
  // enableLargerThanScreen을 켜고 만든 뒤에 크기를 다시 정한다.
  if (isHidden) win.setSize(width, height);
  mainWindow = win;
  hideInsteadOfClosing(win);

  const query = initialState ? { state: initialState } : undefined;
  if (appLocation.devUrl) {
    const url = new URL(appLocation.devUrl);
    if (initialState) url.searchParams.set("state", initialState);
    void win.loadURL(url.href);
  } else {
    void win.loadFile(appLocation.indexFile, { query });
  }
}

let menuBarIcon: ReturnType<typeof createMenuBarIcon> | null = null;

ipcMain.on(IPC.menuBar, (e, value: unknown) => {
  fromApp(e, () => {
    const view = menuBarViewFrom(value);
    if (!view) throw new Error("형식이 맞지 않는 메뉴 막대 아이콘의 메뉴 내용을 받아 쓰지 않았습니다");
    menuBarIcon?.update(view);
  });
});

const loginItem = createLoginItem({ isPackaged: app.isPackaged, devStatusWhenOn: devEnv("TASKER_LOGIN_ITEM") });

ipcMain.handle(IPC.loginItemGet, (e) => fromApp(e, () => loginItem.read()));
ipcMain.handle(IPC.loginItemSet, (e, value: unknown) =>
  fromApp(e, () => {
    const on = openAtLoginFrom(value);
    if (on === null) throw new Error("형식이 맞지 않는 자동 실행 켜기·끄기를 받아 쓰지 않았습니다");
    return loginItem.set(on);
  }),
);
ipcMain.handle(IPC.loginItemsSettingsOpen, (e) =>
  fromApp(e, () => {
    if (isHidden) console.log("[login-items-settings]", LOGIN_ITEMS_SETTINGS_URL);
    else
      void shell
        .openExternal(LOGIN_ITEMS_SETTINGS_URL)
        .catch((err: unknown) => console.error("[login-items-settings]", err));
  }),
);

const BACKUP_FILTERS = [{ name: "Tasker 백업(JSON)", extensions: ["json"] }];

async function chooseBackupFile(e: IpcMainInvokeEvent, kind: "save" | "open"): Promise<string | null> {
  const devPath = devEnv("TASKER_FILE_DIALOG");
  if (devPath !== undefined) return devPath || null;
  const win = BrowserWindow.fromWebContents(e.sender);
  if (kind === "save") {
    const options: SaveDialogOptions = {
      defaultPath: backupFileName(new Date()),
      buttonLabel: "내보내기",
      message: "Tasker 데이터 전부를 백업 파일 하나로 내보냅니다.",
      filters: BACKUP_FILTERS,
      properties: ["createDirectory"],
    };
    const { canceled, filePath } = win
      ? await dialog.showSaveDialog(win, options)
      : await dialog.showSaveDialog(options);
    return canceled || !filePath ? null : filePath;
  }
  const options: OpenDialogOptions = {
    buttonLabel: "가져오기",
    message: "가져올 Tasker 백업 파일을 고르세요. 가져오기 전에 확인을 묻습니다.",
    filters: BACKUP_FILTERS,
    properties: ["openFile"],
  };
  const { canceled, filePaths } = win
    ? await dialog.showOpenDialog(win, options)
    : await dialog.showOpenDialog(options);
  return canceled ? null : (filePaths[0] ?? null);
}

ipcMain.handle(IPC.exportData, (e, data: unknown) =>
  fromAppAsync(e, async (): Promise<ExportOutcome> => {
    const path = await chooseBackupFile(e, "save");
    if (!path) return "canceled";
    persistence.exportTo(path, data);
    return "saved";
  }),
);
ipcMain.handle(IPC.importOpen, (e) =>
  fromAppAsync(e, async () => {
    const path = await chooseBackupFile(e, "open");
    return path ? persistence.readImport(path) : null;
  }),
);
ipcMain.handle(IPC.importData, (e, current: unknown, incoming: unknown) =>
  fromApp(e, () => {
    const copy = persistence.importData(current, incoming);
    console.log("[import] 가져오기 전 사본:", basename(copy));
  }),
);

void app.whenReady().then(() => {
  const theme = devEnv("TASKER_THEME");
  if (theme === "dark" || theme === "light") nativeTheme.themeSource = theme;
  setAppMenu();
  createWindow();
  menuBarIcon = createMenuBarIcon(
    {
      check: (taskId) => sendToApp(IPC.menuBarCheck, taskId),
      open: (target) => showAndSend(IPC.menuBarOpen, target),
      show: showWindow,
    },
    // 화면에 띄우지 않는 실행은 사용자의 메뉴 막대에 아이콘을 남기지 않는다. 메뉴는 만들어 확인 스킬이 눌러 본다
    { hasIcon: !isHidden },
  );
  // 확인용 손잡이(docs/design/modules.md 5장): 개발 실행에서만, 메인 프로세스 inspector가 메뉴 막대 아이콘의 메뉴와 자동 실행 흉내에 닿는다
  if (!app.isPackaged) Object.assign(globalThis, { taskerDev: { menuBar: menuBarIcon, loginItem } });
});
app.on("before-quit", () => {
  quitting = true;
});
// 창이 모두 닫혀도 앱을 끝내지 않는다. 리스너가 없으면 Electron은 기본으로 앱을 끝낸다.
app.on("window-all-closed", () => {});
// Dock 아이콘을 누를 때, 그리고 이미 실행 중인 Tasker를 Finder·Spotlight·open으로 다시 실행할 때 온다.
app.on("activate", () => {
  if (mainWindow) showWindow();
  else createWindow();
});
