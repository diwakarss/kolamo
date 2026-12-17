import type { StudyApi } from '../../shared/pack'
import * as packStore from './packStore'
import * as progress from './progress'
import * as notes from './notes'
import * as settings from './settings'
import * as grading from './grading'
import * as interview from './interview'
import * as tutor from './tutor'
import * as practice from './practice'
import { catalog } from '../instruments'
import * as customInstrument from '../studio/customInstrument'
import { handleVerifyResponse } from '../studio/toolVerifier'
import * as jobs from '../studio/jobs'
import * as generator from '../studio/generator'
import { fetchSources } from '../studio/fetchSources'

/** Methods that travel over `study:<method>` invoke channels (onJob is an event subscription, handled in the preload). */
export type StudyMethod = Exclude<keyof StudyApi, 'onJob' | 'onVerifyTool'>

type Handlers = { [K in StudyMethod]: (...args: Parameters<StudyApi[K]>) => Promise<Awaited<ReturnType<StudyApi[K]>>> }

async function electron(): Promise<typeof import('electron')> {
  return import('electron')
}

// TypeScript enforces that every StudyApi method has a handler here.
export const handlers: Handlers = {
  listPacks: () => packStore.listPacks(),
  getPack: (id) => packStore.getPack(id),
  deletePack: async (id) => {
    const left = await packStore.deletePack(id)
    interview.forgetPackInterviews(id)
    return left
  },
  duplicatePack: (id, title) => packStore.duplicatePack(id, title),
  exportPack: (id) => packStore.exportPack(id),
  importPack: () => packStore.importPack(),
  validatePack: (id) => packStore.validatePack(id),

  saveManifest: (id, patch) => packStore.saveManifest(id, patch),
  saveLesson: (id, lesson) => packStore.saveLesson(id, lesson),
  deleteLesson: (id, lessonId) => packStore.deleteLesson(id, lessonId),
  saveItem: (id, item) => packStore.saveItem(id, item),
  deleteItem: (id, itemId) => packStore.deleteItem(id, itemId),
  saveCheatsheet: (id, entries) => packStore.saveCheatsheet(id, entries),
  saveTabs: (id, tabs, pages) => packStore.saveTabs(id, tabs, pages),
  createEmptyPack: (title, goal) => packStore.createEmptyPack(title, goal),

  savePracticePhoto: (id, dataUrl) => practice.savePracticePhoto(id, dataUrl),
  getPracticePhoto: (id, photoId) => practice.getPracticePhoto(id, photoId),
  listPracticeLog: (id) => practice.listPracticeLog(id),
  deletePracticeEntry: (id, entryId) => practice.deletePracticeEntry(id, entryId),
  saveCustomInstrument: (id, inst) => packStore.saveCustomInstrument(id, inst),
  deleteCustomInstrument: (id, instId, deleteItems) => packStore.deleteCustomInstrument(id, instId, deleteItems === true),
  revertCustomInstrument: (id, instId) => packStore.revertCustomInstrument(id, instId),
  verifyToolResult: async (res) => handleVerifyResponse(res),
  generateInstrument: (id, spec, amendOf, opts) => customInstrument.generateInstrument(id, spec, amendOf, opts),
  instrumentCatalog: async () => catalog(),
  saveItemScratch: (id, itemId, state) => practice.saveItemScratch(id, itemId, state),
  getItemScratch: (id, itemId) => practice.getItemScratch(id, itemId),

  getProgress: (id) => progress.getProgress(id),
  markLessonRead: (id, lessonId, read) => progress.markLessonRead(id, lessonId, read),
  setLessonVerified: (id, lessonId, verified) => packStore.setLessonVerified(id, lessonId, verified),
  answer: (id, itemId, payload) => grading.answer(id, itemId, payload),
  dueItems: (id, limit) => progress.dueItems(id, limit),
  resetProgress: (id) => progress.resetProgress(id),
  stats: () => progress.stats(),
  logStudyTime: (id, seconds) => progress.logStudyTime(id, seconds),

  startInterview: (config) => interview.startInterview(config),
  answerInterview: (sid, answer, secs) => interview.answerInterview(sid, answer, secs),
  skipInterviewQuestion: (sid) => interview.skipInterviewQuestion(sid),
  finishInterview: (sid) => interview.finishInterview(sid),
  listInterviews: (id) => interview.listInterviews(id),
  getInterview: (sid) => interview.getInterview(sid),

  tutor: (req) => tutor.studyTutor(req),

  fetchSources: (urls) => fetchSources(urls),
  draftOutline: (brief) => generator.draftOutline(brief),
  generatePack: (brief, outline) => generator.generatePack(brief, outline),
  extendPack: (id, request) => generator.extendPack(id, request),
  moreItems: (id, moduleId, type, count, focus) => generator.moreItems(id, moduleId, type, count, focus),
  regenerateLesson: (id, lessonId, instruction) => generator.regenerateLesson(id, lessonId, instruction),
  verifySources: (id) => generator.verifySources(id),
  listJobs: () => jobs.listJobs(),
  cancelJob: (jobId) => jobs.cancelJob(jobId),

  getNotes: (id) => notes.getNotes(id),
  saveNotes: (n) => notes.saveNotes(n),

  getSettings: () => settings.getSettings(),
  saveSettings: (patch) => settings.saveSettings(patch),
  openExternal: async (url) => {
    if (!/^https?:\/\//i.test(url)) throw new Error('Only http(s) links can be opened')
    await (await electron()).shell.openExternal(url)
  },
  revealDataFolder: async () => {
    const { app, shell } = await electron()
    await shell.openPath(app.getPath('userData'))
  }
}

export const STUDY_METHODS = Object.keys(handlers) as StudyMethod[]

/** Registers `study:<method>` for every StudyApi method. Throws are rewrapped as readable Errors. */
export async function registerStudyIpc(): Promise<void> {
  const { ipcMain } = await electron()
  for (const name of STUDY_METHODS) {
    const fn = handlers[name] as (...a: unknown[]) => Promise<unknown>
    ipcMain.handle(`study:${name}`, async (_e, ...args) => {
      try {
        return await fn(...args)
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e)
        console.error(`[study] ${name} failed:`, e)
        throw new Error(msg || `${name} failed`)
      }
    })
  }
}
