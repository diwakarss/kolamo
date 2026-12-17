import { describe, expect, it } from 'vitest'
import { STUDY_METHODS } from '../src/main/study/ipc'

// Hand-written on purpose: adding a StudyApi method forces an update here and in ipc.ts / the preload.
const EXPECTED = [
  'listPacks', 'getPack', 'deletePack', 'duplicatePack', 'exportPack', 'importPack', 'validatePack',
  'saveManifest', 'saveLesson', 'deleteLesson', 'saveItem', 'deleteItem', 'saveCheatsheet', 'saveTabs', 'createEmptyPack',
  'getProgress', 'markLessonRead', 'setLessonVerified', 'answer', 'dueItems', 'resetProgress', 'stats', 'logStudyTime',
  'startInterview', 'answerInterview', 'skipInterviewQuestion', 'finishInterview', 'listInterviews', 'getInterview',
  'tutor',
  'fetchSources', 'draftOutline', 'generatePack', 'extendPack', 'moreItems', 'regenerateLesson', 'verifySources',
  'listJobs', 'cancelJob',
  'getNotes', 'saveNotes',
  'getSettings', 'saveSettings', 'openExternal', 'revealDataFolder',
  'savePracticePhoto', 'getPracticePhoto', 'listPracticeLog', 'deletePracticeEntry', 'saveCustomInstrument', 'deleteCustomInstrument', 'revertCustomInstrument', 'verifyToolResult', 'generateInstrument', 'instrumentCatalog', 'saveItemScratch', 'getItemScratch'
]

describe('study ipc', () => {
  it('registers a handler for every StudyApi method (onJob is an event, not a handler)', () => {
    expect([...STUDY_METHODS].sort()).toEqual([...EXPECTED].sort())
    expect(STUDY_METHODS).not.toContain('onJob')
  })
})
