import { writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import {
  BrowserWindow,
  type IpcMainEvent,
  type IpcMainInvokeEvent,
  Menu,
  type MenuItem,
  type OpenDialogOptions,
  type SaveDialogOptions,
  app,
  dialog,
  ipcMain,
  nativeTheme,
  shell,
} from "electron";
import type { Data } from "../shared/domain";
import { type EditAction, type ExportOutcome, type FileMenuAction, IPC, type IpcResult } from "../shared/ipc";
import { backupFileName } from "./backupFile";
import { LOGIN_ITEMS_SETTINGS_URL, createLoginItem } from "./loginItem";
import { createMenuBarIcon } from "./menuBarIcon";
import { createPersistence } from "./persistence";
import { type AppLocation, externalUrl, isAppUrl, menuBarViewFrom, openAtLoginFrom } from "./security";

// 개발·캡처용 환경 변수는 패키지 앱에서는 읽지 않는다(docs/design/modules.md 5장).
const devEnv = (name: string): string | undefined => (app.isPackaged ? undefined : process.env[name]);

// 데이터 위치: ~/Library/Application Support/Tasker. 개발 중에는 TASKER_DATA_DIR로 바꿀 수 있다.
const devDataDir = devEnv("TASKER_DATA_DIR");
const dataDir = devDataDir ?? app.getPath("userData");
// 데이터 폴더를 바꿨으면 Chromium 저장소(화면 설정을 두는 localStorage 등)도 그 안으로 옮긴다.
// 개발·캡처 실행이 실제 앱의 화면 설정(마지막에 본 캘린더 뷰)을 바꾸지 않게 한다.
if (devDataDir) app.setPath("userData", join(devDataDir, "chromium"));
const persistence = createPersistence({ dir: dataDir, now: () => new Date() });

// 캡처용: TASKER_SHOT=/abs.png 이면 화면을 한 번 찍고 종료한다. TASKER_STATE는 첫 화면 상태(JSON).
const shotPath = devEnv("TASKER_SHOT");
const initialState = devEnv("TASKER_STATE");
// 화면에 띄우지 않고 돈다: 캡처 실행과 확인 스킬(.claude/skills/verify-tasker, TASKER_HIDDEN=1).
// 창을 보이지 않고, 메뉴 막대 아이콘을 띄우지 않고(메뉴만 만든다), 사용자 브라우저·시스템 설정을 열지 않고 로그만 남긴다.
const isHidden = shotPath !== undefined || devEnv("TASKER_HIDDEN") === "1";

const appLocation: AppLocation = {
  indexFile: join(__dirname, "../renderer/index.html"),
  devUrl: devEnv("ELECTRON_RENDERER_URL"),
};

// ─── IPC: 앱 화면에서 온 요청만 처리하고, 실패는 이유를 담아 돌려준다 ──────
function checkFromApp(e: IpcMainEvent | IpcMainInvokeEvent): void {
  const url = e.senderFrame?.url ?? "";
  if (!isAppUrl(url, appLocation)) throw new Error(`앱 화면이 아닌 곳의 요청을 거부했습니다: ${url}`);
}
const succeeded = <T>(value: T): IpcResult<T> =>
  (value === undefined ? { ok: true } : { ok: true, value }) as IpcResult<T>;
function failed(err: unknown): { ok: false; reason: string } {
  console.error("[ipc]", err);
  return { ok: false, reason: err instanceof Error ? err.message : String(err) };
}

function fromApp<T>(e: IpcMainEvent | IpcMainInvokeEvent, work: () => T): IpcResult<T> {
  try {
    checkFromApp(e);
    return succeeded(work());
  } catch (err) {
    return failed(err);
  }
}

/** fromApp과 같고, 맥 파일 창처럼 기다리는 일을 한다 */
async function fromAppAsync<T>(e: IpcMainInvokeEvent, work: () => Promise<T>): Promise<IpcResult<T>> {
  try {
    checkFromApp(e);
    return succeeded(await work());
  } catch (err) {
    return failed(err);
  }
}

ipcMain.handle(IPC.load, (e) => fromApp(e, () => persistence.load()));
ipcMain.handle(IPC.save, (e, data: Data) => fromApp(e, () => persistence.save(data)));
// 앱을 끝낼 때(창을 실제로 닫을 때)의 동기 저장. fromApp이 예외를 결과로 바꾸므로 반드시 응답해서 화면이 멈추지 않는다.
ipcMain.on(IPC.saveSync, (e, data: Data) => {
  e.returnValue = fromApp(e, () => persistence.save(data));
});

// ─── 창 이동·새 창: 앱 화면 밖으로는 나가지 않는다 ───────────────────
// 다른 출처로 이동하면 그 페이지에도 preload 브리지(window.tasker)가 붙는다. http(s) 링크는 기본 브라우저로 연다.
function openOutside(url: string, reason: string): void {
  const target = externalUrl(url);
  if (isHidden) console.log(`[${reason}]`, url);
  else if (target) void shell.openExternal(target);
}

app.on("web-contents-created", (_e, contents) => {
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

// ─── 메뉴 막대: "편집"의 실행 취소·다시 실행은 화면이 정한다 ──────────────
// 입력칸에 포커스가 있으면 그 칸의 글자를, 아니면 앱 데이터를 실행 취소·다시 실행한다(docs/spec-v2.md 휴지통·실행 취소의 화면 동작).
// 기본 역할(role: 'undo')은 입력칸의 글자만 다루므로 쓰지 않고 화면에 알린다.
function sendEdit(action: EditAction): void {
  const contents = BrowserWindow.getFocusedWindow()?.webContents;
  if (!contents) return;
  // 붙어 있는 개발자 도구에 포커스가 있으면 그 안의 글자만 다룬다(앱 데이터를 건드리지 않는다).
  if (contents.isDevToolsFocused()) contents.devToolsWebContents?.[action]();
  else contents.send(IPC.edit, action);
}

function setAppMenu(): void {
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        // Electron 기본 앱 메뉴(role: 'appMenu')와 같은 항목에 "설정…"을 더한다. 라벨은 macOS 한국어 메뉴의 말을 따른다
        label: app.name,
        submenu: [
          { role: "about", label: `${app.name}에 관하여` },
          { type: "separator" },
          // 새 창을 만들지 않고 앱 화면에 설정 화면을 띄우라고 알린다(docs/spec-v2.md 모듈과 경계).
          // 창이 숨어 있으면 포커스된 창이 없으므로 파일 메뉴처럼 먼저 창을 보이고 앱 화면 창에 보낸다.
          // 실행 취소(sendEdit)는 창이 없으면 아무것도 하지 않는 지금 동작을 둔다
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
      // 아래 메뉴들은 Electron 기본 메뉴(fileMenu·viewMenu·windowMenu)와 같은 항목에 한국어 라벨만 붙인다
      {
        label: "파일",
        submenu: [
          // 흐름은 화면이 잇는다(아래 "내보내기와 가져오기"). 숨긴 창이면 먼저 보인다
          { label: "내보내기…", click: () => showAndSend(IPC.fileMenu, "export" satisfies FileMenuAction) },
          { label: "가져오기…", click: () => showAndSend(IPC.fileMenu, "import" satisfies FileMenuAction) },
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
          // 개발자 도구는 개발 중에만 둔다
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

// ─── 창 하나: 닫으면 숨기고, 앱을 끝낼 때만 실제로 닫는다(ADR 0006) ─────────
// 앱 화면이 데이터의 유일한 주인이라(불러오기·실행 취소 이력·저장) 창을 없애지 않고 숨겨 둔다.
// 다시 보일 때도 같은 창을 쓴다. 새 창은 만들지 않는다.
let mainWindow: BrowserWindow | null = null;
// 종료 경로(⌘Q, 앱 메뉴 "Tasker 종료", Dock의 "종료", 로그아웃·시스템 종료, app.quit())는 모두 before-quit을 먼저 보낸다.
// 이때부터 오는 close는 막지 않는다. 창이 실제로 닫히며 화면의 beforeunload가 남은 저장을 끝낸다(saveSync).
let quitting = false;

/**
 * 숨긴 창을 다시 보이고 앞으로 가져온다. 메뉴 막대 아이콘의 "Tasker 열기"도 이 길로 온다(티켓 07).
 * 화면에 띄우지 않는 실행(isHidden)에서는 Dock 아이콘·메뉴로 불려도 보이지 않는다.
 */
function showWindow(): void {
  if (isHidden || !mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
}

/** 숨겨 둔 창이어도 그 화면에 알린다(포커스된 창이 아니라 앱 화면 창 하나에) */
function sendToApp(channel: string, value: unknown): void {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(channel, value);
}

/** 창을 보인 뒤 앱 화면에 알린다: 앱 메뉴 "설정…", 파일 메뉴, 메뉴 막대 아이콘의 "n개 더 보기"·"빠른 추가…" */
function showAndSend(channel: string, value: unknown): void {
  showWindow();
  sendToApp(channel, value);
}

/** 닫기(빨간 단추, ⌘W, 파일 > 윈도우 닫기)를 숨기기로 바꾼다. */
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

/** 캡처용(TASKER_MENU): 앱 메뉴에서 이름이 같은 항목을 찾는다 */
function findMenuItem(items: MenuItem[], label: string): MenuItem | null {
  for (const item of items) {
    if (item.label === label) return item;
    const inner = item.submenu ? findMenuItem(item.submenu.items, label) : null;
    if (inner) return inner;
  }
  return null;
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

  if (shotPath) {
    win.webContents.once("did-finish-load", () => {
      const capture = async () => {
        // 찍기 전에 앱 메뉴 항목을 누른다(파일 메뉴의 내보내기·가져오기 캡처용). 화면에서 실행하는 스크립트로는 메뉴를 누를 수 없다
        const menuLabel = devEnv("TASKER_MENU");
        if (menuLabel) {
          const item = findMenuItem(Menu.getApplicationMenu()?.items ?? [], menuLabel);
          if (item) item.click();
          else console.log("[menu] 없는 메뉴 항목:", menuLabel);
          await new Promise((r) => setTimeout(r, 800));
        }
        const script = devEnv("TASKER_SCRIPT");
        if (script) {
          const result: unknown = await win.webContents.executeJavaScript(script);
          if (result !== undefined) console.log("[script-result]", JSON.stringify(result));
          await new Promise((r) => setTimeout(r, 800));
        }
        writeFileSync(shotPath, (await win.webContents.capturePage()).toPNG());
        app.quit();
      };
      // 스크립트가 실패하면 찍지 않고 바로 끝낸다(shot.sh는 로그 끝을 보여 준다)
      setTimeout(() => {
        capture().catch((err: unknown) => {
          console.log("[capture] 실패:", err);
          app.quit();
        });
      }, 1500);
    });
  }
}

// ─── 메뉴 막대 아이콘: 내용은 화면이 보내고, 체크와 창 열기는 화면에 알린다(spec-v3 "메뉴 막대 아이콘") ──────
let menuBarIcon: ReturnType<typeof createMenuBarIcon> | null = null;

// 화면이 데이터나 오늘이 바뀔 때마다 menuBar 질의 결과를 보낸다. 형식이 틀리면 쓰지 않고 지금 메뉴를 그대로 둔다
ipcMain.on(IPC.menuBar, (e, value: unknown) => {
  fromApp(e, () => {
    const view = menuBarViewFrom(value);
    if (!view) throw new Error("형식이 맞지 않는 메뉴 막대 내용을 받아 쓰지 않았습니다");
    menuBarIcon?.update(view);
  });
});

// ─── 맥 켤 때 자동 실행: 상태는 macOS 로그인 항목에 있다(앱 데이터 아님, spec-v3 "맥 켤 때 자동 실행") ──────
// 개발 실행은 OS 로그인 항목을 건드리지 않고 흉내 낸다(TASKER_LOGIN_ITEM, docs/design/modules.md 5장).
// 자동 실행으로 켜져도 보통 실행과 같이 창과 메뉴 막대 아이콘을 띄운다(whenReady). 자동 실행인지 구분하지 않는다.
const loginItem = createLoginItem({ isPackaged: app.isPackaged, devValue: devEnv("TASKER_LOGIN_ITEM") });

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

// ─── 내보내기와 가져오기(spec-v3 "내보내기와 가져오기") ──────────────────
// 앱 화면이 데이터의 주인이라 흐름은 화면이 잇는다. main은 맥 저장·열기 창과 저장 모듈만 맡는다.
// 고른 경로는 main과 저장 모듈 밖으로 나가지 않는다. 화면에는 데이터와 결과(실패 이유는 경로 없이)만 돌려준다.

const BACKUP_FILTERS = [{ name: "Tasker 백업(JSON)", extensions: ["json"] }];

/**
 * 맥 저장 창(내보내기) 또는 열기 창(가져오기)을 앱 창에 붙여 띄우고 고른 경로를 돌려준다. 취소하면 null.
 * 개발 실행에서 TASKER_FILE_DIALOG가 있으면 창 없이 그 경로를 고른 것으로 본다(빈 값이면 취소, docs/design/modules.md 5장).
 * 부를 때마다 읽어서 inspector로 실행 중에 바꿀 수 있다.
 */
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

// 내보내기: 화면이 보낸 지금 데이터를 고른 곳에 쓴다. 형식은 저장 모듈이 확인한다(isData)
ipcMain.handle(IPC.exportData, (e, data: unknown) =>
  fromAppAsync(e, async (): Promise<ExportOutcome> => {
    const path = await chooseBackupFile(e, "save");
    if (!path) return "canceled";
    persistence.exportTo(path, data as Data);
    return "saved";
  }),
);
// 가져오기 1단계: 고른 파일을 읽어 데이터를 돌려준다. 확인 창은 화면이 띄운다
ipcMain.handle(IPC.importOpen, (e) =>
  fromAppAsync(e, async () => {
    const path = await chooseBackupFile(e, "open");
    return path ? persistence.readImport(path) : null;
  }),
);
// 가져오기 2단계: 지금 데이터를 사본으로 남기고 바꿔 저장한다. 형식은 저장 모듈이 확인한다(isData)
ipcMain.handle(IPC.importData, (e, current: unknown, incoming: unknown) =>
  fromApp(e, () => {
    const copy = persistence.importData(current as Data, incoming as Data);
    console.log("[import] 가져오기 전 사본:", basename(copy));
  }),
);

void app.whenReady().then(() => {
  // 개발·캡처용: TASKER_THEME=dark|light 로 시스템 설정과 상관없이 테마를 고정한다.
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
  // 확인용 손잡이(docs/design/modules.md 5장): 개발 실행에서만, 메인 프로세스 inspector가 메뉴 막대 메뉴와 자동 실행 흉내에 닿는다
  if (!app.isPackaged) Object.assign(globalThis, { taskerDev: { menuBar: menuBarIcon, loginItem } });
});
app.on("before-quit", () => {
  quitting = true;
});
// 창이 모두 닫혀도 앱을 끝내지 않는다. 리스너가 없으면 Electron은 기본으로 앱을 끝낸다.
// 창은 숨기기만 하므로 이 이벤트는 거의 오지 않고, 종료는 before-quit 쪽에서 한다.
app.on("window-all-closed", () => {});
// Dock 아이콘을 누를 때, 그리고 이미 실행 중인 Tasker를 Finder·Spotlight·open으로 다시 실행할 때 온다.
app.on("activate", () => {
  if (mainWindow) showWindow();
  else createWindow(); // 창이 없을 때만(보통은 없을 일이 없다). 숨긴 창이 있으면 새로 만들지 않는다
});
