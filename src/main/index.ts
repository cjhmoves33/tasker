import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { BrowserWindow, type IpcMainEvent, type IpcMainInvokeEvent, Menu, app, ipcMain, nativeTheme, shell } from 'electron'
import type { Data } from '../shared/domain'
import { type EditAction, IPC, type IpcResult } from '../shared/ipc'
import { createPersistence } from './persistence'
import { type AppLocation, externalUrl, isAppUrl } from './security'

// 개발·캡처용 환경 변수는 패키지 앱에서는 읽지 않는다(docs/design/modules.md 5장).
const devEnv = (name: string): string | undefined => (app.isPackaged ? undefined : process.env[name])

// 데이터 위치: ~/Library/Application Support/Tasker. 개발 중에는 TASKER_DATA_DIR로 바꿀 수 있다.
const devDataDir = devEnv('TASKER_DATA_DIR')
const dataDir = devDataDir ?? app.getPath('userData')
// 데이터 폴더를 바꿨으면 Chromium 저장소(화면 설정을 두는 localStorage 등)도 그 안으로 옮긴다.
// 개발·캡처 실행이 실제 앱의 화면 설정(마지막에 본 캘린더 뷰)을 바꾸지 않게 한다.
if (devDataDir) app.setPath('userData', join(devDataDir, 'chromium'))
const persistence = createPersistence({ dir: dataDir, now: () => new Date() })

// 캡처용: TASKER_SHOT=/abs.png 이면 화면을 한 번 찍고 종료한다. TASKER_STATE는 첫 화면 상태(JSON).
const shotPath = devEnv('TASKER_SHOT')
const initialState = devEnv('TASKER_STATE')

const appLocation: AppLocation = {
  indexFile: join(__dirname, '../renderer/index.html'),
  devUrl: devEnv('ELECTRON_RENDERER_URL'),
}

// ─── IPC: 앱 화면에서 온 요청만 처리하고, 실패는 이유를 담아 돌려준다 ──────
function fromApp<T>(e: IpcMainEvent | IpcMainInvokeEvent, work: () => T): IpcResult<T> {
  try {
    const url = e.senderFrame?.url ?? ''
    if (!isAppUrl(url, appLocation)) throw new Error(`앱 화면이 아닌 곳의 요청을 거부했습니다: ${url}`)
    const value = work()
    return (value === undefined ? { ok: true } : { ok: true, value }) as IpcResult<T>
  } catch (err) {
    console.error('[ipc]', err)
    return { ok: false, reason: err instanceof Error ? err.message : String(err) }
  }
}

ipcMain.handle(IPC.load, (e) => fromApp(e, () => persistence.load()))
ipcMain.handle(IPC.save, (e, data: Data) => fromApp(e, () => persistence.save(data)))
// 창이 닫힐 때의 동기 저장. fromApp이 예외를 결과로 바꾸므로 반드시 응답해서 화면이 멈추지 않는다.
ipcMain.on(IPC.saveSync, (e, data: Data) => {
  e.returnValue = fromApp(e, () => persistence.save(data))
})

// ─── 창 이동·새 창: 앱 화면 밖으로는 나가지 않는다 ───────────────────
// 다른 출처로 이동하면 그 페이지에도 preload 브리지(window.tasker)가 붙는다. http(s) 링크는 기본 브라우저로 연다.
function openOutside(url: string, reason: string): void {
  const target = externalUrl(url)
  if (shotPath) console.log(`[${reason}]`, url) // 캡처 중에는 사용자 브라우저를 열지 않는다
  else if (target) void shell.openExternal(target)
}

app.on('web-contents-created', (_e, contents) => {
  contents.on('will-navigate', (event, url) => {
    if (isAppUrl(url, appLocation)) return
    event.preventDefault()
    openOutside(url, 'blocked-navigation')
  })
  contents.setWindowOpenHandler(({ url }) => {
    openOutside(url, 'blocked-window-open')
    return { action: 'deny' }
  })
})

// ─── 메뉴 막대: "편집"의 실행 취소·다시 실행은 화면이 정한다 ──────────────
// 입력칸에 포커스가 있으면 그 칸의 글자를, 아니면 앱 데이터를 실행 취소·다시 실행한다(docs/spec-v2.md 휴지통·실행 취소의 화면 동작).
// 기본 역할(role: 'undo')은 입력칸의 글자만 다루므로 쓰지 않고 화면에 알린다.
function sendEdit(action: EditAction): void {
  const contents = BrowserWindow.getFocusedWindow()?.webContents
  if (!contents) return
  // 붙어 있는 개발자 도구에 포커스가 있으면 그 안의 글자만 다룬다(앱 데이터를 건드리지 않는다).
  if (contents.isDevToolsFocused()) contents.devToolsWebContents?.[action]()
  else contents.send(IPC.edit, action)
}

// 앱 메뉴의 "설정…"(⌘,): 새 창을 만들지 않고 포커스된 창의 앱 화면에 설정 화면을 띄우라고 알린다(docs/spec-v2.md 모듈과 경계).
function openSettings(): void {
  BrowserWindow.getFocusedWindow()?.webContents.send(IPC.openSettings)
}

function setAppMenu(): void {
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        // Electron 기본 앱 메뉴(role: 'appMenu')와 같은 항목에 "설정…"을 더한다
        label: app.name,
        submenu: [
          { role: 'about' },
          { type: 'separator' },
          { label: '설정…', accelerator: 'CmdOrCtrl+,', click: openSettings },
          { type: 'separator' },
          { role: 'services' },
          { type: 'separator' },
          { role: 'hide' },
          { role: 'hideOthers' },
          { role: 'unhide' },
          { type: 'separator' },
          { role: 'quit' },
        ],
      },
      { role: 'fileMenu' },
      {
        label: '편집',
        submenu: [
          { label: '실행 취소', accelerator: 'CmdOrCtrl+Z', click: () => sendEdit('undo') },
          { label: '다시 실행', accelerator: 'Shift+CmdOrCtrl+Z', click: () => sendEdit('redo') },
          { type: 'separator' },
          { role: 'cut', label: '오려두기' },
          { role: 'copy', label: '복사하기' },
          { role: 'paste', label: '붙여넣기' },
          { role: 'selectAll', label: '모두 선택' },
        ],
      },
      { role: 'viewMenu' },
      { role: 'windowMenu' },
    ]),
  )
}

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 960,
    minHeight: 600,
    show: !shotPath,
    title: 'Tasker',
    webPreferences: { preload: join(__dirname, '../preload/index.js') },
  })

  const query = initialState ? { state: initialState } : undefined
  if (appLocation.devUrl) {
    const url = new URL(appLocation.devUrl)
    if (initialState) url.searchParams.set('state', initialState)
    void win.loadURL(url.href)
  } else {
    void win.loadFile(appLocation.indexFile, { query })
  }

  if (shotPath) {
    win.webContents.once('did-finish-load', () => {
      setTimeout(async () => {
        const script = devEnv('TASKER_SCRIPT')
        if (script) {
          const result: unknown = await win.webContents.executeJavaScript(script)
          if (result !== undefined) console.log('[script-result]', JSON.stringify(result))
          await new Promise((r) => setTimeout(r, 800))
        }
        writeFileSync(shotPath, (await win.webContents.capturePage()).toPNG())
        app.quit()
      }, 1500)
    })
  }
}

app.whenReady().then(() => {
  // 개발·캡처용: TASKER_THEME=dark|light 로 시스템 설정과 상관없이 테마를 고정한다.
  const theme = devEnv('TASKER_THEME')
  if (theme === 'dark' || theme === 'light') nativeTheme.themeSource = theme
  setAppMenu()
  createWindow()
})
app.on('window-all-closed', () => app.quit())
app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow()
})
