import { beforeEach, describe, expect, it, vi } from 'vitest'
import { makePack, newState, packs, progress, resetFakes, ScriptedLlm } from './fixtures/ai/helpers'

vi.mock('../src/main/study/packStore', async () => (await import('./fixtures/ai/helpers')).packStoreMock)
vi.mock('../src/main/study/progress', async () => (await import('./fixtures/ai/helpers')).progressMock)
const sqlTutor = vi.fn(async () => ({ text: 'sql tutor reply' }))
vi.mock('../src/main/services/tutor', () => ({ tutorAsk: (...a: unknown[]) => (sqlTutor as unknown as (...x: unknown[]) => unknown)(...a) }))

import { setLlmForTests } from '../src/main/study/llm'
import { studyTutor } from '../src/main/study/tutor'

let llm: ScriptedLlm
beforeEach(() => {
  resetFakes()
  packs.set('demo', makePack('demo'))
  llm = new ScriptedLlm().on('', 'tutor reply', true)
  setLlmForTests(llm)
  sqlTutor.mockClear()
})

describe('studyTutor', () => {
  it('builds a pack-aware prompt and trims long lessons', async () => {
    const r = await studyTutor({ packId: 'demo', lessonId: 'l1', question: 'What is this?', context: 'my notes' })
    expect(r).toEqual({ text: 'tutor reply' })
    const c = llm.calls[0]
    expect(c.system).toMatch(/exactly one short check-question/)
    expect(c.system).toMatch(/Never invent sources/)
    expect(c.user).toContain('Demo pack')
    expect(c.user).toContain('lesson truncated')
    expect(c.user.length).toBeLessThan(8500)
    expect(c.user).toContain("<<<LEARNER'S TEXT\nmy notes")
    expect(c.user).toContain('AI-written, not yet verified')
  })
  it('withholds the model answer until the item has been attempted', async () => {
    await studyTutor({ packId: 'demo', itemId: 'e1', question: 'Hint?' })
    expect(llm.calls[0].user).toContain('Rubric (what a strong answer covers)')
    expect(llm.calls[0].user).not.toContain('MODEL-ANSWER-E1')
    progress.set('demo', { packId: 'demo', lessonsRead: [], lastStudiedAt: null, items: { e1: { ...newState('e1'), attempts: 1 } } })
    await studyTutor({ packId: 'demo', itemId: 'e1', question: 'Why?' })
    expect(llm.calls[1].user).toContain('MODEL-ANSWER-E1')
    await studyTutor({ packId: 'demo', itemId: 'q1', question: 'Why?' })
    expect(llm.calls[2].user).toContain('withheld')
  })
  it('returns an error (not a throw) without an engine or on failure', async () => {
    llm.isAvailable = false
    expect((await studyTutor({ packId: 'demo', question: 'x' })).error).toMatch(/No AI engine/)
    llm.isAvailable = true
    setLlmForTests(new ScriptedLlm().on('', new Error('boom')))
    expect(await studyTutor({ packId: 'demo', question: 'x' })).toEqual({ text: '', error: 'The AI tutor could not answer: boom' })
    expect((await studyTutor({ packId: 'missing', question: 'x' })).error).toMatch(/Pack not found/)
  })
  it('delegates to the SQL tutor for sql packs with a sql item or lesson open', async () => {
    const p = makePack('sqlpack')
    p.manifest.capabilities = ['sql']
    packs.set('sqlpack', p)
    expect(await studyTutor({ packId: 'sqlpack', itemId: 'sql1', question: 'hint', context: 'select 1' })).toEqual({ text: 'sql tutor reply' })
    expect(sqlTutor).toHaveBeenCalledWith({ question: 'hint', lessonId: undefined, exerciseId: 'sql1', sql: 'select 1' })
    await studyTutor({ packId: 'sqlpack', lessonId: 'l1', question: 'what' })
    expect(sqlTutor).toHaveBeenCalledTimes(2)
    // a non-sql item inside a sql pack uses the generic tutor
    await studyTutor({ packId: 'sqlpack', itemId: 'e1', question: 'what' })
    expect(sqlTutor).toHaveBeenCalledTimes(2)
    expect(llm.calls).toHaveLength(1)
  })
})
