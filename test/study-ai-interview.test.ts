import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { InterviewConfig } from '../src/shared/pack'
import { gradeJson, makePack, newState, packs, progress, recorded, resetFakes, ScriptedLlm } from './fixtures/ai/helpers'

const paths = vi.hoisted(() => ({ dir: '' }))
vi.mock('../src/main/study/paths', () => ({ dataDir: () => paths.dir }))
vi.mock('../src/main/study/packStore', async () => (await import('./fixtures/ai/helpers')).packStoreMock)
vi.mock('../src/main/study/progress', async () => (await import('./fixtures/ai/helpers')).progressMock)
vi.mock('../src/main/services/grader', () => ({ grade: vi.fn() }))

import { setLlmForTests } from '../src/main/study/llm'
import {
  answerInterview, finishInterview, listInterviews, resetInterviewCacheForTests, selectQuestions, selfScoreTurn, skipInterviewQuestion, startInterview
} from '../src/main/study/interview'

const cfg = (over: Partial<InterviewConfig> = {}): InterviewConfig => ({
  packId: 'demo', moduleIds: [], questionCount: 3, minutesPerQuestion: 3, includeFollowUps: true, focusWeak: false, persona: 'technical', ...over
})

let llm: ScriptedLlm
beforeEach(() => {
  paths.dir = mkdtempSync(join(tmpdir(), 'iv-'))
  resetFakes()
  resetInterviewCacheForTests()
  packs.set('demo', makePack('demo'))
  llm = new ScriptedLlm()
  setLlmForTests(llm)
})
afterEach(() => rmSync(paths.dir, { recursive: true, force: true }))

describe('selection', () => {
  it('uses only explain/diagnose items, honours module filter, is deterministic per seed, and caps at what exists', () => {
    const pack = packs.get('demo')!
    const a = selectQuestions(pack, cfg({ questionCount: 15 }), 'seed-1').map((i) => i.id)
    expect(a.sort()).toEqual(['d1', 'e1', 'e2', 'e3'])
    const x = selectQuestions(pack, cfg(), 'seed-x').map((i) => i.id)
    expect(selectQuestions(pack, cfg(), 'seed-x').map((i) => i.id)).toEqual(x)
    expect(selectQuestions(pack, cfg({ moduleIds: ['m2'] }), 's').map((i) => i.moduleId)).toEqual(expect.arrayContaining(['m2']))
    expect(selectQuestions(pack, cfg({ moduleIds: ['m2'], questionCount: 15 }), 's').map((i) => i.id).sort()).toEqual(['d1', 'e3'])
  })
  it('spreads across modules', () => {
    const pack = packs.get('demo')!
    let both = 0
    for (let i = 0; i < 40; i++) {
      const mods = new Set(selectQuestions(pack, cfg({ questionCount: 2 }), `s${i}`).map((q) => q.moduleId))
      if (mods.size === 2) both++
    }
    expect(both).toBeGreaterThan(25)
  })
  it('persona preferences: technical favours diagnose, recruiter favours personal', () => {
    const pack = packs.get('demo')!
    const first = (persona: InterviewConfig['persona']): Record<string, number> => {
      const c: Record<string, number> = {}
      for (let i = 0; i < 200; i++) {
        const id = selectQuestions(pack, cfg({ questionCount: 1, persona }), `p${i}`)[0].id
        c[id] = (c[id] ?? 0) + 1
      }
      return c
    }
    const t = first('technical')
    const r = first('recruiter')
    expect(t.d1).toBeGreaterThan(t.e2)
    expect(r.e2).toBeGreaterThan(r.d1)
  })
  it('focusWeak favours low best scores', () => {
    progress.set('demo', {
      packId: 'demo', lessonsRead: [], lastStudiedAt: null,
      items: { e1: { ...newState('e1'), bestScore: 1 }, e2: { ...newState('e2'), bestScore: 1 }, e3: { ...newState('e3'), bestScore: 1 } }
    })
    let d1 = 0
    for (let i = 0; i < 100; i++) if (selectQuestions(packs.get('demo')!, cfg({ questionCount: 1, focusWeak: true, persona: 'technical' }), `w${i}`)[0].id === 'd1') d1++
    expect(d1).toBeGreaterThan(60)
  })
  it('rejects when nothing is eligible', async () => {
    await expect(startInterview(cfg({ moduleIds: ['nope'] }))).rejects.toThrow(/no explain or diagnose questions/)
    const p = packs.get('demo')!
    p.items = p.items.filter((i) => i.type !== 'explain' && i.type !== 'diagnose')
    await expect(startInterview(cfg())).rejects.toThrow(/no explain or diagnose/)
  })
})

describe('interview flow with AI', () => {
  it('grades, records progress, inserts a follow-up, grades it, skips, finishes with a report, persists', async () => {
    llm
      // first graded answer: one point missed -> follow-up inserted
      .on('RUBRIC', [gradeJson(['covered', 'partial', 'missed'], 'What about inserts?'), gradeJson(['covered', 'covered', 'covered'], 'Anything else?')])
      .on('EXPECTED FINDINGS', gradeJson(['covered', 'covered']))
      .on('FOLLOW-UP QUESTION', '{"score":0.8,"feedback":"Good recovery."}')
      .on('debrief', 'Nice work overall.\n\n- Drill indexing')
    const s = await startInterview(cfg({ questionCount: 3 }))
    expect(s.turns).toHaveLength(3)
    expect(s.current).toBe(0)
    expect(s.turns.every((t) => t.itemId && !t.isFollowUp)).toBe(true)
    const firstItem = s.turns[0].itemId!

    let cur = await answerInterview(s.id, 'my answer', 42)
    // the first RUBRIC response depends on item type; handle both outcomes deterministically below
    const t0 = cur.turns[0]
    expect(t0.answer).toBe('my answer')
    expect(t0.secondsTaken).toBe(42)
    expect(t0.outcome?.gradedBy).toBe('ai')
    expect(recorded.some((r) => r.itemId === firstItem)).toBe(true)

    const followUpInserted = cur.turns[1].isFollowUp
    if (followUpInserted) {
      expect(cur.turns).toHaveLength(4)
      expect(cur.turns[1]).toMatchObject({ itemId: null, isFollowUp: true, questionMd: 'What about inserts?', index: 1 })
      expect(cur.turns.map((t) => t.index)).toEqual([0, 1, 2, 3])
      expect(cur.current).toBe(1)
      const before = recorded.length
      cur = await answerInterview(s.id, 'follow-up answer', 10)
      expect(cur.turns[1].outcome).toMatchObject({ score: 0.8, gradedBy: 'ai' })
      expect(recorded.length).toBe(before) // follow-ups are not item-backed
      expect(llm.callsMatching('Anything else?')).toBe(0)
    }
    // skip the next question
    cur = await skipInterviewQuestion(s.id)
    const skippedIdx = cur.current - 1
    expect(cur.turns[skippedIdx]).toMatchObject({ answer: null, outcome: null })
    // answer the rest
    while (cur.current < cur.turns.length) cur = await answerInterview(s.id, 'another answer', 5)

    const done = await finishInterview(s.id)
    expect(done.endedAt).toBeTruthy()
    expect(done.current).toBe(done.turns.length)
    const r = done.report!
    expect(r.summaryMd).toContain('Nice work overall')
    expect(r.overall).toBeGreaterThan(0)
    expect(r.overall).toBeLessThanOrEqual(1)
    expect(r.drillItemIds).toContain(done.turns[skippedIdx].itemId)
    expect(r.byModule.length).toBeGreaterThan(0)
    expect(new Set(r.strengths).size).toBe(r.strengths.length)
    expect(r.strengths.length).toBeLessThanOrEqual(5)
    expect(r.gaps.length).toBeLessThanOrEqual(5)

    // idempotent
    const again = await finishInterview(s.id)
    expect(again.endedAt).toBe(done.endedAt)
    expect(again.report).toEqual(done.report)

    // persisted, listed (finished only)
    expect(readdirSync(join(paths.dir, 'interviews'))).toEqual(['demo.json'])
    resetInterviewCacheForTests()
    const list = await listInterviews('demo')
    expect(list).toHaveLength(1)
    expect(list[0].id).toBe(s.id)
    expect(await listInterviews('other')).toEqual([])
  })

  it('does not insert follow-ups when disabled, when all points are covered, or on a follow-up turn', async () => {
    llm.on('RUBRIC', gradeJson(['covered', 'covered', 'covered'], 'Extra?'), true).on('EXPECTED FINDINGS', gradeJson(['covered', 'covered'], 'Extra?'), true)
    const all = await startInterview(cfg({ questionCount: 4 }))
    let cur = await answerInterview(all.id, 'a', 1)
    expect(cur.turns.length).toBe(4) // everything covered -> no follow-up even though one was offered
    void cur
    const off = await startInterview(cfg({ questionCount: 4, includeFollowUps: false }))
    for (let i = 0; i < 4; i++) cur = await answerInterview(off.id, 'a', 1)
    expect(cur.turns).toHaveLength(4)
    expect(cur.turns.some((t) => t.isFollowUp)).toBe(false)
  })

  it('a follow-up turn never spawns another follow-up and is graded against the missed points', async () => {
    llm
      .on('RUBRIC', gradeJson(['covered', 'missed', 'covered'], 'Dig deeper?'), true)
      .on('EXPECTED FINDINGS', gradeJson(['covered', 'missed'], 'Dig deeper?'), true)
      .on('FOLLOW-UP QUESTION', '{"score":0.4,"feedback":"Still thin."}')
    const s = await startInterview(cfg({ questionCount: 3 }))
    let cur = await answerInterview(s.id, 'a', 1)
    expect(cur.turns[1].isFollowUp).toBe(true)
    cur = await answerInterview(s.id, 'b', 1)
    expect(cur.turns[1].outcome?.score).toBe(0.4)
    expect(cur.turns[2].isFollowUp).toBe(false)
    const fu = llm.calls.find((c) => c.user.includes('FOLLOW-UP QUESTION'))!
    expect(fu.user).toMatch(/Notes only one clustered|Asks for df output|Describes own action|Mentions invalidation/) // the missed point text
    expect(fu.user).toContain("<<<LEARNER'S REPLY\nb")
  })

  it('an in-progress session resumes by id after a reload and is not listed', async () => {
    llm.on('RUBRIC', gradeJson(['covered', 'covered', 'covered']), true).on('EXPECTED FINDINGS', gradeJson(['covered', 'covered']), true)
    const s = await startInterview(cfg({ includeFollowUps: false }))
    await answerInterview(s.id, 'a', 1)
    resetInterviewCacheForTests()
    expect(await listInterviews('demo')).toEqual([])
    const cur = await answerInterview(s.id, 'b', 1)
    expect(cur.current).toBe(2)
    expect(cur.turns[0].answer).toBe('a')
    await expect(answerInterview('iv-missing', 'x', 1)).rejects.toThrow(/not found/)
  })

  it('a grading failure keeps the answer and leaves the outcome null, without breaking the flow', async () => {
    llm.on('RUBRIC', 'garbage', true).on('EXPECTED FINDINGS', 'garbage', true)
    const s = await startInterview(cfg())
    const cur = await answerInterview(s.id, 'my words', 1)
    expect(cur.turns[0]).toMatchObject({ answer: 'my words', outcome: null })
    expect(cur.current).toBe(1)
    expect(recorded).toHaveLength(0)
  })

  it('refuses to answer a finished interview', async () => {
    const s = await startInterview(cfg())
    await finishInterview(s.id)
    await expect(answerInterview(s.id, 'x', 1)).rejects.toThrow(/no question/)
    await expect(skipInterviewQuestion(s.id)).rejects.toThrow(/no question/)
  })
})

describe('interview without an AI engine', () => {
  it('records answers unscored, supports self-scoring, and builds a templated report', async () => {
    llm.isAvailable = false
    const s = await startInterview(cfg({ questionCount: 3 }))
    let cur = await answerInterview(s.id, 'a1', 3)
    expect(cur.turns[0]).toMatchObject({ answer: 'a1', outcome: null })
    expect(llm.calls).toHaveLength(0)
    cur = await answerInterview(s.id, 'a2', 3)
    cur = await skipInterviewQuestion(s.id)
    expect(cur.current).toBe(3)
    cur = await selfScoreTurn(s.id, 0, 0.9)
    expect(cur.turns[0].outcome).toMatchObject({ score: 0.9, gradedBy: 'self' })
    expect(recorded).toHaveLength(0)
    await selfScoreTurn(s.id, 1, 0.3, true)
    expect(recorded.at(-1)).toMatchObject({ itemId: cur.turns[1].itemId, score: 0.3 })
    const done = await finishInterview(s.id)
    const r = done.report!
    expect(r.overall).toBeCloseTo(0.6)
    expect(r.summaryMd).toContain('60%')
    expect(r.drillItemIds).toEqual(expect.arrayContaining([done.turns[1].itemId, done.turns[2].itemId]))
    expect(r.drillItemIds).not.toContain(done.turns[0].itemId)
    expect(r.strengths.length + r.gaps.length).toBeGreaterThan(0) // title fallback
    expect(llm.calls).toHaveLength(0)
  })
  it('finishing with nothing scored is tolerated', async () => {
    llm.isAvailable = false
    const s = await startInterview(cfg())
    const done = await finishInterview(s.id)
    expect(done.report?.overall).toBe(0)
    expect(done.report?.drillItemIds).toHaveLength(3)
    expect(done.report?.summaryMd).toBeTruthy()
  })
  it('the summary falls back to the template when the summary call fails', async () => {
    llm.on('debrief', new Error('down'), true)
    const s = await startInterview(cfg())
    const done = await finishInterview(s.id)
    expect(done.report?.summaryMd).toMatch(/Overall score/)
  })
})
