import { contextBridge, ipcRenderer } from 'electron'
import type { SsgApi } from '../shared/ipc'

const call =
  <K extends keyof SsgApi>(name: K) =>
  (...args: Parameters<SsgApi[K]>): ReturnType<SsgApi[K]> =>
    ipcRenderer.invoke(`ssg:${name}`, ...args) as ReturnType<SsgApi[K]>

const api: SsgApi = {
  dbStatus: call('dbStatus'),
  dbConnectMssql: call('dbConnectMssql'),
  dbUse: call('dbUse'),
  dbReset: call('dbReset'),
  runQuery: call('runQuery'),
  lessons: call('lessons'),
  exercises: call('exercises'),
  cheatSheet: call('cheatSheet'),
  grade: call('grade'),
  aiStatus: call('aiStatus'),
  aiUse: call('aiUse'),
  aiSetApiKey: call('aiSetApiKey'),
  tutorAsk: call('tutorAsk'),
  savedQueries: call('savedQueries'),
  saveQuery: call('saveQuery'),
  deleteQuery: call('deleteQuery'),
  progress: call('progress'),
  markExercise: call('markExercise'),
  markLesson: call('markLesson'),
  resetProgress: call('resetProgress')
}

// contextIsolation is always on, so the bridge is the only path.
contextBridge.exposeInMainWorld('ssg', api)
