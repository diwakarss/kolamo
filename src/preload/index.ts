import { contextBridge, ipcRenderer } from 'electron'
import type { SsgApi } from '../shared/ipc'
import type { StudyApi, StudioJob, ToolVerifyRequest } from '../shared/pack'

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

type StudyMethod = Exclude<keyof StudyApi, 'onJob' | 'onVerifyTool'>
const sc =
  <K extends StudyMethod>(name: K) =>
  (...args: Parameters<StudyApi[K]>): ReturnType<StudyApi[K]> =>
    ipcRenderer.invoke(`study:${name}`, ...args) as ReturnType<StudyApi[K]>

const study: StudyApi = {
  listPacks: sc('listPacks'),
  getPack: sc('getPack'),
  deletePack: sc('deletePack'),
  duplicatePack: sc('duplicatePack'),
  exportPack: sc('exportPack'),
  importPack: sc('importPack'),
  validatePack: sc('validatePack'),
  saveManifest: sc('saveManifest'),
  saveLesson: sc('saveLesson'),
  deleteLesson: sc('deleteLesson'),
  saveItem: sc('saveItem'),
  deleteItem: sc('deleteItem'),
  saveCheatsheet: sc('saveCheatsheet'),
  saveTabs: sc('saveTabs'),
  createEmptyPack: sc('createEmptyPack'),
  savePracticePhoto: sc('savePracticePhoto'),
  getPracticePhoto: sc('getPracticePhoto'),
  listPracticeLog: sc('listPracticeLog'),
  deletePracticeEntry: sc('deletePracticeEntry'),
  saveCustomInstrument: sc('saveCustomInstrument'),
  deleteCustomInstrument: sc('deleteCustomInstrument'),
  revertCustomInstrument: sc('revertCustomInstrument'),
  verifyToolResult: sc('verifyToolResult'),
  generateInstrument: sc('generateInstrument'),
  instrumentCatalog: sc('instrumentCatalog'),
  saveItemScratch: sc('saveItemScratch'),
  getItemScratch: sc('getItemScratch'),
  getProgress: sc('getProgress'),
  markLessonRead: sc('markLessonRead'),
  setLessonVerified: sc('setLessonVerified'),
  answer: sc('answer'),
  dueItems: sc('dueItems'),
  resetProgress: sc('resetProgress'),
  stats: sc('stats'),
  logStudyTime: sc('logStudyTime'),
  startInterview: sc('startInterview'),
  answerInterview: sc('answerInterview'),
  skipInterviewQuestion: sc('skipInterviewQuestion'),
  finishInterview: sc('finishInterview'),
  listInterviews: sc('listInterviews'),
  getInterview: sc('getInterview'),
  tutor: sc('tutor'),
  fetchSources: sc('fetchSources'),
  draftOutline: sc('draftOutline'),
  generatePack: sc('generatePack'),
  extendPack: sc('extendPack'),
  moreItems: sc('moreItems'),
  regenerateLesson: sc('regenerateLesson'),
  verifySources: sc('verifySources'),
  listJobs: sc('listJobs'),
  cancelJob: sc('cancelJob'),
  onJob: (listener) => {
    const handler = (_e: unknown, job: StudioJob): void => listener(job)
    ipcRenderer.on('study:job', handler)
    return () => {
      ipcRenderer.removeListener('study:job', handler)
    }
  },
  onVerifyTool: (listener) => {
    const handler = (_e: unknown, req: ToolVerifyRequest): void => listener(req)
    ipcRenderer.on('study:verify-tool', handler)
    return () => {
      ipcRenderer.removeListener('study:verify-tool', handler)
    }
  },
  getNotes: sc('getNotes'),
  saveNotes: sc('saveNotes'),
  getSettings: sc('getSettings'),
  saveSettings: sc('saveSettings'),
  openExternal: sc('openExternal'),
  revealDataFolder: sc('revealDataFolder')
}

// contextIsolation is always on, so the bridge is the only path.
contextBridge.exposeInMainWorld('ssg', api)
contextBridge.exposeInMainWorld('study', study)
