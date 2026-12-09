import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { BrowserWindow, app, ipcMain } from 'electron'
import type { Data } from '../shared/domain'
import { IPC } from '../shared/ipc'
import { createPersistence } from './persistence'

// 데이터 위치: 기본은 ~/Library/Application Support/Tasker. TASKER_DATA_DIR로 바꿀 수 있다(개발·캡처용).
const dataDir = process.env.TASKER_DATA_DIR ?? app.getPath('userData')
const persistence = createPersistence({ dir: dataDir, now: () => new Date() })

ipcMain.handle(IPC.load, () => persistence.load())
ipcMain.handle(IPC.save, (_e, data: Data) => persistence.save(data))
ipcMain.on(IPC.saveSync, (e, data: Data) => {
  persistence.save(data)
  e.returnValue = true
})

// 캡처용: TASKER_SHOT=/abs.png 이면 화면을 한 번 찍고 종료한다. TASKER_STATE는 첫 화면 상태(JSON).
const shotPath = process.env.TASKER_SHOT
const initialState = process.env.TASKER_STATE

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
        const script = process.env.TASKER_SCRIPT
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

app.whenReady().then(createWindow)
app.on('window-all-closed', () => app.quit())
app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow()
})
