import { app, shell, BrowserWindow, dialog, ipcMain, session } from 'electron'
import { join } from 'node:path'
import type { SsgApi } from '../shared/ipc'
import { dbStatus, dbConnectMssql, dbUse, dbReset, runQuery } from './db/registry'
import { pgInit, pgReady } from './db/pglite'
import { grade } from './services/grader'
import { LESSONS } from './corpus/lessons'
import { CHEATSHEET } from './corpus/cheatsheet'
import { EXERCISES } from './corpus/exercises'
import { SCENARIOS } from './corpus/scenarios'
import { aiStatus, aiUse, aiSetApiKey } from './engine/registry'
import { tutorAsk } from './services/tutor'
import * as store from './services/store'
import { registerStudyIpc } from './study/ipc'
import { APP_NAME } from '../shared/pack'
import { pinnedUserDataPath } from './userData'
import { permissionAllowed } from './permissions'

// Dev/test harnesses can run against an isolated data dir.
// userData is pinned to the folder the app has always used, independent of the app name (see userData.ts).
app.setPath('userData', process.env['SSG_USERDATA'] || pinnedUserDataPath(app.getPath('appData')))

type Handlers = { [K in keyof SsgApi]: (...args: Parameters<SsgApi[K]>) => ReturnType<SsgApi[K]> | Awaited<ReturnType<SsgApi[K]>> }

// Every handler is wrapped so a throw becomes a rejected invoke() with a readable message
// (Electron otherwise prefixes "Error invoking remote method ..." and drops non-Error values).
function register<K extends keyof SsgApi>(name: K, fn: Handlers[K]): void {
  ipcMain.handle(`ssg:${name}`, async (_e, ...args) => {
    try {
      return await (fn as (...a: unknown[]) => unknown)(...args)
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      console.error(`[ssg] ${name} failed:`, e)
      throw new Error(msg || `${name} failed`)
    }
  })
}

function registerIpc(): void {
  register('dbStatus', () => dbStatus())
  register('dbConnectMssql', async (cfg) => {
    const status = await dbConnectMssql(cfg)
    if (status.mssql.connected) store.saveMssqlConfig(cfg) // only after a successful connect; password is never stored
    return status
  })
  register('dbUse', (d) => dbUse(d))
  register('dbReset', () => dbReset())
  register('runQuery', (sql) => runQuery(sql))
  register('lessons', () => LESSONS)
  register('exercises', () => [...EXERCISES, ...SCENARIOS])
  register('cheatSheet', () => CHEATSHEET)
  register('grade', (id, sql) => grade(id, sql))
  register('aiStatus', () => aiStatus())
  register('aiUse', (id) => aiUse(id))
  register('aiSetApiKey', (provider, key) => aiSetApiKey(provider, key))
  register('tutorAsk', (req) => tutorAsk(req))
  register('savedQueries', () => store.savedQueries())
  register('saveQuery', (q) => store.saveQuery(q))
  register('deleteQuery', (id) => store.deleteQuery(id))
  register('progress', () => store.getProgress())
  register('markExercise', (id) => store.markExercise(id))
  register('markLesson', (id) => store.markLesson(id))
  register('resetProgress', () => store.resetProgress())
}

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 1000,
    minHeight: 700,
    show: false,
    autoHideMenuBar: true,
    title: APP_NAME,
    // Packaged builds carry the icon themselves; when run from source Electron would show its own.
    ...(app.isPackaged ? {} : { icon: join(__dirname, '../../build', process.platform === 'win32' ? 'icon.ico' : 'icon.png') }),
    webPreferences: {
      preload: join(__dirname, '../preload/index.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false
    }
  })
  win.on('ready-to-show', () => win.show())
  // The renderer's navigation guard (unsaved editor changes, a live interview) also blocks window close through
  // `beforeunload`. Electron would then silently refuse to close, so ask instead.
  win.webContents.on('will-prevent-unload', (event) => {
    const choice = dialog.showMessageBoxSync(win, {
      type: 'question', buttons: ['Close anyway', 'Keep working'], defaultId: 1, cancelId: 1, title: APP_NAME,
      message: 'You have unsaved changes or a mock interview in progress.', detail: 'Close the window anyway?'
    })
    if (choice === 0) event.preventDefault() // ignore the page's objection: the window closes
  })

  const devServerUrl = process.env['ELECTRON_RENDERER_URL']
  const isDev = !app.isPackaged
  // Web links always open in the OS browser, never inside the app window.
  const isAppUrl = (url: string): boolean => {
    if (url.startsWith('file://')) return true
    if (isDev && devServerUrl) {
      try {
        return new URL(url).origin === new URL(devServerUrl).origin
      } catch {
        return false
      }
    }
    return false
  }
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (event, url) => {
    if (!isAppUrl(url)) {
      event.preventDefault()
      if (/^https?:/i.test(url)) void shell.openExternal(url)
    }
  })

  if (isDev && devServerUrl) void win.loadURL(devServerUrl)
  else void win.loadFile(join(__dirname, '../renderer/index.html'))
}

/** Background: bring up PGlite and, if the last connection used Windows auth, retry it. */
async function startBackground(): Promise<void> {
  try {
    await pgInit(join(app.getPath('userData'), 'pgdata'))
    await pgReady()
  } catch (e) {
    console.error('[ssg] PGlite init failed:', e)
  }
  const cfg = store.getMssqlConfig()
  if (cfg?.trusted) {
    try {
      await dbConnectMssql({ ...cfg })
    } catch (e) {
      console.warn('[ssg] MSSQL auto-reconnect skipped:', e instanceof Error ? e.message : e)
    }
  }
}

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    const w = BrowserWindow.getAllWindows()[0]
    if (w) {
      if (w.isMinimized()) w.restore()
      w.focus()
    }
  })
  void app.whenReady().then(() => {
    if (process.platform === 'win32') app.setAppUserModelId('com.kolamo.app')
    // Deny every browser permission except the few the top-level app page needs; a tool's sealed frame gets none.
    session.defaultSession.setPermissionRequestHandler((_wc, permission, callback, details) => callback(permissionAllowed(permission, details.isMainFrame)))
    session.defaultSession.setPermissionCheckHandler((_wc, permission, _origin, details) => permissionAllowed(permission, details.isMainFrame))
    registerIpc()
    void registerStudyIpc()
    createWindow()
    void startBackground()
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })
}
