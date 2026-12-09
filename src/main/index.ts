import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { BrowserWindow, app, ipcMain, nativeTheme } from 'electron'
import type { Data } from '../shared/domain'
import { IPC } from '../shared/ipc'
import { createPersistence } from './persistence'

// 개발·캡처용 환경 변수(TASKER_*)는 패키지 앱에서는 읽지 않는다(docs/design/modules.md 5장).
const devEnv = (name: string): string | undefined => (app.isPackaged ? undefined : process.env[name])

// 데이터 위치: ~/Library/Application Support/Tasker. 개발 중에는 TASKER_DATA_DIR로 바꿀 수 있다.
const dataDir = devEnv('TASKER_DATA_DIR') ?? app.getPath('userData')
const persistence = createPersistence({ dir: dataDir, now: () => new Date() })

ipcMain.handle(IPC.load, () => persistence.load())
ipcMain.handle(IPC.save, (_e, data: Data) => persistence.save(data))
ipcMain.on(IPC.saveSync, (e, data: Data) => {
  persistence.save(data)
  e.returnValue = true
})

// 캡처용: TASKER_SHOT=/abs.png 이면 화면을 한 번 찍고 종료한다. TASKER_STATE는 첫 화면 상태(JSON).
const shotPath = devEnv('TASKER_SHOT')
const initialState = devEnv('TASKER_STATE')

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
  const devUrl = process.env.ELECTRON_RENDERER_URL
  if (devUrl) void win.loadURL(query ? `${devUrl}?state=${encodeURIComponent(initialState!)}` : devUrl)
  else void win.loadFile(join(__dirname, '../renderer/index.html'), { query })

  if (shotPath) {
    win.webContents.once('did-finish-load', () => {
      setTimeout(async () => {
        const script = devEnv('TASKER_SCRIPT')
        if (script) {
          await win.webContents.executeJavaScript(script)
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
  createWindow()
})
app.on('window-all-closed', () => app.quit())
app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow()
})
