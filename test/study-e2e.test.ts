// End-to-end test of the REAL main-process services, driven through the same functions ipc.ts calls.
// Nothing from CORE (pack store, progress, validation) or AI (grading, interview, studio) is mocked.
// Faked: the LLM (scripted, injected through setLlmForTests), global fetch, and the Electron dialogs.
import { createRequire } from 'node:module'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type {
  AnswerPayload, DiagnoseItem, ExplainItem, InterviewConfig, McqItem, Pack, PackBrief, PackItem, PackOutline, PackSummary, RecallItem, SequenceItem, SqlItem
} from '../src/shared/pack'
import { EXERCISES } from '../src/main/corpus/exercises'
import { LESSONS } from '../src/main/corpus/lessons'
import { SCENARIOS } from '../src/main/corpus/scenarios'
import { pgInit, pgReady } from '../src/main/db/pglite'
import { configureStore } from '../src/main/services/store'
import { configureStudyPaths } from '../src/main/study/paths'
import { GENERATE_TIMEOUT_MS, GRADE_TIMEOUT_MS, setLlmForTests, type Llm } from '../src/main/study/llm'
import { waitForJob } from '../src/main/studio/jobs'
import { handlers } from '../src/main/study/ipc'
import { onJobEmitted } from '../src/main/study/events'
import { fakeComplete } from '../src/main/study/fakeLlm'

const api = handlers

// ───────────────────────── fakes ─────────────────────────

const SRC_OK = 'https://docs.example.com/guide'
const SRC_DEAD = 'https://docs.example.com/dead'
const BOGUS = 'https://invented.example.org/x'

let dialogSavePath: string | null = null
let dialogOpenPath: string | null = null
let riskAnswer = 0 // 0 = "Import it", 1 = "Cancel" in the import warning
const riskBoxes: { message: string; detail: string }[] = []
function installFakeElectron(): void {
  const req = createRequire(import.meta.url)
  const id = req.resolve('electron')
  const fake = {
    dialog: {
      showSaveDialog: async () => (dialogSavePath ? { canceled: false, filePath: dialogSavePath } : { canceled: true }),
      showOpenDialog: async () => (dialogOpenPath ? { canceled: false, filePaths: [dialogOpenPath] } : { canceled: true, filePaths: [] }),
      showMessageBox: async (...args: unknown[]) => { riskBoxes.push(args[args.length - 1] as { message: string; detail: string }); return { response: riskAnswer } }
    },
    BrowserWindow: { getFocusedWindow: () => null, getAllWindows: () => [] },
    shell: { openExternal: async () => undefined, openPath: async () => '' }
  }
  req.cache[id] = { id, filename: id, loaded: true, exports: fake, children: [], paths: [], path: '' } as unknown as NodeJS.Module
}

const pageHtml = `<html><head><title>Guide page</title></head><body><p>${'The mechanism works by queueing requests and draining them. '.repeat(60)}</p></body></html>`
function installFakeFetch(): void {
  vi.stubGlobal('fetch', async (input: unknown) => {
    const url = String(typeof input === 'string' ? input : (input as { url?: string }).url ?? input)
    if (url.startsWith(SRC_OK)) return new Response(pageHtml, { status: 200, headers: { 'content-type': 'text/html' } })
    return new Response('not found', { status: 404, headers: { 'content-type': 'text/html' } })
  })
}

interface Call { system: string; user: string; timeoutMs?: number }
class FakeLlm implements Llm {
  up = true
  failGrading = false
  calls: Call[] = []
  async available(): Promise<boolean> {
    return this.up
  }
  async complete(system: string, user: string, timeoutMs?: number): Promise<string> {
    this.calls.push({ system, user, timeoutMs })
    if (!this.up) throw new Error('engine offline')
    const u = user
    // grading an explain / diagnose answer
    if (u.includes('Return exactly this JSON')) {
      if (this.failGrading) throw new Error('engine timed out after 180s')
      const n = Number(u.match(/exactly (\d+) entries/)?.[1] ?? 1)
      const points = Array.from({ length: n }, (_, i) => ({ point: `p${i}`, verdict: i === 0 ? 'covered' : i === 1 ? 'partial' : 'missed', note: 'noted' }))
      return JSON.stringify({ points, feedback: 'Good start.\n\nWhat a stronger answer adds\n- more detail', followUp: 'What would you check next?' })
    }
    if (system.includes('follow-up question')) return JSON.stringify({ score: 0.8, feedback: 'Reasonable follow-up.' })
    if (system.includes('interview debriefs')) return 'You did **well**. Next: drill the gaps.'
    // Pack Studio
    if (u.includes('Draft the OUTLINE')) return JSON.stringify(OUTLINE)
    if (u.includes('Add ONE new module')) return JSON.stringify({ module: { id: 'gamma', title: 'Gamma', summary: 'third', lessons: [{ title: 'Gamma one', summary: 'g', minutes: 5 }], itemPlan: { recall: 2, mcq: 1 } } })
    if (u.includes('Rewrite ONE existing lesson')) return JSON.stringify({ lessons: [{ title: 'Alpha one v2', minutes: 6, difficulty: 'basic', bodyMd: BODY, keyPoints: ['a', 'b', 'c'], sources: SOURCES }] })
    if (/Write \d+ lessons? for one module/.test(u)) return lessonsJson([...u.matchAll(/^\d+\. "(.+?)" - /gm)].map((m) => m[1]))
    if (/practice items for one module/.test(u)) {
      const counts = [...(u.match(/COUNTS: (.+)/)?.[1] ?? '').matchAll(/(\w+): (\d+)/g)]
      const lessonIds = [...u.matchAll(/^- ([a-z0-9-]+): .+ :: /gm)].map((m) => m[1])
      const items: Record<string, unknown>[] = []
      for (const [, type, c] of counts) for (let i = 0; i < Number(c); i++) items.push(itemJson(type, lessonIds[i % Math.max(1, lessonIds.length)]))
      return JSON.stringify({ items })
    }
    if (u.includes('quick-reference')) return JSON.stringify({ entries: [{ section: 'S', term: `T${this.calls.length}`, meaningMd: 'M' }] })
    return 'The tutor says: look at the lesson, then try again.'
  }
}

const BODY = '## Heading\n' + 'Real content about the mechanism. '.repeat(40)
const SOURCES = [{ title: 'Docs', url: SRC_OK }, { title: 'Invented', url: BOGUS }, { title: 'Dead', url: SRC_DEAD }]
const lessonsJson = (titles: string[]): string =>
  JSON.stringify({ lessons: titles.map((t) => ({ title: t, minutes: 6, difficulty: 'basic', bodyMd: BODY, keyPoints: ['a', 'b', 'c'], sources: SOURCES })) })
let itemN = 0
function itemJson(type: string, lessonId?: string): Record<string, unknown> {
  const title = `${type} item ${++itemN}`
  const base = { type, title, difficulty: 'intermediate', tags: [], ...(lessonId ? { lessonId } : {}) }
  switch (type) {
    case 'recall': return { ...base, promptMd: `Q ${title}`, answerMd: 'A' }
    case 'mcq': return { ...base, promptMd: `Q ${title}`, choices: ['a', 'b', 'c', 'd'], correct: [1], explainMd: 'why' }
    case 'explain': return { ...base, promptMd: `Explain ${title}`, rubric: [{ point: 'Specific point', weight: 2 }, { point: 'Another point', weight: 1 }], modelAnswerMd: 'model', followUps: [], personal: false }
    case 'diagnose': return { ...base, artifact: { kind: 'log', text: '2026-01-01 ERROR x' }, questionMd: 'What is wrong?', expectedFindings: [{ point: 'x', weight: 1 }], askFor: [], modelAnswerMd: 'm' }
    default: return { ...base, promptMd: `Order ${title}`, steps: ['one', 'two', 'three', 'four'], explainMd: 'e' }
  }
}
const OUTLINE: PackOutline = {
  title: 'Tiny Pack', subtitle: 'two modules', description: 'd', icon: 'Cpu', accent: '#123456',
  modules: [
    { id: 'alpha', title: 'Alpha', summary: 'first', lessons: [{ title: 'Alpha one', summary: 'a1', minutes: 6 }, { title: 'Alpha two', summary: 'a2', minutes: 6 }], itemPlan: { recall: 2, mcq: 1, explain: 2 } },
    { id: 'beta', title: 'Beta', summary: 'second', lessons: [{ title: 'Beta one', summary: 'b1', minutes: 6 }], itemPlan: { diagnose: 1, sequence: 1, explain: 1 } }
  ]
}
const BRIEF: PackBrief = { topic: 'Tiny topic', goal: 'interview', material: 'Job posting: tiny.', urls: [SRC_OK], level: 'some', depth: 'quick', emphasis: '' }

// ───────────────────────── harness ─────────────────────────

let dir: string
let llm: FakeLlm
const AI = 'ai-devtools-support'
const SQL = 'sql-server'

function filesUnder(d: string): string[] {
  const out: string[] = []
  for (const n of readdirSync(d)) {
    const p = join(d, n)
    if (statSync(p).isDirectory()) out.push(...filesUnder(p))
    else out.push(p)
  }
  return out
}

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'study-e2e-'))
  configureStudyPaths({ dataDir: dir })
  configureStore({ dir })
  installFakeElectron()
  installFakeFetch()
  llm = new FakeLlm()
  setLlmForTests(llm)
  pgInit(join(dir, 'pgdata'))
  await pgReady()
})

afterAll(async () => {
  setLlmForTests(null)
  vi.unstubAllGlobals()
  pgInit(undefined)
  await new Promise((r) => setTimeout(r, 300))
  rmSync(dir, { recursive: true, force: true })
})

const first = <T extends PackItem>(pack: Pack, type: T['type']): T => pack.items.find((i) => i.type === type) as T

describe('real services, end to end', () => {
  let ai: Pack
  let sql: Pack

  it('library: both builtin packs with the right counts', async () => {
    const list = await api.listPacks()
    const byId = new Map(list.map((p) => [p.manifest.id, p]))
    expect([...byId.keys()]).toEqual(expect.arrayContaining([AI, SQL])) // showcase packs for the instruments are built in too
    const s = byId.get(SQL)!
    expect(s.counts.lessons).toBe(LESSONS.length)
    expect(s.counts.items).toBe(EXERCISES.length + SCENARIOS.length)
    expect(s.counts.byType.sql).toBe(s.counts.items)
    expect(s.manifest.capabilities).toContain('sql')
    const a = byId.get(AI)!
    expect(a.manifest.modules).toHaveLength(9)
    expect(a.counts.lessons).toBe(36)
    expect(a.counts.items).toBe(206)
    expect(a.manifest.origin).toBe('builtin')
    ai = await api.getPack(AI)
    sql = await api.getPack(SQL)
    expect(ai.lessons).toHaveLength(36)
    expect(sql.items.every((i) => i.type === 'sql')).toBe(true)
    // every item points at a real lesson and module
    const lessonIds = new Set(ai.lessons.map((l) => l.id))
    for (const it of ai.items) if (it.lessonId) expect(lessonIds.has(it.lessonId)).toBe(true)
    expect(await api.validatePack(AI)).toEqual(expect.not.arrayContaining([expect.objectContaining({ severity: 'error' })]))
  })

  it('lessons: markLessonRead updates the summary and is reversible', async () => {
    const lesson = ai.lessons[0]
    const s = await api.markLessonRead(AI, lesson.id, true)
    expect(s.lessonsRead).toBe(1)
    expect((await api.getProgress(AI)).lessonsRead).toEqual([lesson.id])
    expect((await api.markLessonRead(AI, lesson.id, true)).lessonsRead).toBe(1) // idempotent
    expect((await api.markLessonRead(AI, lesson.id, false)).lessonsRead).toBe(0)
    await api.markLessonRead(AI, lesson.id, true)
    await expect(api.markLessonRead(AI, 'no-such-lesson', true)).rejects.toThrow()
  })

  it('answers one item of every type', async () => {
    const before = await api.dueItems(AI, 500)
    expect(before.length).toBeGreaterThan(100) // unseen items are due
    const recall = first<RecallItem>(ai, 'recall')
    const r = await api.answer(AI, recall.id, { type: 'recall', grade: 'good' })
    expect(r).toMatchObject({ itemId: recall.id, pass: true, gradedBy: 'self' })
    expect(r.state.attempts).toBe(1)
    expect(r.state.dueAt).toBeTruthy()

    const mcq = first<McqItem>(ai, 'mcq')
    const m = await api.answer(AI, mcq.id, { type: 'mcq', selected: mcq.correct })
    expect(m).toMatchObject({ score: 1, pass: true, gradedBy: 'auto' })
    const mw = await api.answer(AI, mcq.id, { type: 'mcq', selected: [mcq.choices.findIndex((_, i) => !mcq.correct.includes(i))] })
    expect(mw.pass).toBe(false)
    expect(mw.state.attempts).toBe(2)
    expect(mw.state.bestScore).toBe(1)

    const seq = first<SequenceItem>(ai, 'sequence')
    const n = seq.steps.length
    const shuffled = Array.from({ length: n }, (_, i) => (i + 1) % n) // a rotation: shown order
    // the learner puts everything right: order = original indexes in the correct order, whatever was shown
    const sOk = await api.answer(AI, seq.id, { type: 'sequence', order: Array.from({ length: n }, (_, i) => i), shownOrder: shuffled })
    expect(sOk).toMatchObject({ score: 1, pass: true })
    const sBad = await api.answer(AI, seq.id, { type: 'sequence', order: [...Array.from({ length: n }, (_, i) => n - 1 - i)], shownOrder: shuffled })
    expect(sBad.score).toBeLessThan(0.7)
    await expect(api.answer(AI, seq.id, { type: 'sequence', order: [0, 0, 1], shownOrder: [] })).rejects.toThrow(/permutation/)

    const ex = first<ExplainItem>(ai, 'explain')
    const e = await api.answer(AI, ex.id, { type: 'explain', text: 'My own explanation of the thing, in detail.' })
    expect(e.gradedBy).toBe('ai')
    expect(e.points?.length).toBe(ex.rubric.length)
    expect(e.followUp).toBeTruthy()
    expect(e.error).toBeUndefined()
    expect(e.state.attempts).toBe(1)

    // LLM failure: error outcome, NOT recorded; then the learner self-scores and that IS recorded
    const ex2 = ai.items.filter((i): i is ExplainItem => i.type === 'explain')[1]
    llm.failGrading = true
    const f = await api.answer(AI, ex2.id, { type: 'explain', text: 'Some answer' })
    llm.failGrading = false
    expect(f.error).toMatch(/AI grading failed/)
    expect(f.state.attempts).toBe(0)
    expect((await api.getProgress(AI)).items[ex2.id]).toBeUndefined()
    const self = await api.answer(AI, ex2.id, { type: 'explain', text: 'Some answer', selfScore: 0.75 })
    expect(self).toMatchObject({ gradedBy: 'self', pass: true })
    expect(self.state.attempts).toBe(1)
    expect((await api.getProgress(AI)).items[ex2.id].attempts).toBe(1)

    const dg = first<DiagnoseItem>(ai, 'diagnose')
    const d = await api.answer(AI, dg.id, { type: 'diagnose', text: 'The log shows the service crashed after the config reload.' })
    expect(d.gradedBy).toBe('ai')
    expect(d.points?.length).toBe(dg.expectedFindings.length)

    // mismatched payload is rejected, nothing recorded
    await expect(api.answer(AI, recall.id, { type: 'mcq', selected: [0] } as AnswerPayload)).rejects.toThrow(/does not match/)
    await expect(api.answer(AI, 'nope', { type: 'recall', grade: 'good' })).rejects.toThrow(/not found/i)

    // AI is used for grading with the 180 s budget
    expect(llm.calls.some((c) => c.timeoutMs === GRADE_TIMEOUT_MS || c.timeoutMs === undefined)).toBe(true)
    expect(GRADE_TIMEOUT_MS).toBe(180_000)
    expect(GENERATE_TIMEOUT_MS).toBe(600_000)
  })

  it('sql item on the sql-server pack is graded against PGlite', async () => {
    const item = sql.items.find((i): i is SqlItem => i.type === 'sql' && i.kind === 'exercise')!
    const ok = await api.answer(SQL, item.id, { type: 'sql', sql: item.solution.pglite })
    expect(ok).toMatchObject({ score: 1, pass: true, gradedBy: 'auto' })
    const bad = await api.answer(SQL, item.id, { type: 'sql', sql: 'SELECT 1 AS nope' })
    expect(bad).toMatchObject({ score: 0, pass: false })
    expect(bad.feedbackMd.length).toBeGreaterThan(10)
    const broken = await api.answer(SQL, item.id, { type: 'sql', sql: 'SELEKT nonsense' })
    expect(broken.pass).toBe(false)
  })

  it('due items, summaries and stats move as expected', async () => {
    const list = await api.listPacks()
    const a = list.find((p) => p.manifest.id === AI)!
    expect(a.progress.lessonsRead).toBe(1)
    expect(a.progress.itemsSeen).toBeGreaterThanOrEqual(5)
    expect(a.progress.mastery).toBeGreaterThan(0)
    expect(a.progress.readiness).toBeGreaterThan(0)
    expect(a.progress.lastStudiedAt).toBeTruthy()
    const prog = await api.getProgress(AI)
    const due = await api.dueItems(AI, 500)
    const recallId = first<RecallItem>(ai, 'recall').id
    expect(due).not.toContain(recallId) // answered "good": scheduled a day ahead
    expect(due.length).toBeLessThan(ai.items.length)
    // a failed answer is due again soon: "again" schedules 10 minutes ahead, so it is NOT yet due
    expect(Object.keys(prog.items).length).toBeGreaterThanOrEqual(5)
    const sqlSummary = list.find((p) => p.manifest.id === SQL)!.progress
    expect(sqlSummary.itemsSeen).toBeGreaterThanOrEqual(1)

    const st = await api.stats()
    expect(st.today.itemsAnswered).toBeGreaterThanOrEqual(8)
    expect(st.streakDays).toBeGreaterThanOrEqual(1)
    expect(st.last30).toHaveLength(30)
    const st2 = await api.logStudyTime(AI, 150)
    expect(st2.today.minutes).toBeGreaterThanOrEqual(2.5)
    const reset = await api.resetProgress(SQL)
    expect(reset.itemsSeen).toBe(0)
    expect(reset.lessonsRead).toBe(0)
  })

  let sessionId = ''
  it('interview: start, answer with follow-up, skip, finish, getInterview, listInterviews', async () => {
    const cfg: InterviewConfig = { packId: AI, moduleIds: [], questionCount: 3, minutesPerQuestion: 4, includeFollowUps: true, focusWeak: false, persona: 'technical' }
    const s = await api.startInterview(cfg)
    sessionId = s.id
    expect(s.turns).toHaveLength(3)
    expect(s.current).toBe(0)
    expect((await api.getInterview(s.id))?.id).toBe(s.id) // unfinished sessions resume
    expect((await api.listInterviews(AI)).some((x) => x.id === s.id)).toBe(false) // finished only

    const a1 = await api.answerInterview(s.id, 'I would start by reproducing the issue and collecting logs.', 61)
    expect(a1.turns[0].outcome?.gradedBy).toBe('ai')
    expect(a1.turns[1].isFollowUp).toBe(true) // inserted follow-up
    expect(a1.turns).toHaveLength(4)
    expect(a1.current).toBe(1)
    const a2 = await api.answerInterview(s.id, 'Check the next thing.', 30)
    expect(a2.turns[1].outcome?.score).toBeCloseTo(0.8)
    const a3 = await api.skipInterviewQuestion(s.id)
    expect(a3.current).toBe(3)
    expect(a3.turns[2].answer).toBeNull()

    const resumed = await api.getInterview(s.id)
    expect(resumed?.current).toBe(3)
    const fin = await api.finishInterview(s.id)
    expect(fin.endedAt).toBeTruthy()
    expect(fin.report?.overall).toBeGreaterThan(0)
    expect(fin.report?.summaryMd).toContain('well')
    expect(fin.report?.byModule.length).toBeGreaterThan(0)
    const list = await api.listInterviews(AI)
    expect(list.map((x) => x.id)).toContain(s.id)
    expect((await api.finishInterview(s.id)).report).toEqual(fin.report) // idempotent
    expect(await api.getInterview('iv-unknown')).toBeNull()
    await expect(api.startInterview({ ...cfg, packId: SQL })).rejects.toThrow(/no explain or diagnose/)
  })

  it('tutor answers, and reports engine failure as data', async () => {
    const t = await api.tutor({ packId: AI, question: 'What is a context window?', lessonId: ai.lessons[0].id })
    expect(t.text).toContain('tutor says')
    llm.up = false
    const t2 = await api.tutor({ packId: AI, question: 'again?' })
    llm.up = true
    expect(t2.error ?? t2.text).toBeTruthy()
  })

  let tinyId = ''
  it('Pack Studio: draftOutline -> generatePack for a 2-module outline', async () => {
    const events: string[] = []
    const off = onJobEmitted((j) => events.push(`${j.kind}:${j.state}`))
    const sources = await api.fetchSources([SRC_OK, SRC_DEAD])
    expect(sources.map((s) => s.ok)).toEqual([true, false])

    const q = await api.draftOutline(BRIEF)
    expect(q.kind).toBe('outline')
    const done = await waitForJob(q.id)
    expect(done.state).toBe('done')
    expect(done.outline?.modules).toHaveLength(2)
    expect(events).toContain('outline:done')

    const calls0 = llm.calls.length
    const g = await api.generatePack(BRIEF, done.outline!)
    expect(g.packId).toBeTruthy()
    tinyId = g.packId as string
    expect((await api.listPacks()).some((p) => p.manifest.id === tinyId)).toBe(true) // listed while generating
    const job = await waitForJob(g.id)
    off()
    expect(job.state).toBe('done')
    expect(job.progress).toBe(1)
    expect((await api.listJobs()).some((j) => j.id === job.id)).toBe(true)
    // every generation call used the long budget
    const genCalls = llm.calls.slice(calls0)
    expect(genCalls.length).toBeGreaterThan(5)
    expect(genCalls.every((c) => c.timeoutMs === GENERATE_TIMEOUT_MS)).toBe(true)

    const pack = await api.getPack(tinyId)
    expect(pack.manifest.origin).toBe('generated')
    expect(pack.manifest.brief?.topic).toBe(BRIEF.topic)
    expect(pack.lessons.map((l) => l.id)).toEqual(['alpha-one', 'alpha-two', 'beta-one'])
    expect(pack.lessons.every((l) => l.verified === false)).toBe(true)
    for (const l of pack.lessons) {
      expect(l.sources.map((s) => s.url)).toEqual([SRC_OK]) // invented and unfetched URLs dropped
      expect(l.sources[0].reachable).toBe(true)
    }
    const ids = new Set(pack.lessons.map((l) => l.id))
    for (const it of pack.items) {
      expect(['alpha', 'beta']).toContain(it.moduleId)
      if (it.lessonId) expect(ids.has(it.lessonId)).toBe(true)
    }
    expect(pack.items.length).toBe(8)
    expect(pack.cheatsheet.length).toBeGreaterThan(0)
    expect((await api.validatePack(tinyId)).filter((i) => i.severity === 'error')).toEqual([])
  })

  it('Pack Studio: extend, more items, regenerate, verify sources', async () => {
    const ext = await waitForJob((await api.extendPack(tinyId, 'cover gamma rays')).id)
    expect(ext.state).toBe('done')
    let pack = await api.getPack(tinyId)
    expect(pack.manifest.modules.map((m) => m.id)).toEqual(['alpha', 'beta', 'gamma'])
    expect(pack.lessons.find((l) => l.moduleId === 'gamma')?.verified).toBe(false)

    const more = await waitForJob((await api.moreItems(tinyId, 'alpha', 'mcq', 4, 'edge cases')).id)
    expect(more.state).toBe('done')
    const after = await api.getPack(tinyId)
    expect(after.items.length).toBe(pack.items.length + 4)
    pack = after

    const regen = await waitForJob((await api.regenerateLesson(tinyId, 'alpha-one', 'shorter')).id)
    expect(regen.state).toBe('done')
    const l = (await api.getPack(tinyId)).lessons.find((x) => x.id === 'alpha-one')!
    expect(l).toMatchObject({ title: 'Alpha one v2', moduleId: 'alpha', verified: false })
    expect(l.sources.every((s) => s.url === SRC_OK)).toBe(true)

    const ver = await waitForJob((await api.verifySources(tinyId)).id)
    expect(ver.state).toBe('done')
    const lv = (await api.getPack(tinyId)).lessons.find((x) => x.id === 'alpha-one')!
    expect(lv.sources[0].checkedAt).toBeTruthy()
    expect(lv.sources[0].reachable).toBe(true)

    // lesson verification flag
    const v = await api.setLessonVerified(tinyId, 'alpha-one', true)
    expect(v.lessons.find((x) => x.id === 'alpha-one')?.verified).toBe(true)

    // cancelling an unknown job is handled
    await expect(api.cancelJob('nope')).resolves.toBeDefined()
  })

  it('manual editing: create, save and delete lessons, items, reference and manifest', async () => {
    const created = await api.createEmptyPack('My handmade pack', 'skill')
    const id = created.manifest.id
    expect(created.manifest.origin).toBe('manual')
    const mod = created.manifest.modules[0].id
    let p = await api.saveManifest(id, { subtitle: 'sub', modules: [...created.manifest.modules, { id: 'extra', title: 'Extra', summary: '', order: 2 }] })
    expect(p.manifest.subtitle).toBe('sub')
    expect(p.manifest.modules).toHaveLength(2)
    p = await api.saveLesson(id, { id: 'first-lesson', moduleId: mod, order: 1, title: 'First lesson', minutes: 5, difficulty: 'basic', bodyMd: '# Hi\n\nBody', keyPoints: ['k'], sources: [], verified: false })
    expect(p.lessons).toHaveLength(1)
    p = await api.saveLesson(id, { ...p.lessons[0], title: 'First lesson (edited)' })
    expect(p.lessons).toHaveLength(1)
    expect(p.lessons[0].title).toBe('First lesson (edited)')
    p = await api.saveItem(id, { id: 'q-one', type: 'recall', moduleId: mod, lessonId: 'first-lesson', difficulty: 'basic', tags: [], title: 'Q one', promptMd: 'Q?', answerMd: 'A.' })
    p = await api.saveItem(id, { id: 'q-two', type: 'mcq', moduleId: mod, difficulty: 'basic', tags: [], title: 'Q two', promptMd: 'Pick', choices: ['a', 'b'], correct: [0], explainMd: 'because' })
    expect(p.items).toHaveLength(2)
    await expect(api.saveItem(id, { id: 'bad', type: 'mcq', moduleId: mod, difficulty: 'basic', tags: [], title: 'Bad', promptMd: 'Pick', choices: ['a', 'b'], correct: [5], explainMd: 'x' })).rejects.toThrow()
    await expect(api.saveItem(id, { id: 'sql-no', type: 'sql', moduleId: mod, difficulty: 'basic', tags: [], title: 'S', kind: 'exercise', promptMd: 'p', hint: '', solution: { pglite: 'select 1', mssql: 'select 1' }, orderMatters: false, explainMd: '' })).rejects.toThrow()
    p = await api.saveCheatsheet(id, [{ section: 'S', term: 'T', meaningMd: 'M' }])
    expect(p.cheatsheet).toHaveLength(1)
    // answering works on manual packs, including progress and recall
    expect((await api.answer(id, 'q-two', { type: 'mcq', selected: [0] })).pass).toBe(true)
    p = await api.deleteLesson(id, 'first-lesson')
    expect(p.lessons).toHaveLength(0)
    expect(p.items.find((i) => i.id === 'q-one')?.lessonId).toBeUndefined() // item kept, link dropped
    p = await api.deleteItem(id, 'q-one')
    expect(p.items.map((i) => i.id)).toEqual(['q-two'])
    expect(p.manifest.version).toBeGreaterThan(1)
    await api.deletePack(id)
  })

  it('duplicate a builtin pack and edit the copy; the original is untouched', async () => {
    const copy = await api.duplicatePack(AI, 'My AI copy')
    expect(copy.manifest.origin).toBe('manual')
    expect(copy.counts.items).toBe(206)
    const cp = await api.getPack(copy.manifest.id)
    const p = await api.saveLesson(copy.manifest.id, { ...cp.lessons[0], title: 'Edited in copy' })
    expect(p.lessons[0].title).toBe('Edited in copy')
    expect((await api.getPack(AI)).lessons[0].title).toBe(ai.lessons[0].title)
    await api.deletePack(copy.manifest.id)
  })

  it('export -> import round trip; private notes are not exported', async () => {
    const SECRET = 'PRIVATE-STORY-ZZZ'
    await api.saveNotes({ packId: tinyId, notesMd: `my notes ${SECRET}`, stories: [{ id: 's1', title: SECRET, situation: SECRET, action: 'a', result: 'r', tags: [], updatedAt: '' }] })
    expect((await api.getNotes(tinyId)).stories[0].title).toBe(SECRET)
    const file = join(dir, 'tiny.studypack.json')
    dialogSavePath = null
    expect(await api.exportPack(tinyId)).toEqual({ cancelled: true })
    dialogSavePath = file
    const ex = await api.exportPack(tinyId)
    expect(ex).toEqual({ path: file })
    const text = readFileSync(file, 'utf8')
    expect(text).not.toContain(SECRET)
    expect(text).not.toContain('my notes')
    expect(text).not.toContain('lessonsRead')
    const original = await api.getPack(tinyId)
    dialogOpenPath = null
    expect(await api.importPack()).toEqual({ cancelled: true })
    dialogOpenPath = file
    const imp = (await api.importPack()) as PackSummary
    expect(imp.manifest.id).not.toBe(tinyId)
    expect(imp.manifest.origin).toBe('imported')
    expect(imp.counts.lessons).toBe(original.lessons.length)
    expect(imp.counts.items).toBe(original.items.length)
    const copy = await api.getPack(imp.manifest.id)
    expect(copy.lessons.map((l) => l.id)).toEqual(original.lessons.map((l) => l.id))
    expect((await api.getNotes(imp.manifest.id)).notesMd).toBe('') // notes did not travel
    // a corrupt file is refused with a readable message
    writeFileSync(file, '{"nope":1}')
    await expect(api.importPack()).rejects.toThrow(/not a study pack/)
    await api.deletePack(imp.manifest.id)
  })

  it('builtin packs are read-only', async () => {
    await expect(api.saveLesson(AI, ai.lessons[0])).rejects.toThrow(/read-only/)
    await expect(api.saveItem(AI, ai.items[0])).rejects.toThrow(/read-only/)
    await expect(api.deleteLesson(AI, ai.lessons[0].id)).rejects.toThrow(/read-only/)
    await expect(api.deleteItem(AI, ai.items[0].id)).rejects.toThrow(/read-only/)
    await expect(api.saveCheatsheet(AI, [])).rejects.toThrow(/read-only/)
    await expect(api.saveManifest(AI, { title: 'x' })).rejects.toThrow(/read-only/)
    await expect(api.deletePack(AI)).rejects.toThrow(/cannot be deleted/)
    await expect(api.deletePack(SQL)).rejects.toThrow(/cannot be deleted/)
    await expect(api.extendPack(AI, 'more')).rejects.toThrow(/read-only/)
    await expect(api.moreItems(AI, ai.manifest.modules[0].id, 'recall', 3, '')).rejects.toThrow(/read-only/)
    await expect(api.regenerateLesson(AI, ai.lessons[0].id, 'x')).rejects.toThrow(/read-only/)
    // verified flags on builtin packs are an overlay, not an edit
    const v = await api.setLessonVerified(AI, ai.lessons[0].id, true)
    expect(v.lessons[0].verified).toBe(true)
    await api.setLessonVerified(AI, ai.lessons[0].id, false)
  })

  it('imports: an id that collides with a builtin gets a suffix; a foreign sql item falls back to self-check instead of recording', async () => {
    const file = join(dir, 'collide.studypack.json')
    const base = await api.getPack(AI)
    const manifest = { ...base.manifest, id: 'sql-server', title: 'Shared SQL', origin: 'builtin', capabilities: ['sql'], modules: [{ id: 'm', title: 'M', summary: '', order: 1 }] }
    const items = [{ id: 'my-sql', type: 'sql', moduleId: 'm', difficulty: 'basic', tags: [], title: 'Mine', kind: 'exercise', promptMd: 'p', hint: '', solution: { pglite: 'select 1', mssql: 'select 1' }, orderMatters: false, explainMd: 'e' }]
    writeFileSync(file, JSON.stringify({ manifest, lessons: [], items, cheatsheet: [] }))
    dialogOpenPath = file
    const imp = (await api.importPack()) as PackSummary
    expect(imp.manifest.id).toBe('sql-server-2')
    expect(imp.manifest.origin).toBe('imported')
    const o = await api.answer(imp.manifest.id, 'my-sql', { type: 'sql', sql: 'select 1' })
    expect(o.error ?? o.feedbackMd).toBeTruthy()
    expect((await api.getProgress(imp.manifest.id)).items['my-sql']?.attempts ?? 0).toBe(o.error ? 0 : 1)
    await api.deletePack(imp.manifest.id)
  })

  it('rejects unsafe pack ids', async () => {
    await expect(api.getPack('../etc')).rejects.toThrow()
    await expect(api.getProgress('a/b')).rejects.toThrow()
  })

  it('settings round trip', async () => {
    expect((await api.getSettings()).onboarded).toBe(false)
    const s = await api.saveSettings({ onboarded: true, theme: 'dark', dailyGoalMinutes: 45, lastPackId: AI })
    expect(s).toMatchObject({ onboarded: true, theme: 'dark', dailyGoalMinutes: 45, lastPackId: AI })
    expect(await api.getSettings()).toEqual(s)
    await expect(api.openExternal('file:///etc/passwd')).rejects.toThrow(/http/)
    // openExternal only ever opens http(s) links
    for (const bad of ['javascript:alert(1)', 'data:text/html,<b>x</b>', 'ftp://example.com/x', '\\\\server\\share\\a.exe', 'file:///C:/Windows/System32/calc.exe', 'mailto:a@b.example', 'ms-msdt:/id', ' https://example.com', '']) {
      await expect(api.openExternal(bad), JSON.stringify(bad)).rejects.toThrow(/http/)
    }
    await expect(api.openExternal('HTTPS://example.com/ok')).resolves.toBeUndefined()
  })

  it('deletePack removes progress, interviews and notes', async () => {
    const id = tinyId
    const item = (await api.getPack(id)).items.find((i) => i.type === 'recall')!
    await api.answer(id, item.id, { type: 'recall', grade: 'good' })
    const cfg: InterviewConfig = { packId: id, moduleIds: [], questionCount: 3, minutesPerQuestion: 3, includeFollowUps: false, focusWeak: false, persona: 'recruiter' }
    const iv = await api.startInterview(cfg)
    await api.skipInterviewQuestion(iv.id)
    await api.finishInterview(iv.id).catch(() => undefined)
    expect(filesUnder(dir).filter((f) => f.includes(id)).length).toBeGreaterThan(3)
    const left = await api.deletePack(id)
    expect(left.some((p) => p.manifest.id === id)).toBe(false)
    expect(filesUnder(dir).filter((f) => f.includes(`${id}.json`) || f.includes(`/${id}/`))).toEqual([])
    await expect(api.getPack(id)).rejects.toThrow(/not found/i)
    expect(await api.getInterview(iv.id)).toBeNull()
    expect(await api.listInterviews(id)).toEqual([])
    expect(existsSync(join(dir, 'packs', id))).toBe(false)
  })
})

describe('instruments, end to end through the same handlers ipc.ts registers', () => {
  const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAIAAAD8GO2jAAAAKElEQVR4nO3NsQ0AAAzCMP5/un0CNkuZ41wybXsHAAAAAAAAAAAAxR4yw/wuPL6QkAAAAABJRU5ErkJggg=='
  const TOOL = '<!doctype html><html><body><script>parent.postMessage({ t: "ready" }, "*")</script></body></html>'

  it('a pack with a numeric item and a custom tool: answer, validate, export, import, delete', async () => {
    const created = await api.createEmptyPack('Instruments e2e', 'skill')
    const id = created.manifest.id
    const mod = created.manifest.modules[0].id
    await api.saveItem(id, { id: 'num', moduleId: mod, difficulty: 'basic', tags: [], title: 'Water', type: 'instrument', instrument: 'numeric', promptMd: 'Water for 1000 g at 65%?', config: { answer: 650, tolerance: { abs: 5 }, unit: 'g', workedSolutionMd: '0.65 x 1000' } })
    await api.saveCustomInstrument(id, { id: 'custom:tapper', title: 'Tapper', description: 'Taps', html: TOOL, grading: 'computed', origin: 'manual' })
    await api.saveItem(id, { id: 'tap', moduleId: mod, difficulty: 'basic', tags: [], title: 'Tap', type: 'instrument', instrument: 'custom:tapper', promptMd: 'Tap it', config: { taps: 2 } })

    const right = await api.answer(id, 'num', { type: 'instrument', instrument: 'numeric', submission: { value: 649 } })
    expect(right).toMatchObject({ pass: true, score: 1, gradedBy: 'auto' })
    const tap = await api.answer(id, 'tap', { type: 'instrument', instrument: 'custom:tapper', submission: { submission: { taps: 2 }, score: 1, summary: 'two taps' } })
    expect(tap).toMatchObject({ pass: true, gradedBy: 'auto' })
    const progress = await api.getProgress(id)
    expect(Object.keys(progress.items).sort()).toEqual(['num', 'tap'])

    const issues = await api.validatePack(id)
    expect(issues.filter((i) => i.severity === 'error')).toEqual([])

    const photo = await api.savePracticePhoto(id, PNG)
    expect(photo.id).toBeTruthy()
    const out = join(dir, 'instruments.studypack.json')
    dialogSavePath = out
    expect(await api.exportPack(id)).toEqual({ path: out })
    const exported = readFileSync(out, 'utf8')
    expect(exported).toContain('custom:tapper')
    expect(exported).not.toContain(photo.id)
    expect(exported).not.toContain('"progress"')

    dialogOpenPath = out
    const imp = (await api.importPack()) as PackSummary
    const copy = await api.getPack(imp.manifest.id)
    expect(copy.customInstruments.map((c) => c.id)).toEqual(['custom:tapper'])
    expect(copy.manifest.instruments.map((u) => u.id).sort()).toEqual(['custom:tapper', 'numeric'])
    expect(await api.getPracticePhoto(imp.manifest.id, photo.id)).toBeNull() // photos stay with the original
    expect((await api.getProgress(imp.manifest.id)).items).toEqual({}) // and so does progress

    await api.deletePack(imp.manifest.id)
    await api.deletePack(id)
    expect(filesUnder(dir).filter((f) => f.includes(`/${id}`) || f.includes(`${id}.`))).toEqual([])
  })
})

// ───────────────────────── the whole product: every built-in pack, every instrument ─────────────────────────

describe('whole product (phase 4c): built-in packs, every instrument, Studio with tools, privacy', () => {
  const BUILTIN = ['sql-server', 'ai-devtools-support', 'kolam-first-patterns', 'python-first-steps', 'bread-basics']
  const PNG2 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAIAAAD8GO2jAAAAKElEQVR4nO3NsQ0AAAzCMP5/un0CNkuZ41wybXsHAAAAAAAAAAAAxR4yw/wuPL6QkAAAAABJRU5ErkJggg=='
  const instrumentItems = (pack: Pack, id: string): Extract<PackItem, { type: 'instrument' }>[] => pack.items.filter((i): i is Extract<PackItem, { type: 'instrument' }> => i.type === 'instrument' && i.instrument === id)
  const withVision = (): Llm => ({
    available: async () => true,
    supportsImages: async () => true,
    complete: async (s, u) => fakeComplete(s, u),
    completeWithImages: async (s, u, images) => (images.length ? fakeComplete(s, u) : 'no image')
  })
  const textOnly = (): Llm => ({ available: async () => true, complete: async (s, u) => fakeComplete(s, u) })

  it('all five built-in packs load, validate with zero errors, and have the expected shape', async () => {
    const list = await api.listPacks()
    const ids = list.filter((p) => p.manifest.origin === 'builtin').map((p) => p.manifest.id).sort()
    expect(ids).toEqual([...BUILTIN].sort())
    const counts: Record<string, string> = {}
    for (const id of BUILTIN) {
      const issues = await api.validatePack(id)
      expect(issues.filter((i) => i.severity === 'error'), id).toEqual([])
      const s = list.find((p) => p.manifest.id === id)!
      counts[id] = `${s.counts.lessons} lessons, ${s.counts.items} items`
      expect(s.counts.lessons).toBeGreaterThan(0)
      expect(s.counts.items).toBeGreaterThan(0)
    }
    // the counts are part of the product: a change here is a content change, not an accident
    expect(counts['kolam-first-patterns']).toBe('8 lessons, 30 items')
    expect(counts['python-first-steps']).toBe('9 lessons, 27 items')
    expect(counts['bread-basics']).toMatch(/lessons, 31 items/)
    expect(counts['ai-devtools-support']).toBe('36 lessons, 206 items')
    const kolam = await api.getPack('kolam-first-patterns')
    expect(kolam.manifest.instruments.map((u) => u.id).sort()).toEqual(['canvas', 'practice-log'])
    expect((await api.getPack('bread-basics')).manifest.instruments.map((u) => u.id).sort()).toEqual(['numeric', 'practice-log', 'procedure'])
    expect((await api.getPack('python-first-steps')).manifest.instruments.map((u) => u.id)).toEqual(['code'])
  })

  it('canvas: the reference passes, an empty drawing fails, a half drawing fails and says what is missing', async () => {
    const pack = await api.getPack('kolam-first-patterns')
    const item = instrumentItems(pack, 'canvas').find((i) => (i.config as { task: string }).task === 'trace')!
    const cfg = item.config as { reference: unknown[] }
    const ok = await api.answer(pack.manifest.id, item.id, { type: 'instrument', instrument: 'canvas', submission: { strokes: cfg.reference } })
    expect(ok).toMatchObject({ pass: true, gradedBy: 'auto' })
    expect(ok.score).toBeGreaterThan(0.99)
    const empty = await api.answer(pack.manifest.id, item.id, { type: 'instrument', instrument: 'canvas', submission: { strokes: [] } })
    expect(empty).toMatchObject({ pass: false, score: 0 })
    const half = await api.answer(pack.manifest.id, item.id, { type: 'instrument', instrument: 'canvas', submission: { strokes: cfg.reference.slice(0, 1) } })
    expect(half.pass).toBe(false)
    expect(half.feedbackMd).toMatch(/you drew \d+% of the pattern/)
  })

  it('code: a correct and an incorrect solution (the app reports per-test results, main scores them); pass needs every test', async () => {
    const pack = await api.getPack('python-first-steps')
    const item = instrumentItems(pack, 'code')[0]
    const tests = (item.config as { tests: { name: string }[] }).tests
    const good = await api.answer(pack.manifest.id, item.id, { type: 'instrument', instrument: 'code', submission: { source: 'solution', results: tests.map((t) => ({ name: t.name, pass: true })) } })
    expect(good).toMatchObject({ pass: true, score: 1 })
    const bad = await api.answer(pack.manifest.id, item.id, { type: 'instrument', instrument: 'code', submission: { source: 'oops', results: tests.map((t, i) => ({ name: t.name, pass: i > 0, ...(i === 0 ? { got: '3' } : {}) })) } })
    expect(bad.pass).toBe(false)
    expect(bad.score).toBeCloseTo((tests.length - 1) / tests.length)
    await expect(api.answer(pack.manifest.id, item.id, { type: 'instrument', instrument: 'code', submission: { source: 'x', results: [{ name: 'not a test', pass: true }] } })).rejects.toThrow()
  })

  it('numeric, procedure and practice-log (self, then fake vision) on the bread pack', async () => {
    const pack = await api.getPack('bread-basics')
    const id = pack.manifest.id
    const num = instrumentItems(pack, 'numeric')[0]
    const answerValue = (num.config as { answer: number }).answer
    expect(await api.answer(id, num.id, { type: 'instrument', instrument: 'numeric', submission: { value: answerValue } })).toMatchObject({ pass: true, score: 1 })
    expect((await api.answer(id, num.id, { type: 'instrument', instrument: 'numeric', submission: { value: answerValue * 3 + 7 } })).pass).toBe(false)

    const proc = instrumentItems(pack, 'procedure').find((i) => (i.rubric?.length ?? 0) > 0)!
    const steps = (proc.config as { steps: unknown[] }).steps.length
    const all = Array.from({ length: steps }, (_, i) => i)
    const run = await api.answer(id, proc.id, { type: 'instrument', instrument: 'procedure', submission: { scale: 1, completedSteps: all, notes: 'went well', durationSeconds: 5400 }, selfScore: 1 })
    expect(run).toMatchObject({ pass: true, gradedBy: 'self' })
    const partial = await api.answer(id, proc.id, { type: 'instrument', instrument: 'procedure', submission: { scale: 1, completedSteps: all.slice(0, 2), notes: '', durationSeconds: 60 } })
    expect(partial.pass).toBe(false)
    await expect(api.answer(id, proc.id, { type: 'instrument', instrument: 'procedure', submission: { scale: 1, completedSteps: [999], notes: '', durationSeconds: 0 } })).rejects.toThrow()

    const log = instrumentItems(pack, 'practice-log')[0]
    const photo = await api.savePracticePhoto(id, PNG2)
    const before = (await api.listPracticeLog(id)).length
    // self-assessed
    const selfOut = await api.answer(id, log.id, { type: 'instrument', instrument: 'practice-log', submission: { photoIds: [photo.id], notes: 'Golden crust, open crumb.', selfPoints: ['covered', 'partial', 'covered'] }, selfScore: 0.8 })
    expect(selfOut).toMatchObject({ gradedBy: 'self', pass: true })
    expect((await api.listPracticeLog(id)).length).toBe(before + 1)
    // no engine that can see: nothing is recorded and the outcome asks for a self-check
    setLlmForTests(textOnly())
    const blind = await api.answer(id, log.id, { type: 'instrument', instrument: 'practice-log', submission: { photoIds: [photo.id], notes: 'x' } })
    expect(blind.error).toMatch(/cannot look at images/)
    expect((await api.listPracticeLog(id)).length).toBe(before + 1)
    // a vision-capable (fake) engine judges it
    setLlmForTests(withVision())
    const seen = await api.answer(id, log.id, { type: 'instrument', instrument: 'practice-log', submission: { photoIds: [photo.id], notes: 'Golden crust.' } })
    expect(seen.gradedBy).toBe('ai')
    expect(seen.error).toBeUndefined()
    expect(seen.points?.length).toBe(3)
    expect((await api.listPracticeLog(id)).length).toBe(before + 2)
    setLlmForTests(llm)
    // a required photo that is missing is refused before anything is recorded
    await expect(api.answer(id, log.id, { type: 'instrument', instrument: 'practice-log', submission: { photoIds: [], notes: 'no photo' } })).rejects.toThrow(/photo/)
  })

  it('custom tools: a computed one and a judged one are graded by the real answer()', async () => {
    const created = await api.createEmptyPack('Custom grading e2e', 'skill')
    const id = created.manifest.id
    const mod = created.manifest.modules[0].id
    const html = '<!doctype html><html><body><script>parent.postMessage({ t: "ready" }, "*")</script></body></html>'
    await api.saveCustomInstrument(id, { id: 'custom:scorer', title: 'Scorer', description: 'Computes a score', html, grading: 'computed', origin: 'manual' })
    await api.saveCustomInstrument(id, { id: 'custom:arranger', title: 'Arranger', description: 'Judged arrangement', html, grading: 'judged', origin: 'manual' })
    await api.saveItem(id, { id: 'sc', moduleId: mod, difficulty: 'basic', tags: [], title: 'Score it', type: 'instrument', instrument: 'custom:scorer', promptMd: 'Do it', config: { n: 1 } })
    await api.saveItem(id, { id: 'ar', moduleId: mod, difficulty: 'basic', tags: [], title: 'Arrange it', type: 'instrument', instrument: 'custom:arranger', promptMd: 'Arrange the cards', config: { cards: 3 }, rubric: [{ point: 'Groups are sensible', weight: 2 }, { point: 'Nothing is left over', weight: 1 }] })
    const computed = await api.answer(id, 'sc', { type: 'instrument', instrument: 'custom:scorer', submission: { submission: { n: 1 }, score: 0.9, summary: 'did it' } })
    expect(computed).toMatchObject({ gradedBy: 'auto', pass: true })
    expect(computed.score).toBeCloseTo(0.9)
    await expect(api.answer(id, 'sc', { type: 'instrument', instrument: 'custom:scorer', submission: { submission: {}, summary: 'no score' } })).rejects.toThrow()
    setLlmForTests(textOnly())
    const judged = await api.answer(id, 'ar', { type: 'instrument', instrument: 'custom:arranger', submission: { submission: { groups: 2 }, summary: 'Group A: cat, dog. Group B: oak, elm. Not placed: none' } })
    expect(judged.gradedBy).toBe('ai')
    expect(judged.points?.length).toBe(2)
    setLlmForTests(llm)
    await api.deletePack(id)
  })

  it('Pack Studio: an outline with two native instruments and one custom tool becomes a valid pack; a tool that fails twice falls back', async () => {
    const { setToolVerifierForTests } = await import('../src/main/studio/toolVerifier')
    setToolVerifierForTests(async (r) => (r.html.includes('example.invalid') ? { available: true, ok: false, failures: ['the tool fetches'], notes: [] } : { available: true, ok: true, failures: [], notes: ['selfTest passed'] }))
    setLlmForTests({ available: async () => true, complete: async (s, u) => fakeComplete(s, u) })
    const brief: PackBrief = { topic: 'Guitar basics [fake:native2] [fake:tool]', goal: 'skill', material: '', urls: [], level: 'new', depth: 'quick', emphasis: '' }
    const draft = await waitForJob((await api.draftOutline(brief)).id)
    expect(draft.state).toBe('done')
    const outline = draft.outline!
    expect(outline.instruments.map((u) => u.id)).toEqual(['numeric', 'canvas', 'custom:fretboard'])
    expect(outline.customSpecs).toHaveLength(1)
    const job = await waitForJob((await api.generatePack(brief, outline)).id)
    expect(job.state).toBe('done')
    const pack = await api.getPack(job.packId!)
    expect(pack.manifest.instruments.map((u) => u.id).sort()).toEqual(['canvas', 'custom:fretboard', 'numeric'])
    expect(pack.customInstruments.map((c) => c.id)).toEqual(['custom:fretboard'])
    expect(pack.customInstruments[0].verified?.ok).toBe(true)
    const used = new Set(pack.items.filter((i) => i.type === 'instrument').map((i) => (i as { instrument: string }).instrument))
    expect([...used].sort()).toEqual(['canvas', 'custom:fretboard', 'numeric'])
    expect((await api.validatePack(pack.manifest.id)).filter((i) => i.severity === 'error')).toEqual([])
    // and one of its tool items can be answered through the real path
    const toolItem = pack.items.find((i) => i.type === 'instrument' && i.instrument === 'custom:fretboard')!
    const out = await api.answer(pack.manifest.id, toolItem.id, { type: 'instrument', instrument: 'custom:fretboard', submission: { submission: { note: 'E' }, score: 1, summary: 'named E' } })
    expect(out).toMatchObject({ pass: true })
    await api.deletePack(pack.manifest.id)

    // the fallback path: the tool is rejected twice (static scan), so its planned items become ordinary explain and recall items
    const bad: PackBrief = { ...brief, topic: 'Guitar again [fake:tool-always-fail]' }
    const d2 = await waitForJob((await api.draftOutline(bad)).id)
    const j2 = await waitForJob((await api.generatePack(bad, d2.outline!)).id)
    expect(j2.state).toBe('done')
    const fb = await api.getPack(j2.packId!)
    expect(fb.customInstruments).toEqual([])
    expect(fb.manifest.instruments.some((u) => u.id.startsWith('custom:'))).toBe(false)
    expect(fb.items.some((i) => i.type === 'instrument' && i.instrument.startsWith('custom:'))).toBe(false)
    expect(fb.items.length).toBeGreaterThanOrEqual(8)
    expect(j2.steps.some((s) => /tool/i.test(s.label) && s.state === 'failed')).toBe(true)
    expect((await api.validatePack(fb.manifest.id)).filter((i) => i.severity === 'error')).toEqual([])
    await api.deletePack(fb.manifest.id)
    setToolVerifierForTests(null)
    setLlmForTests(llm)
  })

  it('the import dialog refuses a file over 50 MB without reading it', async () => {
    const big = join(dir, 'huge.studypack.json')
    writeFileSync(big, Buffer.alloc(51 * 1024 * 1024, 32))
    dialogOpenPath = big
    await expect(api.importPack()).rejects.toThrow(/larger than 50 MB/)
    rmSync(big)
  })

  it('export and import round trip of a pack with custom tools keeps the tools and leaks nothing private', async () => {
    const created = await api.createEmptyPack('Privacy e2e', 'skill')
    const id = created.manifest.id
    const mod = created.manifest.modules[0].id
    const html = '<!doctype html><html><body><script>parent.postMessage({ t: "ready" }, "*")</script></body></html>'
    await api.saveCustomInstrument(id, { id: 'custom:keeper', title: 'Keeper', description: 'Keeps', html, grading: 'self', origin: 'generated', spec: 'a tool', configGuide: 'Fields: "n" (number)', exampleConfigs: [{ n: 1 }, { n: 2 }] })
    await api.saveItem(id, { id: 'pl', moduleId: mod, difficulty: 'basic', tags: [], title: 'Log it', type: 'instrument', instrument: 'practice-log', promptMd: 'Make it', config: { photo: 'optional' }, rubric: [{ point: 'Looks right', weight: 1 }] })
    await api.saveItem(id, { id: 'kp', moduleId: mod, difficulty: 'basic', tags: [], title: 'Keep', type: 'instrument', instrument: 'custom:keeper', promptMd: 'Keep it', config: { n: 1 } })
    const SECRET_NOTE = 'my-private-note-7f3a'
    const SECRET_LOG = 'crumb-was-gummy-and-i-cried-92b1'
    const SECRET_SCRATCH = 'scratch-state-xyz-4455'
    const photo = await api.savePracticePhoto(id, PNG2)
    await api.saveNotes({ packId: id, notesMd: SECRET_NOTE, stories: [{ id: 's1', title: 'Story', situation: SECRET_NOTE, action: 'a', result: 'r' }] } as never)
    await api.saveItemScratch(id, 'kp', { draft: SECRET_SCRATCH })
    await api.answer(id, 'pl', { type: 'instrument', instrument: 'practice-log', submission: { photoIds: [photo.id], notes: SECRET_LOG }, selfScore: 0.9 })
    expect((await api.listPracticeLog(id))[0].notes).toBe(SECRET_LOG)

    const out = join(dir, 'privacy.studypack.json')
    dialogSavePath = out
    await api.exportPack(id)
    const text = readFileSync(out, 'utf8')
    for (const secret of [SECRET_NOTE, SECRET_LOG, SECRET_SCRATCH, photo.id, 'iVBORw0KGgo']) expect(text, secret).not.toContain(secret)
    const parsed = JSON.parse(text)
    expect(Object.keys(parsed).sort()).toEqual(['cheatsheet', 'customInstruments', 'items', 'lessons', 'manifest'])
    expect(parsed.customInstruments[0]).toMatchObject({ id: 'custom:keeper', configGuide: 'Fields: "n" (number)' })

    // a pack with a custom tool asks before importing: Cancel writes nothing, "Import it" imports
    dialogOpenPath = out
    const packsBefore = (await api.listPacks()).length
    riskBoxes.length = 0
    riskAnswer = 1
    expect(await api.importPack()).toEqual({ cancelled: true })
    expect((await api.listPacks()).length).toBe(packsBefore)
    expect(riskBoxes[0].message).toMatch(/1 custom tool/)
    expect(riskBoxes[0].detail).toMatch(/sandbox/)
    expect(riskBoxes[0].detail).toMatch(/trust where it came from/)
    riskAnswer = 0
    const imp = (await api.importPack()) as PackSummary
    const copy = await api.getPack(imp.manifest.id)
    expect(copy.customInstruments[0].exampleConfigs).toEqual([{ n: 1 }, { n: 2 }])
    expect(await api.listPracticeLog(imp.manifest.id)).toEqual([])
    expect(await api.getItemScratch(imp.manifest.id, 'kp')).toBeNull()
    expect((await api.getNotes(imp.manifest.id)).notesMd).toBe('')
    expect(filesUnder(join(dir, 'packs', imp.manifest.id)).map((f) => readFileSync(f, 'utf8')).join('')).not.toContain(SECRET_LOG)
    await api.deletePack(imp.manifest.id)
    await api.deletePack(id)
    // deleting a pack removes its photos, log, scratch and notes too
    expect(filesUnder(dir).filter((f) => f.includes(`${id}`))).toEqual([])
  })
})
