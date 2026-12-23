import { existsSync } from "node:fs";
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
import { type AppEvents, type EditAction, type ExportOutcome, IPC, type IpcResult, isIpcResult } from "../shared/ipc";
import { createAiConnection, createAppLine } from "./ai/connection";
import { OPENED_BY_AI, aiLaunch } from "./ai/launch";
import { backupFileName } from "./backupFile";
import { dataDirFor } from "./dataDir";
import { LOGIN_ITEMS_SETTINGS_URL, createLoginItem } from "./loginItem";
import { createMenuBarIcon } from "./menuBarIcon";
import { createPersistence } from "./persistence";
import { type AppLocation, externalUrl, isAppUrl, menuBarViewFrom, openAtLoginFrom } from "./security";

const devEnv = (name: string): string | undefined => (app.isPackaged ? undefined : process.env[name]);

const dataDir = dataDirFor({
  isPackaged: app.isPackaged,
  given: devEnv("TASKER_DATA_DIR"),
  userData: app.getPath("userData"),
  appData: app.getPath("appData"),
});
const moveChromiumStorageInto = (dir: string) => app.setPath("userData", join(dir, "chromium"));
if (!app.isPackaged) moveChromiumStorageInto(dataDir);
const persistence = createPersistence({ dir: dataDir, now: () => new Date() });

const initialState = devEnv("TASKER_STATE");
const isHidden = devEnv("TASKER_HIDDEN") === "1";
const isOpenedByAi = process.argv.includes(OPENED_BY_AI);
// 켜지는 동안 다른 AI가 또 `open`을 부르면 macOS가 activate를 보내, 뒤에서 켜던 창이 앞으로 나온다.
const LATE_REOPEN_MS = 3000;
let ignoresReopen = isOpenedByAi;

const devServerUrl = devEnv("ELECTRON_RENDERER_URL");
const appLocation: AppLocation = devServerUrl
  ? { kind: "devServer", url: devServerUrl }
  : { kind: "bundle", indexFile: join(__dirname, "../renderer/index.html") };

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
ipcMain.on(IPC.saveSync, (e, data: unknown) => {
  e.returnValue = fromApp(e, () => persistence.save(data));
});

function openOutside(url: string, reason: string): void {
  const target = externalUrl(url);
  if (isHidden) console.log(`[${reason}]`, target ? `열 주소: ${target}` : `열지 않을 주소: ${url}`);
  else if (target) void shell.openExternal(target);
}

app.on("web-contents-created", (_e, contents) => {
  // 다른 출처로 이동해도 preload 브리지(window.tasker)는 그 페이지에 그대로 붙는다.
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

// 메뉴의 기본 역할(role: "undo")은 입력칸의 글자만 되돌린다.
function sendUndoRedoToApp(action: EditAction): void {
  const contents = BrowserWindow.getFocusedWindow()?.webContents;
  if (!contents) return;
  if (contents.isDevToolsFocused()) contents.devToolsWebContents?.[action]();
  else contents.send(IPC.edit, action);
}

function openDataFolder(): void {
  const { dataFile } = persistence;
  if (isHidden) console.log("[data-folder]", dataFile);
  else if (existsSync(dataFile)) shell.showItemInFolder(dataFile);
  else void shell.openPath(dataDir);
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
          { label: "데이터 보관 폴더 열기", click: openDataFolder },
          { type: "separator" },
          { role: "close", label: "윈도우 닫기" },
        ],
      },
      {
        label: "편집",
        submenu: [
          { label: "실행 취소", accelerator: "CmdOrCtrl+Z", click: () => sendUndoRedoToApp("undo") },
          { label: "다시 실행", accelerator: "Shift+CmdOrCtrl+Z", click: () => sendUndoRedoToApp("redo") },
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
    // 전체 화면 창을 그대로 숨기면 macOS에 빈 전체 화면 공간이 남을 수 있다.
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

const WINDOW_SIZE = { width: 1320, height: 860 };

function keepScenarioWindowSize(win: BrowserWindow): void {
  win.setSize(WINDOW_SIZE.width, WINDOW_SIZE.height);
}

function createWindow(): void {
  const win = new BrowserWindow({
    ...WINDOW_SIZE,
    minWidth: 360,
    minHeight: 600,
    show: !isHidden && !isOpenedByAi,
    enableLargerThanScreen: isHidden,
    title: "Tasker",
    webPreferences: {
      preload: join(__dirname, "../preload/index.js"),
      // 창을 숨기면 Chromium이 타이머를 늦춰(5분쯤 뒤 1분에 한 번) 오늘 다시 세기와 묶음 저장이 밀린다.
      backgroundThrottling: false,
    },
  });
  // macOS는 enableLargerThanScreen을 켜도 처음 만들 때 창을 화면에 맞춰 줄인다.
  if (isHidden) keepScenarioWindowSize(win);
  mainWindow = win;
  hideInsteadOfClosing(win);
  win.webContents.on("did-navigate", () => aiLine.gone());

  const query = initialState ? { state: initialState } : undefined;
  if (appLocation.kind === "devServer") {
    const url = new URL(appLocation.url);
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

const aiLine = createAppLine((question) => sendToApp(IPC.aiQuestion, question));
const aiConnection = createAiConnection({
  dir: dataDir,
  launch: aiLaunch({ execPath: process.execPath, mainDir: __dirname, dataDir, isPackaged: app.isPackaged }),
  line: aiLine,
});

ipcMain.on(IPC.aiReady, (e) => void fromApp(e, () => aiLine.ready()));
ipcMain.on(IPC.aiAnswer, (e, id: unknown, answer: unknown) => {
  fromApp(e, () => {
    if (typeof id !== "number" || !isIpcResult(answer)) throw new Error("형식이 맞지 않는 AI 요청의 답을 버렸습니다");
    aiLine.answered(id, answer);
  });
});
ipcMain.handle(IPC.aiConnectionGet, (e) => fromApp(e, () => aiConnection.read()));
ipcMain.handle(IPC.aiConnectionSet, (e, on: unknown) =>
  fromAppAsync(e, () => {
    if (typeof on !== "boolean") throw new Error("형식이 맞지 않는 AI 연결 켜기·끄기를 받아 쓰지 않았습니다");
    return aiConnection.set(on);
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
    const { beforeImportCopy } = persistence.importData(current, incoming);
    console.log("[import] 가져오기 전 사본:", basename(beforeImportCopy));
  }),
);

void app.whenReady().then(() => {
  const theme = devEnv("TASKER_THEME");
  if (theme === "dark" || theme === "light") nativeTheme.themeSource = theme;
  setAppMenu();
  createWindow();
  void aiConnection
    .openIfOn()
    .catch((err: unknown) => console.error("[ai-connection]", err))
    .then(() => setTimeout(() => (ignoresReopen = false), LATE_REOPEN_MS));
  menuBarIcon = createMenuBarIcon(
    {
      check: (taskId) => sendToApp(IPC.menuBarCheck, taskId),
      open: (target) => showAndSend(IPC.menuBarOpen, target),
      show: showWindow,
    },
    { hasIcon: !isHidden },
  );
  if (!app.isPackaged) Object.assign(globalThis, { taskerDev: { menuBar: menuBarIcon, loginItem, aiConnection } });
});
app.on("before-quit", () => {
  quitting = true;
});
const stayRunningWithoutWindows = () => {};
app.on("window-all-closed", stayRunningWithoutWindows);
app.on("activate", () => {
  if (ignoresReopen) return;
  if (!mainWindow) createWindow();
  showWindow();
});
