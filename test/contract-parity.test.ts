// The browser mock (src/renderer/src/mock/study.ts) and the real main-process services must expose the same
// contract, so the renderer cannot come to depend on mock-only behaviour.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { AnswerPayload, GradeOutcome, InterviewConfig, InterviewSession, Pack, PackBrief, PackItem, PackPage, StudioJob, StudyApi } from '../src/shared/pack'
import { configureStore } from '../src/main/services/store'
import { configureStudyPaths } from '../src/main/study/paths'
import { setLlmForTests, type Llm } from '../src/main/study/llm'
import { handlers, STUDY_METHODS } from '../src/main/study/ipc'
import { waitForJob } from '../src/main/studio/jobs'

const root = join(__dirname, '..')
let mock: StudyApi
let dir: string

// Declared keys of the contract, from src/shared/pack.ts. Optional keys may be absent on either side.
const KEYS = {
  summary: ['manifest', 'counts', 'progress'],
  counts: ['lessons', 'items', 'byType'],
  progress: ['lessonsRead', 'lessonsTotal', 'itemsSeen', 'itemsTotal', 'dueNow', 'mastery', 'readiness', 'modules', 'lastStudiedAt'],
  moduleReadiness: ['moduleId', 'lessonsRead', 'lessonsTotal', 'itemsSeen', 'itemsTotal', 'mastery'],
  manifest: ['schema', 'id', 'title', 'subtitle', 'description', 'goal', 'origin', 'capabilities', 'instruments', 'accent', 'icon', 'createdAt', 'updatedAt', 'version', 'modules'],
  manifestOptional: ['brief', 'tabs'],
  outcome: ['itemId', 'score', 'pass', 'gradedBy', 'feedbackMd', 'state'],
  outcomeOptional: ['points', 'followUp', 'error', 'detail'],
  itemState: ['itemId', 'attempts', 'lastScore', 'bestScore', 'lastAttemptAt', 'ease', 'intervalDays', 'dueAt', 'lapses'],
  session: ['id', 'config', 'startedAt', 'endedAt', 'turns', 'current', 'report'],
  turn: ['index', 'itemId', 'questionMd', 'isFollowUp', 'answer', 'outcome', 'secondsTaken'],
  report: ['overall', 'byModule', 'strengths', 'gaps', 'drillItemIds', 'summaryMd'],
  job: ['id', 'kind', 'packId', 'title', 'state', 'steps', 'progress', 'startedAt', 'endedAt'],
  jobOptional: ['error', 'outline'],
  step: ['key', 'label', 'state'],
  stepOptional: ['detail'],
  stats: ['streakDays', 'today', 'last30', 'dailyGoalMinutes'],
  day: ['date', 'minutes', 'itemsAnswered', 'lessonsRead'],
  settings: ['theme', 'dailyGoalMinutes', 'onboarded', 'lastPackId', 'generationModel'],
  notes: ['packId', 'notesMd', 'stories']
}

/** Every required key present, nothing outside required + optional. */
function expectKeys(label: string, obj: unknown, required: string[], optional: string[] = []): void {
  expect(obj, label).toBeTruthy()
  const have = Object.keys(obj as object)
  for (const k of required) expect(have, `${label}: missing "${k}"`).toContain(k)
  for (const k of have) expect([...required, ...optional], `${label}: unexpected "${k}"`).toContain(k)
}

function expectSummary(label: string, s: unknown): void {
  const x = s as { manifest: unknown; counts: { byType: object }; progress: { modules: unknown[] } }
  expectKeys(`${label}`, x, KEYS.summary)
  expectKeys(`${label}.manifest`, x.manifest, KEYS.manifest, KEYS.manifestOptional)
  expectKeys(`${label}.counts`, x.counts, KEYS.counts)
  expect(Object.keys(x.counts.byType).sort(), `${label}.byType`).toEqual(['diagnose', 'explain', 'instrument', 'mcq', 'recall', 'sequence', 'sql'])
  expectKeys(`${label}.progress`, x.progress, KEYS.progress)
  expect(x.progress.modules.length).toBeGreaterThan(0)
  expectKeys(`${label}.progress.modules[0]`, x.progress.modules[0], KEYS.moduleReadiness)
}

function expectOutcome(label: string, o: GradeOutcome): void {
  expectKeys(label, o, KEYS.outcome, KEYS.outcomeOptional)
  expectKeys(`${label}.state`, o.state, KEYS.itemState)
  expect(typeof o.score).toBe('number')
  expect(o.score).toBeGreaterThanOrEqual(0)
  expect(o.score).toBeLessThanOrEqual(1)
  expect(['auto', 'ai', 'self']).toContain(o.gradedBy)
  expect(typeof o.pass).toBe('boolean')
  expect(typeof o.feedbackMd).toBe('string')
  if (o.points) for (const p of o.points) {
    expectKeys(`${label}.points[]`, p, ['point', 'verdict', 'note'])
    expect(['covered', 'partial', 'missed']).toContain(p.verdict)
  }
}

function expectSession(label: string, s: InterviewSession): void {
  expectKeys(label, s, KEYS.session)
  expectKeys(`${label}.config`, s.config, ['packId', 'moduleIds', 'questionCount', 'minutesPerQuestion', 'includeFollowUps', 'focusWeak', 'persona'])
  expect(s.turns.length).toBeGreaterThan(0)
  for (const t of s.turns) expectKeys(`${label}.turn`, t, KEYS.turn)
}

function expectJob(label: string, j: StudioJob): void {
  expectKeys(label, j, KEYS.job, KEYS.jobOptional)
  expect(['queued', 'running', 'done', 'failed', 'cancelled']).toContain(j.state)
  for (const s of j.steps) expectKeys(`${label}.step`, s, KEYS.step, KEYS.stepOptional)
}

class Fake implements Llm {
  async available(): Promise<boolean> { return true }
  async complete(_s: string, u: string): Promise<string> {
    if (u.includes('Return exactly this JSON')) {
      const n = Number(u.match(/exactly (\d+) entries/)?.[1] ?? 1)
      return JSON.stringify({ points: Array.from({ length: n }, (_, i) => ({ point: `p${i}`, verdict: 'partial', note: 'n' })), feedback: 'fb', followUp: 'next?' })
    }
    if (u.includes('Draft the OUTLINE')) return JSON.stringify({ title: 'T', subtitle: 's', description: 'd', icon: 'Cpu', accent: '#123456', modules: [{ id: 'a', title: 'A', summary: 's', lessons: [{ title: 'L', summary: 's', minutes: 5 }], itemPlan: { recall: 1 } }] })
    return 'ok'
  }
}

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'parity-'))
  configureStudyPaths({ dataDir: dir })
  configureStore({ dir })
  setLlmForTests(new Fake())
  vi.stubGlobal('window', globalThis) // the mock calls window.setTimeout
  mock = (await import('../src/renderer/src/mock/study')).studyMock
})
afterAll(() => {
  setLlmForTests(null)
  vi.unstubAllGlobals()
  rmSync(dir, { recursive: true, force: true })
})

describe('method set', () => {
  const iface = readFileSync(join(root, 'src/shared/pack.ts'), 'utf8')
  const body = iface.slice(iface.indexOf('export interface StudyApi {'))
  const declared = [...body.matchAll(/^ {2}(\w+)\(/gm)].map((m) => m[1]).sort()

  it('StudyApi declares every method once', () => {
    expect(declared.length).toBeGreaterThan(40)
    expect(new Set(declared).size).toBe(declared.length)
  })
  it('the mock implements exactly StudyApi', () => {
    expect(Object.keys(mock).sort()).toEqual(declared)
  })
  it('the real ipc handlers implement StudyApi minus the onJob event', () => {
    expect([...STUDY_METHODS].sort()).toEqual(declared.filter((m) => m !== 'onJob' && m !== 'onVerifyTool'))
  })
  it('the preload exposes exactly StudyApi', () => {
    const src = readFileSync(join(root, 'src/preload/index.ts'), 'utf8')
    const exposed = [...src.matchAll(/^\s+(\w+): sc\('(\w+)'\)/gm)].map((m) => { expect(m[1]).toBe(m[2]); return m[1] })
    expect([...exposed, 'onJob', 'onVerifyTool'].sort()).toEqual(declared)
  })
})

describe('shapes agree for the same calls', () => {
  const real = handlers as unknown as StudyApi
  const both = [['mock', () => mock], ['real', () => real]] as const

  it.each(both)('listPacks summary: %s', async (_n, get) => {
    const list = await get().listPacks()
    expect(list.length).toBeGreaterThanOrEqual(2)
    for (const s of list) expectSummary(s.manifest.id, s)
  })

  it.each(both)('getPack, getProgress, stats, settings, notes: %s', async (_n, get) => {
    const api = get()
    const id = (await api.listPacks())[0].manifest.id
    const pack = await api.getPack(id)
    expectKeys('pack', pack, ['manifest', 'lessons', 'items', 'cheatsheet', 'customInstruments'], ['pages'])
    expectKeys('lesson', pack.lessons[0], ['id', 'moduleId', 'order', 'title', 'minutes', 'difficulty', 'bodyMd', 'keyPoints', 'sources', 'verified'], ['sqlExamples', 'legacyDiagram'])
    expectKeys('progress', await api.getProgress(id), ['packId', 'lessonsRead', 'items', 'lastStudiedAt'])
    expectKeys('stats', await api.stats(), KEYS.stats)
    expectKeys('stats.today', (await api.stats()).today, KEYS.day)
    expectKeys('settings', await api.getSettings(), KEYS.settings)
    expectKeys('notes', await api.getNotes(id), KEYS.notes)
    expectKeys('markLessonRead', await api.markLessonRead(id, pack.lessons[0].id, true), KEYS.progress)
  })

  // One answer of every type, on a pack of that side that has the type. Both sides must return a GradeOutcome.
  const payloadFor = (item: PackItem): AnswerPayload => {
    switch (item.type) {
      case 'recall': return { type: 'recall', grade: 'good' }
      case 'mcq': return { type: 'mcq', selected: item.correct }
      case 'sequence': return { type: 'sequence', order: item.steps.map((_, i) => i), shownOrder: item.steps.map((_, i) => (i + 1) % item.steps.length) }
      case 'explain': return { type: 'explain', text: 'An answer that is long enough to be graded.' }
      case 'diagnose': return { type: 'diagnose', text: 'An answer that is long enough to be graded.' }
      case 'sql': return { type: 'sql', sql: item.solution.pglite }
      case 'instrument': return { type: 'instrument', instrument: item.instrument, submission: null }
    }
  }
  it.each(both)('GradeOutcome for recall, mcq, sequence, explain, diagnose and a self-scored explain: %s', async (_n, get) => {
    const api = get()
    const pack: Pack = await api.getPack('ai-devtools-support')
    for (const type of ['recall', 'mcq', 'sequence', 'explain', 'diagnose'] as const) {
      const item = pack.items.find((i) => i.type === type)!
      const o = await api.answer(pack.manifest.id, item.id, payloadFor(item))
      expectOutcome(type, o)
      if (type === 'mcq' || type === 'sequence') expect(o).toMatchObject({ score: 1, pass: true, gradedBy: 'auto' })
      if (type === 'recall') expect(o.gradedBy).toBe('self')
    }
    const ex = pack.items.filter((i) => i.type === 'explain')[1]
    const self = await api.answer(pack.manifest.id, ex.id, { type: 'explain', text: 'x', selfScore: 0.8 })
    expectOutcome('self', self)
    expect(self.gradedBy).toBe('self')
  })

  // Instruments: the same calls on both sides must give the same shapes (and the same refusals).
  const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAIAAAD8GO2jAAAAKElEQVR4nO3NsQ0AAAzCMP5/un0CNkuZ41wybXsHAAAAAAAAAAAAxR4yw/wuPL6QkAAAAABJRU5ErkJggg=='
  it.each(both)('instrument calls: numeric answer, scratch state, photos, log, custom tools, catalog: %s', async (_n, get) => {
    const api = get()
    const created = await api.createEmptyPack('Parity tools', 'skill')
    const id = created.manifest.id
    const item: PackItem = { id: 'n1', moduleId: created.manifest.modules[0].id, difficulty: 'basic', tags: [], title: 'Numeric', type: 'instrument', instrument: 'numeric', promptMd: 'How many?', config: { answer: 10, tolerance: { abs: 1 }, unit: 'g', workedSolutionMd: 'ten' } }
    const saved = await api.saveItem(id, item)
    expectKeys('saved pack', saved, ['manifest', 'lessons', 'items', 'cheatsheet', 'customInstruments'], ['pages'])
    expect(saved.manifest.instruments.map((u) => u.id)).toEqual(['numeric'])
    expectKeys('instrument use', saved.manifest.instruments[0], ['id', 'purpose'])

    const o = await api.answer(id, 'n1', { type: 'instrument', instrument: 'numeric', submission: { value: 10.5 } })
    expectOutcome('numeric', o)
    expect(o).toMatchObject({ score: 1, pass: true, gradedBy: 'auto' })
    expect(o.detail).toMatchObject({ expected: 10, value: 10.5, ok: true })
    const wrong = await api.answer(id, 'n1', { type: 'instrument', instrument: 'numeric', submission: { value: 99 } })
    expect(wrong.score).toBe(0)
    await expect(api.answer(id, 'n1', { type: 'instrument', instrument: 'numeric', submission: { value: 'abc' } })).rejects.toThrow()
    await expect(api.answer(id, 'n1', { type: 'recall', grade: 'good' })).rejects.toThrow()

    expect(await api.getItemScratch(id, 'n1')).toBeNull()
    await api.saveItemScratch(id, 'n1', { draft: [1, 2, 3] })
    expect(await api.getItemScratch(id, 'n1')).toEqual({ draft: [1, 2, 3] })
    await expect(api.saveItemScratch(id, 'n1', { big: 'x'.repeat(60_000) })).rejects.toThrow(/50 KB/)
    await api.saveItemScratch(id, 'n1', null)
    expect(await api.getItemScratch(id, 'n1')).toBeNull()

    const photo = await api.savePracticePhoto(id, PNG)
    expectKeys('photo', photo, ['id'])
    expect(await api.getPracticePhoto(id, photo.id)).toBe(PNG)
    expect(await api.getPracticePhoto(id, 'f'.repeat(24))).toBeNull()
    await expect(api.savePracticePhoto(id, 'data:image/gif;base64,R0lGODlh')).rejects.toThrow()
    expect(await api.listPracticeLog(id)).toEqual([])

    const html = '<!doctype html><html><body><script>parent.postMessage({ t: "ready" }, "*")</script></body></html>'
    const withTool = await api.saveCustomInstrument(id, { id: 'custom:tool', title: 'Tool', description: 'd', html, grading: 'self', origin: 'manual' })
    expect(withTool.customInstruments.map((c) => c.id)).toEqual(['custom:tool'])
    await expect(api.saveCustomInstrument(id, { id: 'custom:bad', title: 'Bad', description: '', html: '<script>fetch("x")</script>', grading: 'self', origin: 'manual' })).rejects.toThrow()
    await api.saveItem(id, { ...item, id: 'c1', title: 'Uses tool', instrument: 'custom:tool', config: {} } as PackItem)
    await expect(api.deleteCustomInstrument(id, 'custom:tool')).rejects.toThrow(/Uses tool/)
    await api.deleteItem(id, 'c1')
    expect((await api.deleteCustomInstrument(id, 'custom:tool')).customInstruments).toEqual([])
    await expect(api.saveManifest(id, { instruments: [] })).rejects.toThrow(/still used/)

    const catalog = await api.instrumentCatalog()
    expect(catalog.map((i) => i.id)).toEqual(expect.arrayContaining(['sql', 'numeric']))
    for (const i of catalog) expectKeys(`catalog ${i.id}`, i, ['id', 'title', 'description', 'grading', 'goodFor'])
    await expect(api.saveCustomInstrument('sql-server', { id: 'custom:x', title: 'x', description: '', html, grading: 'self', origin: 'manual' })).rejects.toThrow(/read-only|Built-in/)
  })

  it.each(both)('saveTabs: rename, reorder, hide, pages, removal, refusals: %s', async (_n, get) => {
    const api = get()
    const created = await api.createEmptyPack('Parity tabs', 'skill')
    const id = created.manifest.id
    expect(created.manifest).not.toHaveProperty('tabs')
    const a: PackPage = { id: 'recipes', title: 'Recipes', bodyMd: 'Mix **well**.' }
    const saved = await api.saveTabs(id, [{ id: 'page:recipes' }, { id: 'learn', label: 'Method' }, { id: 'review', hidden: true }], [a])
    expectKeys('saveTabs pack', saved, ['manifest', 'lessons', 'items', 'cheatsheet', 'customInstruments'], ['pages'])
    expectKeys('saveTabs manifest', saved.manifest, KEYS.manifest, [...KEYS.manifestOptional])
    expect(saved.pages).toEqual([a])
    expect(saved.manifest.tabs).toEqual([{ id: 'page:recipes' }, { id: 'learn', label: 'Method' }, { id: 'review', hidden: true }])
    expect((await api.getPack(id)).pages).toEqual([a])
    // a listed page that is not in the page list is dropped from the tabs; junk is cleaned
    const cleaned = await api.saveTabs(id, [{ id: 'page:ghost' }, { id: 'learn', label: ' Steps ' }, { id: 'learn' }], [a])
    expect(cleaned.manifest.tabs).toEqual([{ id: 'learn', label: 'Steps' }])
    // removing the pages removes the field and the tab list entry
    const bare = await api.saveTabs(id, [{ id: 'page:recipes' }], [])
    expect(bare.pages ?? []).toEqual([])
    expect(bare.manifest.tabs ?? []).toEqual([])
    expect(bare.manifest.version).toBeGreaterThan(created.manifest.version)
    await expect(api.saveTabs(id, [], [{ id: 'x', title: '  ', bodyMd: '' }])).rejects.toThrow()
    await expect(api.saveTabs('sql-server', [], [])).rejects.toThrow(/read-only|Built-in/i)
    await expect(api.saveTabs('no-such-pack', [], [])).rejects.toThrow(/not found/i)
  })

  it.each(both)('generateInstrument returns a StudioJob of kind instrument: %s', async (name, get) => {
    const api = get()
    const created = await api.createEmptyPack('Parity gen', 'skill')
    const queued = await api.generateInstrument(created.manifest.id, 'a symmetry checker')
    expectJob('generateInstrument', queued)
    expect(queued.kind).toBe('instrument')
    let done: StudioJob = queued
    if (name === 'real') done = await waitForJob(queued.id)
    else for (let i = 0; i < 100 && done.state !== 'failed' && done.state !== 'done'; i++) { await new Promise((r) => setTimeout(r, 100)); done = (await api.listJobs()).find((j) => j.id === queued.id) ?? done }
    // the real service with this test's fake engine (which cannot write a tool) fails with a message; the mock's scripted engine succeeds
    expect(done.state).toBe(name === 'real' ? 'failed' : 'done')
    if (name === 'real') expect(done.error).toMatch(/format|tool/i)
    expect(done.steps.length).toBeGreaterThanOrEqual(5)
  })

  it.each(both)('a wrong sequence answer scores below the pass mark: %s', async (_n, get) => {
    const api = get()
    const pack = await api.getPack('ai-devtools-support')
    const item = pack.items.filter((i) => i.type === 'sequence')[1] ?? pack.items.find((i) => i.type === 'sequence')!
    if (item.type !== 'sequence') throw new Error('no sequence')
    const n = item.steps.length
    const o = await api.answer(pack.manifest.id, item.id, { type: 'sequence', order: Array.from({ length: n }, (_, i) => n - 1 - i), shownOrder: Array.from({ length: n }, (_, i) => i) })
    expect(o.pass).toBe(false)
    await expect(api.answer(pack.manifest.id, item.id, { type: 'sequence', order: [0], shownOrder: [0] })).rejects.toThrow()
  })

  it.each(both)('InterviewSession: start, getInterview, answer, finish, list: %s', async (_n, get) => {
    const api = get()
    const cfg: InterviewConfig = { packId: 'ai-devtools-support', moduleIds: [], questionCount: 3, minutesPerQuestion: 3, includeFollowUps: false, focusWeak: false, persona: 'technical' }
    const s = await api.startInterview(cfg)
    expectSession('start', s)
    expect(s.endedAt).toBeNull()
    expect(s.report).toBeNull()
    expect((await api.getInterview(s.id))?.id).toBe(s.id)
    expect(await api.getInterview('iv-does-not-exist')).toBeNull()
    expectSession('answer', await api.answerInterview(s.id, 'my answer', 20))
    await api.skipInterviewQuestion(s.id)
    await api.skipInterviewQuestion(s.id)
    const fin = await api.finishInterview(s.id)
    expectSession('finish', fin)
    expectKeys('report', fin.report, KEYS.report)
    expect(fin.endedAt).toBeTruthy()
    expect((await api.listInterviews('ai-devtools-support')).map((x) => x.id)).toContain(s.id)
  })

  it.each(both)('StudioJob from draftOutline, with an outline once done: %s', async (name, get) => {
    const api = get()
    const brief: PackBrief = { topic: 'T', goal: 'skill', material: 'm', urls: [], level: 'new', depth: 'quick', emphasis: '' }
    const queued = await api.draftOutline(brief)
    expectJob('queued', queued)
    expect(queued.kind).toBe('outline')
    let done: StudioJob
    if (name === 'real') done = await waitForJob(queued.id)
    else {
      done = queued
      for (let i = 0; i < 100 && done.state !== 'done' && done.state !== 'failed'; i++) {
        await new Promise((r) => setTimeout(r, 100))
        done = (await api.listJobs()).find((j) => j.id === queued.id) ?? done
      }
    }
    expectJob('done', done)
    expect(done.state).toBe('done')
    expectKeys('outline', done.outline, ['title', 'subtitle', 'description', 'icon', 'accent', 'modules', 'instruments', 'customSpecs'], ['tabs'])
    expectKeys('outline.module', done.outline!.modules[0], ['id', 'title', 'summary', 'lessons', 'itemPlan'])
  })
})
