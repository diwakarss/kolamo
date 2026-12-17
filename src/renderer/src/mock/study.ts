// In-memory implementation of the FULL StudyApi, faithful to src/shared/pack.ts. Used by `npm run dev:web`
// and by UI builders. Not shipped in the Electron build. Flags: ?empty (no packs) ?onboard (first run) ?noai (see ssg.ts).
import type {
  AnswerPayload, AppSettings, CheatEntry, DailyStats, GradeOutcome, InstrumentInfo, InstrumentUse, InterviewConfig, InterviewReport, InterviewSession, InterviewTurn,
  CustomInstrument, ItemState, ItemType, Pack, PackBrief, PackItem, PackOutline, PackProgress, PackProgressSummary, PackSummary, PointVerdict, PracticeEntry, PrivateNotes,
  RubricPoint, StudioJob, StudioStep, StudyApi, StudyStats, ValidationIssue, OutlineTab, PackPage, PackTabDef
} from '../../../shared/pack'
import { INSTRUMENT_INFO, SCRATCH_MAX_BYTES, isCustomInstrumentId, isInstrumentId, jsonSize, packInstruments, validateCustomInstrumentHtml } from '../../../shared/instruments'
import { getInstrument, listInstruments } from '../instruments'
import { isPermutation, sequenceScore } from '../../../shared/sequence'
import { MAX_TAB_LABEL, cleanTabs, isPageTab, tabsFromOutline } from '../../../shared/tabs'
import { AI_CHEATSHEET, AI_ITEMS, AI_LESSONS, AI_MANIFEST } from './aiPack'
import { GEN_MANIFEST } from './genPack'
import { INSTRUMENT_MOCK_PACKS } from './instrumentPacks'
import { PRACTICE_LOG_MOCK_SEED } from './instruments/practiceLog'
import { amendMockTool, deleteCustomFrom, liveCheck, markerOf, revertCustomIn, saveCustomInto, verifiedNow, writeMockTool } from './customTools'
import { SQL_CHEATSHEET, SQL_ITEMS, SQL_LESSONS, SQL_MANIFEST } from './sqlPack'

const params = new URLSearchParams(typeof location !== 'undefined' ? location.search : '')
const wait = <T,>(v: T, ms = 90): Promise<T> => new Promise((r) => setTimeout(() => r(structuredClone(v)), ms))
const clone = <T,>(v: T): T => structuredClone(v)
const DAY = 86_400_000
const now = (): number => Date.now()
const iso = (t: number): string => new Date(t).toISOString()
const dayKey = (t: number): string => {
  const d = new Date(t)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const slug = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'pack'

// ───────── state ─────────
const packs = new Map<string, Pack>()
const progress = new Map<string, PackProgress>()
const notes = new Map<string, PrivateNotes>()
const interviews = new Map<string, InterviewSession[]>()
let jobs: StudioJob[] = []
const timers = new Map<string, number>()
const listeners = new Set<(j: StudioJob) => void>()
let settings: AppSettings = { theme: 'system', dailyGoalMinutes: 30, onboarded: !params.has('onboard'), lastPackId: null, generationModel: null }
let dailyMinutes: Record<string, { minutes: number; itemsAnswered: number; lessonsRead: number }> = {}

function itemState(itemId: string, best: number, last: number, attempts: number, dueInDays: number, interval: number, lapses = 0): ItemState {
  return { itemId, attempts, lastScore: last, bestScore: best, lastAttemptAt: iso(now() - DAY), ease: 2.5, intervalDays: interval, dueAt: iso(now() + dueInDays * DAY), lapses }
}

function seed(): void {
  if (params.has('empty')) return
  const ai: Pack = { manifest: AI_MANIFEST, lessons: AI_LESSONS, items: AI_ITEMS, cheatsheet: AI_CHEATSHEET, customInstruments: [] }
  const sql: Pack = { manifest: SQL_MANIFEST, lessons: SQL_LESSONS, items: SQL_ITEMS, cheatsheet: SQL_CHEATSHEET, customInstruments: [] }
  const gen: Pack = {
    manifest: GEN_MANIFEST,
    lessons: [{ id: 'three-signals', moduleId: 'signals', order: 1, title: 'Logs, metrics and traces', minutes: 6, difficulty: 'basic', bodyMd: 'Logs are events, metrics are numbers over time, traces follow one request across services.', keyPoints: ['Pick the signal that answers the question'], sources: [{ title: 'Observability primer', url: 'https://opentelemetry.io/docs/concepts/observability-primer/', reachable: true, checkedAt: iso(now()) }], verified: false }],
    items: [], cheatsheet: [], customInstruments: []
  }
  for (const p of [sql, ai, gen, ...INSTRUMENT_MOCK_PACKS]) packs.set(p.manifest.id, clone(p))
  for (const p of INSTRUMENT_MOCK_PACKS) progress.set(p.manifest.id, { packId: p.manifest.id, lessonsRead: [], items: {}, lastStudiedAt: null })
  { const seed = PRACTICE_LOG_MOCK_SEED; practiceLog.set(seed.packId, clone(seed.entries)); photos.set(seed.packId, new Map(Object.entries(seed.photos))) }

  // AI pack progress: 5 lessons read, 17 items attempted, a few due.
  const p: PackProgress = { packId: ai.manifest.id, lessonsRead: AI_LESSONS.slice(0, 5).map((l) => l.id), items: {}, lastStudiedAt: iso(now() - 3 * 3600_000) }
  const plan: [string, number, number, number, number, number, number][] = [
    ['r-triage', 1, 1, 3, 6, 6, 0], ['r-repro', 1, 0.85, 2, 3, 3, 0], ['r-rag', 0.85, 0.4, 3, -1, 1, 1], ['r-kv', 0.4, 0.4, 1, -2, 0, 1], ['r-link', 0.85, 0.85, 2, 2, 3, 0],
    ['m-sev', 1, 1, 2, 5, 6, 0], ['m-halluc', 0.67, 0.67, 2, -1, 1, 0], ['m-chunk', 1, 1, 1, 1, 1, 0], ['m-quant', 1, 0, 3, -3, 0, 1],
    ['s-lifecycle', 1, 1, 2, 7, 6, 0], ['s-rag', 0.6, 0.6, 1, 0, 0, 0],
    ['e-lifecycle', 0.82, 0.82, 2, 2, 3, 0], ['e-rag', 0.58, 0.58, 1, -1, 0, 0], ['e-trust', 0.9, 0.9, 1, 4, 3, 0],
    ['d-py-path', 0.75, 0.75, 1, 3, 3, 0], ['d-ldso', 0.35, 0.35, 2, -2, 0, 1], ['e-story-hard', 0.7, 0.7, 1, 5, 3, 0]
  ]
  for (const [id, best, last, att, due, iv, lap] of plan) p.items[id] = itemState(id, best, last, att, due, iv, lap)
  progress.set(ai.manifest.id, p)
  progress.set(sql.manifest.id, {
    packId: sql.manifest.id, lessonsRead: ['select-where', 'null-logic', 'inner-join'], lastStudiedAt: iso(now() - 2 * DAY),
    items: { 'sx-sweden': itemState('sx-sweden', 1, 1, 1, 4, 3), 'sx-null-email': itemState('sx-null-email', 1, 1, 1, 3, 3), 'sm-leftjoin': itemState('sm-leftjoin', 1, 1, 1, -1, 1), 'sr-null': itemState('sr-null', 0.85, 0.85, 1, 2, 3) }
  })
  progress.set(gen.manifest.id, { packId: gen.manifest.id, lessonsRead: [], items: {}, lastStudiedAt: null })

  notes.set(ai.manifest.id, {
    packId: ai.manifest.id,
    notesMd: '## Interview prep\n\n- Panel is two engineers and a hiring manager\n- Lead with the **reproduce first** habit\n- Ask about their escalation path\n\n### To read again\n- RAG failure modes\n- AddressSanitizer output',
    stories: [
      { id: 'st1', title: 'Intermittent CI failures', situation: 'Our nightly build failed one run in ten and nobody trusted CI any more.', action: 'I captured the environment of failing and passing runs, found the failing ones shared a stale cache directory, and wrote a bisect script to prove it.', result: 'Flaky rate went from 10% to 0 and the nightly was trusted again within a week.', tags: ['debugging', 'ownership'], updatedAt: iso(now() - 5 * DAY) },
      { id: 'st2', title: 'Customer disagreed with my diagnosis', situation: 'A customer insisted a driver bug caused their crashes.', action: 'I sent a minimal reproduction with sanitizer output pointing at their own code and offered a call to walk through it.', result: 'They fixed the use-after-free and thanked the team; the call became a template for similar cases.', tags: ['communication'], updatedAt: iso(now() - 9 * DAY) }
    ]
  })
  const report: InterviewReport = {
    overall: 0.68,
    byModule: [{ moduleId: 'lifecycle', score: 0.85, questions: 2 }, { moduleId: 'ai-workflows', score: 0.55, questions: 2 }],
    strengths: ['Clear structure when describing the case lifecycle', 'Uses evidence to resolve disagreement'],
    gaps: ['Did not name how to tell a retrieval failure from a generation failure', 'Stories lacked a measured result'],
    drillItemIds: ['e-rag', 'd-rag-miss'],
    summaryMd: 'A **solid** first run. You structure answers well. Spend your next sessions on RAG failure analysis and put a number on every story.'
  }
  const turn = (i: number, itemId: string, q: string, a: string, score: number, fb: string): InterviewTurn => ({ index: i, itemId, questionMd: q, isFollowUp: false, answer: a, outcome: { score, feedbackMd: fb, gradedBy: 'ai' }, secondsTaken: 80 + i * 17 })
  interviews.set(ai.manifest.id, [{
    id: 'iv-1', config: { packId: ai.manifest.id, moduleIds: [], questionCount: 4, minutesPerQuestion: 3, includeFollowUps: true, focusWeak: true, persona: 'technical' },
    startedAt: iso(now() - 2 * DAY), endedAt: iso(now() - 2 * DAY + 14 * 60_000), current: 4, report,
    turns: [
      turn(0, 'e-lifecycle', 'Walk me through how you would handle a new support case from the first message to closing it.', 'I collect environment and the exact error, triage by impact, reproduce, keep notes of what I ruled out and confirm the fix.', 0.88, 'Strong structure. Mention the workaround check in triage.'),
      turn(1, 'e-rag', 'Explain retrieval-augmented generation to a manager, then say where it can fail.', 'It looks up documents then answers from them. It can fail if the model hallucinates.', 0.45, 'You covered the idea but missed retrieval failure and grounding failure.'),
      turn(2, 'e-trust', 'A colleague pastes an AI-generated fix into a customer reply. What do you check first?', 'I would test it in the customer version before sending.', 0.7, 'Good: test first. Add documentation links and the risk of invented flags.'),
      turn(3, 'e-story-hard', 'Tell me about a time you diagnosed a problem nobody else could.', 'We had flaky CI and I found the stale cache.', 0.66, 'Add a measurable result and use "I" for your own actions.')
    ]
  }])
  // stats
  for (let i = 0; i < 30; i++) {
    const t = now() - i * DAY
    const study = i < 6 || (i > 7 && i % 3 !== 0)
    dailyMinutes[dayKey(t)] = { minutes: study ? (i === 0 ? 22 : 12 + ((i * 7) % 33)) : 0, itemsAnswered: study ? 6 + ((i * 5) % 19) : 0, lessonsRead: study ? i % 3 : 0 }
  }
  // the pack that is "generating"
  startGeneratingJob(gen.manifest.id)
}

// ───────── summaries ─────────
function summarize(pack: Pack, pr: PackProgress): PackProgressSummary {
  const nowMs = now()
  const total = pack.items.length
  const states = pack.items.map((i) => pr.items[i.id])
  const mastery = total ? states.reduce((a, s) => a + (s?.bestScore ?? 0), 0) / total : 0
  const lessonsFrac = pack.lessons.length ? pr.lessonsRead.filter((id) => pack.lessons.some((l) => l.id === id)).length / pack.lessons.length : 0
  return {
    lessonsRead: pr.lessonsRead.filter((id) => pack.lessons.some((l) => l.id === id)).length,
    lessonsTotal: pack.lessons.length,
    itemsSeen: states.filter((s) => s && s.attempts > 0).length,
    itemsTotal: total,
    dueNow: states.filter((s) => s?.dueAt && Date.parse(s.dueAt) <= nowMs).length,
    mastery,
    readiness: pack.lessons.length && total ? 0.3 * lessonsFrac + 0.7 * mastery : total ? mastery : lessonsFrac,
    lastStudiedAt: pr.lastStudiedAt,
    modules: pack.manifest.modules.map((m) => {
      const its = pack.items.filter((i) => i.moduleId === m.id)
      const ls = pack.lessons.filter((l) => l.moduleId === m.id)
      return {
        moduleId: m.id, lessonsTotal: ls.length, lessonsRead: ls.filter((l) => pr.lessonsRead.includes(l.id)).length, itemsTotal: its.length,
        itemsSeen: its.filter((i) => (pr.items[i.id]?.attempts ?? 0) > 0).length,
        mastery: its.length ? its.reduce((a, i) => a + (pr.items[i.id]?.bestScore ?? 0), 0) / its.length : 0
      }
    })
  }
}
const prog = (id: string): PackProgress => {
  let p = progress.get(id)
  if (!p) progress.set(id, (p = { packId: id, lessonsRead: [], items: {}, lastStudiedAt: null }))
  return p
}
const need = (id: string): Pack => {
  const p = packs.get(id)
  if (!p) throw new Error(`Pack not found: ${id}`)
  return p
}
const editable = (id: string): Pack => {
  const p = need(id)
  if (p.manifest.origin === 'builtin') throw new Error('Built-in packs are read-only. Duplicate the pack to edit a copy.')
  return p
}
function summaryOf(p: Pack): PackSummary {
  const byType: Record<ItemType, number> = { recall: 0, mcq: 0, explain: 0, diagnose: 0, sequence: 0, sql: 0, instrument: 0 }
  p.items.forEach((i) => byType[i.type]++)
  return { manifest: p.manifest, counts: { lessons: p.lessons.length, items: p.items.length, byType }, progress: summarize(p, prog(p.manifest.id)) }
}
function touch(p: Pack): void {
  p.manifest.version++
  p.manifest.updatedAt = iso(now())
}
function bumpDay(patch: Partial<DailyStats>): void {
  const k = dayKey(now())
  const d = (dailyMinutes[k] ??= { minutes: 0, itemsAnswered: 0, lessonsRead: 0 })
  d.minutes += patch.minutes ?? 0
  d.itemsAnswered += patch.itemsAnswered ?? 0
  d.lessonsRead += patch.lessonsRead ?? 0
}

// ───────── grading ─────────
const words = (s: string): string[] => (s.toLowerCase().match(/[a-z0-9]{5,}/g) ?? [])
function judge(text: string, rubric: RubricPoint[]): { score: number; points: PointVerdict[] } {
  const have = new Set(words(text))
  let got = 0
  let tot = 0
  const points = rubric.map((r): PointVerdict => {
    const pw = words(r.point)
    const hit = pw.filter((w) => have.has(w) || [...have].some((h) => h.startsWith(w.slice(0, 5)))).length
    const verdict: PointVerdict['verdict'] = text.trim().length < 20 ? 'missed' : hit >= 2 ? 'covered' : hit === 1 ? 'partial' : 'missed'
    tot += r.weight
    got += r.weight * (verdict === 'covered' ? 1 : verdict === 'partial' ? 0.5 : 0)
    const note = verdict === 'covered' ? 'You made this point clearly.' : verdict === 'partial' ? 'Touched on, but not specific enough: name the concrete detail.' : 'Not addressed in your answer.'
    return { point: r.point, verdict, note }
  })
  return { score: tot ? got / tot : 0, points }
}
function sm2(prev: ItemState | undefined, itemId: string, score: number, pass: boolean): ItemState {
  const s: ItemState = prev ? { ...prev } : { itemId, attempts: 0, lastScore: null, bestScore: null, lastAttemptAt: null, ease: 2.5, intervalDays: 0, dueAt: null, lapses: 0 }
  const q = Math.round(score * 5)
  s.attempts++
  s.lastScore = score
  s.bestScore = Math.max(s.bestScore ?? 0, score)
  s.lastAttemptAt = iso(now())
  s.ease = Math.max(1.3, s.ease + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02)))
  if (!pass) { s.intervalDays = 0; s.lapses++; s.dueAt = iso(now()) }
  else {
    s.intervalDays = s.intervalDays === 0 ? 1 : s.intervalDays === 1 ? 3 : Math.round(s.intervalDays * s.ease)
    s.dueAt = iso(now() + s.intervalDays * DAY)
  }
  return s
}
/** Browser-preview grading of an instrument item: the instrument's mockGrade, or a plausible stand-in for the other modes. */
function gradeInstrument(item: Extract<PackItem, { type: 'instrument' }>, payload: Extract<AnswerPayload, { type: 'instrument' }>): Omit<GradeOutcome, 'state' | 'itemId'> {
  if (payload.instrument !== item.instrument) throw new Error('Answer is for a different instrument than the item')
  const out = (score: number, gradedBy: GradeOutcome['gradedBy'], feedbackMd: string, extra: Partial<GradeOutcome> = {}, pass?: boolean): Omit<GradeOutcome, 'state' | 'itemId'> => {
    const s = Math.max(0, Math.min(1, score))
    return { score: s, pass: pass ?? s >= 0.7, gradedBy, feedbackMd, ...extra }
  }
  if (isCustomInstrumentId(item.instrument)) {
    const p = (payload.submission ?? {}) as { score?: unknown; summary?: unknown }
    const inst = need(currentPackId).customInstruments.find((c) => c.id === item.instrument)
    if (!inst) return { score: 0, pass: false, gradedBy: 'self', feedbackMd: 'This tool is not in the pack.', error: 'Missing custom instrument' }
    if (inst.grading === 'computed') {
      if (typeof p.score !== 'number') throw new Error('The tool must report a score between 0 and 1')
      return out(p.score, 'auto', `The tool scored this **${Math.round(Math.max(0, Math.min(1, p.score)) * 100)}%**.\n\n${String(p.summary ?? '')}`)
    }
    if (typeof payload.selfScore === 'number') return out(payload.selfScore, 'self', item.modelAnswerMd ? `**Model answer**\n\n${item.modelAnswerMd}` : 'Self-assessed.')
    if (inst.grading === 'self' || !item.rubric?.length) return { score: 0, pass: false, gradedBy: 'self', feedbackMd: 'Rate your own result.', error: 'Rate your own result' }
    const j = judge(String(p.summary ?? ''), item.rubric)
    return out(j.score, 'ai', `${j.score >= 0.7 ? '**Good result.**' : '**Needs work.**'} (Preview mode grades by keywords.)`, { points: j.points })
  }
  const ri = getInstrument(item.instrument)
  if (!ri) return { score: 0, pass: false, gradedBy: 'self', feedbackMd: 'This instrument is not available in this version.', error: `The "${item.instrument}" instrument is not available` }
  if (ri.mockGrade) {
    const g = ri.mockGrade(item, payload.submission, payload.selfScore)
    return out(g.score, g.gradedBy, g.feedbackMd, { ...(g.points ? { points: g.points } : {}), ...(g.detail !== undefined ? { detail: g.detail } : {}) }, g.pass)
  }
  if (typeof payload.selfScore === 'number') return out(payload.selfScore, 'self', item.modelAnswerMd ? `**Model answer**\n\n${item.modelAnswerMd}` : 'Self-assessed.')
  if (item.rubric?.length) {
    const j = judge(JSON.stringify(payload.submission ?? ''), item.rubric)
    return out(j.score, 'ai', '(Preview mode grades by keywords.)', { points: j.points })
  }
  return out(1, 'auto', 'Completed. (Preview mode has no grader for this instrument.)')
}
let currentPackId = ''

function gradeItem(item: PackItem, payload: AnswerPayload): Omit<GradeOutcome, 'state' | 'itemId'> {
  switch (item.type) {
    case 'recall': {
      if (payload.type !== 'recall') throw new Error('Wrong payload for recall item')
      const score = { again: 0, hard: 0.6, good: 0.85, easy: 1 }[payload.grade]
      return { score, pass: payload.grade !== 'again', gradedBy: 'self', feedbackMd: `Rated **${payload.grade}**.` }
    }
    case 'mcq': {
      if (payload.type !== 'mcq') throw new Error('Wrong payload for mcq item')
      const ok = new Set(item.correct)
      const sel = new Set(payload.selected)
      const right = [...sel].filter((i) => ok.has(i)).length
      const wrong = sel.size - right
      const score = Math.max(0, (right - wrong) / ok.size)
      return { score, pass: score >= 0.7, gradedBy: 'auto', feedbackMd: (score >= 1 ? '**Correct.** ' : score > 0 ? '**Partly right.** ' : '**Not quite.** ') + item.explainMd }
    }
    case 'sequence': {
      if (payload.type !== 'sequence') throw new Error('Wrong payload for sequence item')
      if (!isPermutation(payload.order, item.steps.length)) throw new Error(`Sequence answer must be a permutation of 0..${item.steps.length - 1}`)
      const score = sequenceScore(item.steps.length, payload.order)
      return { score, pass: score >= 0.7, gradedBy: 'auto', feedbackMd: `${Math.round(score * item.steps.length)} of ${item.steps.length} steps are in a correct relative order. ${item.explainMd}` }
    }
    case 'sql': {
      if (payload.type !== 'sql') throw new Error('Wrong payload for sql item')
      const norm = (s: string): string => s.toLowerCase().replace(/\s+/g, ' ').replace(/;$/, '').trim()
      const ok = norm(payload.sql) === norm(item.solution.pglite)
      return { score: ok ? 1 : 0, pass: ok, gradedBy: 'auto', feedbackMd: ok ? `**Result matches.** ${item.explainMd}` : '**Result differs from the expected rows.** (Preview mode compares query text, the real app compares results.)' }
    }
    case 'instrument': {
      if (payload.type !== 'instrument') throw new Error('Wrong payload for instrument item')
      return gradeInstrument(item, payload)
    }
    case 'explain':
    case 'diagnose': {
      if (payload.type !== 'explain' && payload.type !== 'diagnose') throw new Error('Wrong payload for open item')
      const rubric = item.type === 'explain' ? item.rubric : item.expectedFindings
      if (payload.selfScore !== undefined) {
        const s = Math.max(0, Math.min(1, payload.selfScore))
        return { score: s, pass: s >= 0.7, gradedBy: 'self', feedbackMd: 'Self-assessed against the rubric.' }
      }
      const { score, points } = judge(payload.text, rubric)
      const follow = item.type === 'explain' ? item.followUps[0] : item.askFor[0] ? `What would you ask the reporter for? For example: ${item.askFor[0]}.` : undefined
      const missed = points.filter((p) => p.verdict !== 'covered')
      return {
        score, pass: score >= 0.7, gradedBy: 'ai', points, followUp: missed.length ? follow : undefined,
        feedbackMd: `${score >= 0.7 ? '**Good answer.**' : '**Needs work.**'} You covered ${points.filter((p) => p.verdict === 'covered').length} of ${points.length} points.\n\n${missed.length ? `Strengthen: ${missed.map((m) => `*${m.point}*`).join('; ')}.` : 'Nothing important missing.'}`
      }
    }
  }
}

// ───────── jobs ─────────
function emit(job: StudioJob): void {
  const i = jobs.findIndex((j) => j.id === job.id)
  if (i >= 0) jobs[i] = job
  else jobs.push(job)
  listeners.forEach((l) => l(clone(job)))
}
function makeJob(kind: StudioJob['kind'], title: string, packId: string | null, stepLabels: string[]): StudioJob {
  const steps: StudioStep[] = stepLabels.map((label, i) => ({ key: `s${i}`, label, state: 'pending' }))
  return { id: 'job-' + Math.random().toString(36).slice(2, 8), kind, packId, title, state: 'queued', steps, progress: 0, startedAt: iso(now()), endedAt: null }
}
/** Advances a job one step every `ms`; calls onStep(i) as each step completes and onDone at the end. */
function runJob(job: StudioJob, ms: number, onStep?: (i: number) => void, onDone?: (j: StudioJob) => void, startAt = 0): void {
  let i = startAt
  job.state = 'running'
  job.steps.forEach((s, k) => (s.state = k < i ? 'done' : 'pending'))
  const tick = (): void => {
    if (typeof window === 'undefined') return // a test tore the page down
    const cur = jobs.find((j) => j.id === job.id)
    if (!cur || cur.state === 'cancelled') return
    if (i > 0 && i <= cur.steps.length) { cur.steps[i - 1].state = 'done'; onStep?.(i - 1) }
    if (i >= cur.steps.length) {
      cur.state = 'done'; cur.progress = 1; cur.endedAt = iso(now())
      onDone?.(cur)
      emit(cur)
      timers.delete(cur.id)
      return
    }
    cur.steps[i].state = 'running'
    cur.progress = (i + 0.5) / cur.steps.length
    i++
    emit(cur)
    timers.set(cur.id, window.setTimeout(tick, ms))
  }
  emit(job)
  timers.set(job.id, window.setTimeout(tick, 300))
}
const sleep = (ms: number): Promise<void> => new Promise((r) => window.setTimeout(r, ms))

/** Scripted custom-tool job: write -> scan -> live check (real) -> one repair -> save or preview. Mirrors src/main/studio/customInstrument.ts. */
async function runToolJob(job: StudioJob, p: Pack, a: { toolId: CustomInstrument['id']; title: string; text: string; grading: CustomInstrument['grading']; current?: CustomInstrument; preview: boolean }): Promise<void> {
  const S = { write: 0, scan: 1, live: 2, repair: 3, tool: 4, save: 5 }
  const set = (k: keyof typeof S, state: StudioStep['state'], detail?: string): void => {
    const st = job.steps[S[k]]
    st.state = state
    if (detail !== undefined) st.detail = detail
    job.progress = job.steps.filter((x) => x.state === 'done' || x.state === 'failed').length / job.steps.length
    emit(job)
  }
  const cancelled = (): boolean => jobs.find((j) => j.id === job.id)?.state === 'cancelled'
  const marker = markerOf(a.text)
  const make = (repaired: boolean): CustomInstrument => (a.current ? amendMockTool(a.current, a.text, marker, repaired) : writeMockTool(a.toolId, a.title, a.text, a.grading, marker, repaired))
  const check = async (inst: CustomInstrument): Promise<{ problems: string[]; live?: Awaited<ReturnType<typeof liveCheck>> }> => {
    set('scan', 'running')
    await sleep(500)
    const scan = validateCustomInstrumentHtml(inst.html).filter((i) => i.severity === 'error')
    if (scan.length) {
      set('scan', 'failed', `${scan[0].where}: ${scan[0].message}`)
      set('live', 'pending', 'Waiting for the safety scan')
      return { problems: scan.map((i) => i.message) }
    }
    set('scan', 'done', 'No forbidden constructs')
    set('live', 'running')
    const items = a.current ? p.items.filter((i) => i.type === 'instrument' && i.instrument === a.toolId).slice(0, 3).map((i) => (i as { config: unknown }).config) : []
    const live = await liveCheck(inst, items)
    if (!live.available) set('live', 'done', `Could not be live-checked (${live.notes[0] ?? 'no window'}); saved as unverified`)
    else if (!live.ok) set('live', 'failed', live.failures[0])
    else set('live', 'done', live.notes[0])
    return { problems: live.available && !live.ok ? live.failures : [], live }
  }
  try {
    job.state = 'running'
    set('tool', 'running')
    set('write', 'running')
    await sleep(900)
    if (cancelled()) return
    let inst = make(false)
    set('write', 'done', `${(inst.html.length / 1024).toFixed(1)} KB document`)
    let r = await check(inst)
    if (r.problems.length) {
      set('repair', 'running', `Asking for a corrected version: ${r.problems[0].slice(0, 100)}`)
      await sleep(900)
      inst = make(true)
      set('write', 'done', `${(inst.html.length / 1024).toFixed(1)} KB document (second version)`)
      r = await check(inst)
      if (r.problems.length) {
        set('repair', 'failed', r.problems[0])
        set('tool', 'failed', `The tool could not be made to work: ${r.problems[0]}`)
        job.state = 'failed'; job.error = `The tool could not be made to work: ${r.problems[0]}`; job.endedAt = iso(now())
        emit(job)
        return
      }
      set('repair', 'done', 'The corrected version passed')
    } else set('repair', 'done', 'Not needed')
    if (cancelled()) return
    const verified = r.live?.available ? verifiedNow(r.live.notes) : undefined
    inst = { ...inst, ...(verified ? { verified } : {}) }
    set('tool', 'done', verified ? 'Written and checked' : 'Written; not live-checked')
    set('save', 'running')
    await sleep(300)
    if (a.preview) job.instrument = clone(inst)
    else {
      saveCustomInto(p, inst, a.current ? `Changed: ${a.text}` : undefined)
      if (!p.manifest.instruments.some((u) => u.id === a.toolId)) p.manifest.instruments.push({ id: a.toolId, purpose: inst.description })
      touch(p)
    }
    set('save', 'done', a.preview ? 'Ready to try' : a.current ? 'The new version is in place; the old one is kept so you can go back' : `${inst.title} added to the pack`)
    job.state = 'done'; job.progress = 1; job.endedAt = iso(now())
    emit(job)
  } catch (e) {
    job.state = 'failed'; job.error = e instanceof Error ? e.message : String(e); job.endedAt = iso(now())
    emit(job)
  }
}
function startGeneratingJob(packId: string): void {
  const job = makeJob('generate', 'Generating: Observability for on-call engineers', packId, [
    'Fetch sources', 'Module 1: The three signals · lessons', 'Module 1 · items', 'Module 2: Alerts that mean something · lessons', 'Module 2 · items', 'Module 3: Running an incident · lessons', 'Module 3 · items', 'Validate pack'
  ])
  runJob(job, 3200, undefined, () => {
    const p = packs.get(packId)
    if (!p) return
    p.items.push({ id: 'g-1', type: 'recall', moduleId: 'signals', difficulty: 'basic', tags: [], title: 'Which signal for a single slow request', promptMd: 'Which signal follows one request across services?', answerMd: 'A trace.' })
    p.lessons.push({ id: 'good-alerts', moduleId: 'alerts', order: 1, title: 'Alert on symptoms', minutes: 5, difficulty: 'basic', bodyMd: 'Page on what users feel, not on every cause.', keyPoints: ['Symptoms over causes'], sources: [], verified: false })
    touch(p)
  }, 2)
  job.progress = 0.3
}
function writeMockItems(pack: Pack, m: PackOutline['modules'][number], failedTools: Set<string>): void {
  Object.entries(m.itemPlan).forEach(([t, n]) => {
    if (t.startsWith('instrument:')) {
      const tid = t.slice('instrument:'.length)
      if (failedTools.has(tid)) { // never a hole: standard questions for a tool that could not be written
        for (let k = 0; k < Math.min(n ?? 0, 3); k++) pack.items.push({ id: `${m.id}-fb-${k}`, type: 'explain', moduleId: m.id, difficulty: 'basic', tags: ['fallback'], title: `${m.title}: explain ${k + 1}`, promptMd: `Explain a key idea of ${m.title}.`, rubric: [{ point: 'States the mechanism', weight: 1 }], modelAnswerMd: 'A model answer.', followUps: [], personal: false })
        return
      }
      const tool = pack.customInstruments.find((c) => c.id === tid)
      if (tool) for (let k = 0; k < Math.min(n ?? 0, 4); k++) pack.items.push({ id: `${m.id}-${tid.slice(7)}-${k}`, type: 'instrument', instrument: tool.id, moduleId: m.id, difficulty: 'basic', tags: [], title: `${tool.title} ${k + 1}`, promptMd: `Do the ${tool.title} task.`, config: (tool.exampleConfigs ?? [{}])[k % Math.max(1, tool.exampleConfigs?.length ?? 1)] ?? {} })
      return
    }
    for (let k = 0; k < Math.min(n ?? 0, 2); k++) pack.items.push({ id: `${m.id}-${t}-${k}`, type: 'recall', moduleId: m.id, difficulty: 'basic', tags: [t], title: `${m.title}: card ${pack.items.length + 1}`, promptMd: `Question about ${m.title}?`, answerMd: 'Answer.' })
  })
}
function sampleOutline(b: PackBrief): PackOutline {
  const t = b.topic.trim() || 'New topic'
  const mod = (id: string, title: string, summary: string, lessons: string[], plan: PackOutline['modules'][number]['itemPlan']): PackOutline['modules'][number] => ({
    id, title, summary, lessons: lessons.map((l) => ({ title: l, summary: `${l}: what it is, how it fails, how to explain it.`, minutes: 6 })), itemPlan: plan
  })
  const numeric = /bread|bak|cook|cost|budget|capacity|calcul|number|math|sizing/i.test(t)
  const drawing = /kolam|rangoli|pattern|draw|sketch|calligraph/i.test(t)
  const instruments: InstrumentUse[] = []
  if (numeric) instruments.push({ id: 'numeric', purpose: 'Work out quantities and check the number, with the working shown.' })
  const music = /guitar|fretboard|chord|ukulele|bass|\bnotes?\b/i.test(t)
  const customSpecs: PackOutline['customSpecs'] = music ? [{ id: 'custom:fretboard-note-finder', title: 'Fretboard note finder', spec: `Show a marked position on a guitar fretboard; the learner names the note. Checked by a fixed rule.${/\[fake:[a-z-]+\]/.exec(b.topic)?.[0] ? ' ' + /\[fake:[a-z-]+\]/.exec(b.topic)?.[0] : ''}`, grading: 'computed' }] : drawing ? [{ id: 'custom:pattern-symmetry', title: 'Pattern symmetry checker', spec: 'A grid where the learner places dots and the tool shows the mirror and rotation lines of the pattern as they draw, then reports how symmetric it is.', grading: 'computed' }] : []
  for (const c of customSpecs) instruments.push({ id: c.id as InstrumentUse['id'], purpose: c.title })
  const plan = (m: PackOutline['modules'][number]): PackOutline['modules'][number] => {
    if (m.id === 'in-practice' && numeric) m.itemPlan['instrument:numeric'] = 4
    if (m.id === 'in-practice' && drawing) m.itemPlan['instrument:custom:pattern-symmetry'] = 3
    if (m.id === 'in-practice' && music) m.itemPlan['instrument:custom:fretboard-note-finder'] = 4
    return m
  }
  const cooking = /bread|bak|cook|recipe|kitchen|food/i.test(t)
  const tabs: OutlineTab[] = [
    { id: 'learn', label: 'Learn' }, { id: 'practise', label: 'Practise' },
    ...(b.goal === 'interview' ? [{ id: 'interview' as const, label: 'Interview' }] : []),
    ...(cooking ? [{ id: 'page:recipes' as const, label: 'Recipes', summary: 'The recipes to bake, with quantities and timings.' }] : []),
    { id: 'reference', label: 'Reference' }
  ]
  return {
    instruments, customSpecs, tabs,
    title: ((x) => (x.length > 48 ? x.slice(0, 46) + '…' : x))(t.replace(/\s*\[fake:[a-z-]+\]/g, '')), subtitle: b.goal === 'interview' ? 'Interview preparation pack' : 'Skill-building pack', description: `A ${b.depth} pack on ${t}, drafted from your brief.`, icon: 'BookOpen', accent: '#7c3aed',
    modules: [
      mod('foundations', 'Foundations', `The vocabulary and mental model of ${t}.`, ['Core concepts', 'How the pieces fit', 'Vocabulary you will be asked about'], { recall: 6, mcq: 4, explain: 3 }),
      plan(mod('in-practice', 'In practice', 'How it is used day to day.', ['A typical workflow', 'Configuration and defaults', 'Reading the logs'], { recall: 4, mcq: 4, sequence: 2, diagnose: 3 })),
      mod('troubleshooting', 'Troubleshooting', 'Common failures and how to reason about them.', ['The five usual failures', 'A diagnostic method', 'Escalating well'], { mcq: 3, diagnose: 4, explain: 3 }),
      mod('interview', 'Interview readiness', 'Turning knowledge into spoken answers.', ['Explaining it simply', 'Telling your stories'], { explain: 5, recall: 3 })
    ]
  }
}

// ───────── interview ─────────
function findSession(id: string): { s: InterviewSession; list: InterviewSession[] } {
  for (const list of interviews.values()) {
    const s = list.find((x) => x.id === id)
    if (s) return { s, list }
  }
  throw new Error('Interview session not found')
}
const sessions = new Map<string, InterviewSession>() // unfinished
function turnFor(index: number, item: PackItem): InterviewTurn {
  const q = item.type === 'explain' ? item.promptMd : item.type === 'diagnose' ? `${item.questionMd}\n\n\`\`\`\n${item.artifact.text}\n\`\`\`` : item.title
  return { index, itemId: item.id, questionMd: q, isFollowUp: false, answer: null, outcome: null, secondsTaken: null }
}

function listUsedInstruments(p: Pack): void {
  const listed = new Set<string>(p.manifest.instruments.map((u) => u.id))
  for (const it of p.items) {
    if (it.type === 'instrument' && !listed.has(it.instrument)) {
      p.manifest.instruments.push({ id: it.instrument, purpose: 'Used by practice items (added automatically)' })
      listed.add(it.instrument)
    }
  }
}
const photos = new Map<string, Map<string, string>>()
const practiceLog = new Map<string, PracticeEntry[]>()
const scratch = new Map<string, unknown>()

// ───────── the API ─────────
export const studyMock: StudyApi = {
  listPacks: () => wait([...packs.values()].map(summaryOf)),
  getPack: async (id) => wait(need(id)),
  deletePack: async (id) => {
    if (need(id).manifest.origin === 'builtin') throw new Error('Built-in packs cannot be deleted.')
    packs.delete(id); progress.delete(id)
    return wait([...packs.values()].map(summaryOf))
  },
  duplicatePack: async (id, title) => {
    const src = need(id)
    const copy = clone(src)
    let nid = slug(title)
    while (packs.has(nid)) nid += '-2'
    copy.manifest = { ...copy.manifest, id: nid, title, origin: 'manual', version: 1, createdAt: iso(now()), updatedAt: iso(now()) }
    packs.set(nid, copy); progress.set(nid, { packId: nid, lessonsRead: [], items: {}, lastStudiedAt: null })
    return wait(summaryOf(copy))
  },
  exportPack: async (id) => wait({ path: `/home/you/Downloads/${need(id).manifest.id}.studypack.json` }, 300),
  importPack: async () => {
    const id = packs.has('git-essentials') ? 'git-essentials-2' : 'git-essentials'
    const p: Pack = {
      manifest: { schema: 1, id, title: 'Git essentials', subtitle: 'Imported from git-essentials.studypack.json', description: 'Branches, merges and recovering from mistakes.', goal: 'skill', origin: 'imported', capabilities: [], instruments: [], accent: '#e11d48', icon: 'GitBranch', createdAt: iso(now()), updatedAt: iso(now()), version: 1, modules: [{ id: 'basics', title: 'Basics', summary: 'Commits and branches', order: 1 }] },
      lessons: [{ id: 'commits', moduleId: 'basics', order: 1, title: 'Commits and branches', minutes: 5, difficulty: 'basic', bodyMd: 'A commit is a snapshot; a branch is a movable pointer to one.', keyPoints: ['Branches are cheap pointers'], sources: [{ title: 'Pro Git: Branches in a nutshell', url: 'https://git-scm.com/book/en/v2/Git-Branching-Branches-in-a-Nutshell', reachable: null }], verified: false }],
      items: [{ id: 'gr1', type: 'recall', moduleId: 'basics', lessonId: 'commits', difficulty: 'basic', tags: [], title: 'What is a branch', promptMd: 'What is a Git branch?', answerMd: 'A movable pointer to a commit.' }], cheatsheet: [], customInstruments: []
    }
    packs.set(id, p); progress.set(id, { packId: id, lessonsRead: [], items: {}, lastStudiedAt: null })
    return wait(summaryOf(p), 400)
  },
  validatePack: async (id): Promise<ValidationIssue[]> => {
    const p = need(id)
    const issues: ValidationIssue[] = []
    p.lessons.filter((l) => l.sources.length === 0).forEach((l) => issues.push({ severity: 'warning', where: `lesson:${l.id}`, message: 'Lesson has no sources.' }))
    p.lessons.filter((l) => !l.verified).forEach((l) => issues.push({ severity: 'warning', where: `lesson:${l.id}`, message: 'Lesson is unverified.' }))
    if (p.items.length === 0) issues.push({ severity: 'error', where: 'items', message: 'Pack has no practice items.' })
    return wait(issues)
  },

  saveManifest: async (id, patch) => {
    const p = editable(id)
    if (patch.instruments) {
      const next = new Set(patch.instruments.map((u) => u.id))
      for (const old of p.manifest.instruments) {
        const users = p.items.filter((it) => it.type === 'instrument' && it.instrument === old.id)
        if (!next.has(old.id) && users.length) throw new Error(`The ${old.id} instrument is still used by ${users.length} item${users.length === 1 ? '' : 's'} ("${users[0].title}"). Delete or change those items first.`)
      }
    }
    Object.assign(p.manifest, patch)
    touch(p)
    return wait(p)
  },
  saveLesson: async (id, lesson) => { const p = editable(id); const i = p.lessons.findIndex((l) => l.id === lesson.id); if (i >= 0) p.lessons[i] = lesson; else p.lessons.push(lesson); touch(p); return wait(p) },
  deleteLesson: async (id, lid) => { const p = editable(id); p.lessons = p.lessons.filter((l) => l.id !== lid); touch(p); return wait(p) },
  saveItem: async (id, item) => {
    const p = editable(id)
    if (item.type === 'instrument') {
      if (!isInstrumentId(item.instrument)) throw new Error(`unknown instrument "${item.instrument}"`)
      if (isCustomInstrumentId(item.instrument) && !p.customInstruments.some((c) => c.id === item.instrument)) throw new Error(`custom instrument "${item.instrument}" does not exist in this pack`)
      if (!isCustomInstrumentId(item.instrument) && !getInstrument(item.instrument)) throw new Error(`the "${item.instrument}" instrument is not available in this version of the app`)
    }
    const i = p.items.findIndex((x) => x.id === item.id)
    if (i >= 0) p.items[i] = item
    else p.items.push(item)
    listUsedInstruments(p)
    touch(p)
    return wait(p)
  },
  deleteItem: async (id, iid) => { const p = editable(id); p.items = p.items.filter((x) => x.id !== iid); touch(p); return wait(p) },
  saveCheatsheet: async (id, entries: CheatEntry[]) => { const p = editable(id); p.cheatsheet = entries; touch(p); return wait(p) },
  saveTabs: async (id, tabs: PackTabDef[], pages: PackPage[]) => {
    const p = editable(id)
    if (!Array.isArray(pages)) throw new Error('expected a list of pages')
    const taken = new Set<string>()
    const ok: PackPage[] = pages.map((pg, i) => {
      const title = String(pg?.title ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_TAB_LABEL)
      if (!title) throw new Error('page dropped: a title is required')
      const base = slug(String(pg?.id ?? '') || title) || `page-${i + 1}`
      let n = base, k = 2
      while (taken.has(n)) n = `${base}-${k++}`
      taken.add(n)
      return { id: n, title, bodyMd: String(pg?.bodyMd ?? '').trim() }
    })
    if (ok.length) p.pages = ok
    else delete p.pages
    const clean = cleanTabs(tabs, ok.map((x) => x.id))
    if (clean) p.manifest.tabs = clean
    else delete p.manifest.tabs
    touch(p)
    return wait(p)
  },
  createEmptyPack: async (title, goal) => {
    let id = slug(title)
    while (packs.has(id)) id += '-2'
    const p: Pack = { manifest: { schema: 1, id, title, subtitle: '', description: '', goal, origin: 'manual', capabilities: [], instruments: [], accent: '#2563eb', icon: 'BookOpen', createdAt: iso(now()), updatedAt: iso(now()), version: 1, modules: [{ id: 'module-1', title: 'Module 1', summary: '', order: 1 }] }, lessons: [], items: [], cheatsheet: [], customInstruments: [] }
    packs.set(id, p); progress.set(id, { packId: id, lessonsRead: [], items: {}, lastStudiedAt: null })
    return wait(summaryOf(p))
  },

  savePracticePhoto: async (id, dataUrl) => {
    need(id)
    const m = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl)
    if (!m) throw new Error('Photos must be PNG, JPEG or WebP images.')
    if (m[2].length > Math.ceil((8 * 1024 * 1024 * 4) / 3) + 8) throw new Error('That photo is larger than 8 MB.')
    const photoId = Array.from({ length: 24 }, () => Math.floor(Math.random() * 16).toString(16)).join('')
    const bucket = photos.get(id) ?? new Map<string, string>()
    bucket.set(photoId, dataUrl)
    photos.set(id, bucket)
    return wait({ id: photoId })
  },
  getPracticePhoto: async (id, photoId) => wait(photos.get(id)?.get(photoId) ?? null),
  listPracticeLog: async (id) => wait([...(practiceLog.get(id) ?? [])].sort((a, b) => (a.at < b.at ? 1 : -1))),
  deletePracticeEntry: async (id, entryId) => {
    need(id)
    const list = practiceLog.get(id) ?? []
    const target = list.find((e) => e.id === entryId)
    if (!target) throw new Error('That practice log entry no longer exists.')
    const rest = list.filter((e) => e.id !== entryId)
    const used = new Set(rest.flatMap((e) => e.photoIds))
    let removedPhotos = 0
    for (const pid of target.photoIds) if (!used.has(pid) && photos.get(id)?.delete(pid)) removedPhotos++
    practiceLog.set(id, rest)
    return wait({ removedPhotos })
  },
  saveCustomInstrument: async (id, inst) => {
    const p = editable(id)
    if (!isCustomInstrumentId(inst.id)) throw new Error('id must look like custom:my-tool')
    const issues = validateCustomInstrumentHtml(inst.html).filter((i) => i.severity === 'error')
    if (issues.length) throw new Error(issues.map((i) => i.message).join('; '))
    saveCustomInto(p, inst)
    if (!p.manifest.instruments.some((u) => u.id === inst.id)) p.manifest.instruments.push({ id: inst.id, purpose: inst.description || inst.title })
    touch(p)
    return wait(p)
  },
  deleteCustomInstrument: async (id, instId, deleteItems) => {
    const p = editable(id)
    if (!p.customInstruments.some((c) => c.id === instId)) throw new Error(`Custom instrument not found: ${instId}`)
    deleteCustomFrom(p, instId, deleteItems === true)
    touch(p)
    return wait(p)
  },
  revertCustomInstrument: async (id, instId) => {
    const p = editable(id)
    revertCustomIn(p, instId)
    touch(p)
    return wait(p)
  },
  verifyToolResult: async () => undefined,
  onVerifyTool: () => () => undefined, // the preview runs the live check itself (mock/customTools.ts)
  generateInstrument: async (id, spec, amendOf, opts) => {
    const p = editable(id)
    const text = String(spec ?? '').trim()
    if (!text) throw new Error(amendOf ? 'Say what should change.' : 'Describe the tool you want.')
    const current = amendOf ? (p.customInstruments.find((c) => c.id === amendOf) ?? (opts?.preview ? opts.base : undefined)) : undefined
    if (amendOf && !current) throw new Error(`Tool not found: ${amendOf}`)
    const grading = current?.grading ?? opts?.grading ?? 'self'
    const title = current?.title ?? (opts?.title?.trim() || text.split(/\s+/).slice(0, 4).join(' '))
    let toolId = current?.id ?? (`custom:${slug(title) || 'tool'}` as CustomInstrument['id'])
    for (let n = 2; !current && p.customInstruments.some((c) => c.id === toolId); n++) toolId = `custom:${slug(title) || 'tool'}-${n}` as CustomInstrument['id']
    const job = makeJob('instrument', `${amendOf ? 'Change' : 'Write'} tool: ${title}`.slice(0, 80), p.manifest.id, [`${title} · Write`, `${title} · Scan`, `${title} · Live check`, `${title} · Repair`, `Tool: ${title}`, opts?.preview ? 'Prepare the preview' : 'Save into the pack'])
    void runToolJob(job, p, { toolId, title, text, grading, current, preview: opts?.preview === true })
    return wait(job)
  },
  instrumentCatalog: async (): Promise<InstrumentInfo[]> => wait([INSTRUMENT_INFO.sql, ...listInstruments().map((i) => INSTRUMENT_INFO[i.id])]),
  saveItemScratch: async (id, itemId, state) => {
    need(id)
    if (state === null || state === undefined) scratch.delete(`${id}/${itemId}`)
    else {
      const size = jsonSize(state)
      if (size === null) throw new Error('Working state must be plain JSON.')
      if (size > SCRATCH_MAX_BYTES) throw new Error(`Working state is ${Math.round(size / 1024)} KB; the limit is ${SCRATCH_MAX_BYTES / 1024} KB.`)
      scratch.set(`${id}/${itemId}`, clone(state))
    }
    await wait(null, 10)
  },
  getItemScratch: async (id, itemId) => wait(scratch.has(`${id}/${itemId}`) ? clone(scratch.get(`${id}/${itemId}`)) : null, 20),

  getProgress: async (id) => wait(prog(id)),
  markLessonRead: async (id, lid, read) => {
    const pr = prog(id)
    const has = pr.lessonsRead.includes(lid)
    if (read && !has) { pr.lessonsRead.push(lid); bumpDay({ lessonsRead: 1, minutes: 5 }) }
    if (!read) pr.lessonsRead = pr.lessonsRead.filter((x) => x !== lid)
    pr.lastStudiedAt = iso(now())
    return wait(summarize(need(id), pr))
  },
  setLessonVerified: async (id, lid, verified) => {
    const p = need(id)
    const l = p.lessons.find((x) => x.id === lid)
    if (!l) throw new Error('Lesson not found')
    l.verified = verified
    return wait(p)
  },
  answer: async (id, itemId, payload) => {
    const p = need(id)
    const item = p.items.find((i) => i.id === itemId)
    if (!item) throw new Error('Item not found')
    currentPackId = id
    const g = gradeItem(item, payload)
    if (g.error) return wait({ itemId, ...g, state: prog(id).items[itemId] ?? sm2(undefined, itemId, 0, false) } as GradeOutcome, 300) // not recorded
    const pr = prog(id)
    const state = sm2(pr.items[itemId], itemId, g.score, g.pass)
    pr.items[itemId] = state
    pr.lastStudiedAt = iso(now())
    bumpDay({ itemsAnswered: 1, minutes: 1 })
    if (item.type === 'instrument' && (item.instrument === 'procedure' || item.instrument === 'practice-log') && payload.type === 'instrument') {
      const sub = (payload.submission ?? {}) as { photoIds?: unknown; notes?: unknown }
      const list = practiceLog.get(id) ?? []
      list.push({ id: Math.random().toString(16).slice(2, 18), itemId, at: iso(now()), photoIds: Array.isArray(sub.photoIds) ? sub.photoIds.filter((x): x is string => typeof x === 'string') : [], notes: typeof sub.notes === 'string' ? sub.notes : '', score: g.score, feedbackMd: g.feedbackMd })
      practiceLog.set(id, list)
    }
    const out: GradeOutcome = { itemId, ...g, state }
    return wait(out, g.gradedBy === 'ai' ? 900 : 120)
  },
  dueItems: async (id, limit) => {
    const p = need(id)
    const pr = prog(id)
    const due = p.items.filter((i) => pr.items[i.id]?.dueAt && Date.parse(pr.items[i.id].dueAt as string) <= now()).sort((a, b) => Date.parse(pr.items[a.id].dueAt as string) - Date.parse(pr.items[b.id].dueAt as string))
    const unseen = p.items.filter((i) => !pr.items[i.id])
    return wait([...due, ...unseen].slice(0, limit).map((i) => i.id))
  },
  resetProgress: async (id) => { progress.set(id, { packId: id, lessonsRead: [], items: {}, lastStudiedAt: null }); return wait(summarize(need(id), prog(id))) },
  stats: async () => wait(computeStats()),
  logStudyTime: async (_id, seconds) => { bumpDay({ minutes: Math.round(seconds / 60) }); return wait(computeStats()) },

  startInterview: async (config: InterviewConfig) => {
    const p = need(config.packId)
    const pr = prog(config.packId)
    let pool = p.items.filter((i) => (i.type === 'explain' || i.type === 'diagnose') && (config.moduleIds.length === 0 || config.moduleIds.includes(i.moduleId)))
    if (config.focusWeak) pool = [...pool].sort((a, b) => (pr.items[a.id]?.bestScore ?? 0) - (pr.items[b.id]?.bestScore ?? 0))
    if (pool.length === 0) throw new Error('This pack has no open questions to interview on.')
    const turns = pool.slice(0, config.questionCount).map((it, i) => turnFor(i, it))
    const s: InterviewSession = { id: 'iv-' + Math.random().toString(36).slice(2, 7), config, startedAt: iso(now()), endedAt: null, turns, current: 0, report: null }
    sessions.set(s.id, s)
    return wait(s)
  },
  answerInterview: async (sid, answer, secs) => {
    const s = sessions.get(sid) ?? findSession(sid).s
    const t = s.turns[s.current]
    if (!t) throw new Error('No question is waiting for an answer')
    const item = t.itemId ? packs.get(s.config.packId)?.items.find((i) => i.id === t.itemId) : undefined
    const rubric = item?.type === 'explain' ? item.rubric : item?.type === 'diagnose' ? item.expectedFindings : [{ point: 'Answers the follow-up directly with a concrete example', weight: 1 }]
    const { score, points } = judge(answer, rubric)
    t.answer = answer
    t.secondsTaken = secs
    t.outcome = { score, points, gradedBy: 'ai', feedbackMd: score >= 0.7 ? 'Solid answer.' : 'Some rubric points were missed: be more specific.' }
    const followUp = item?.type === 'explain' ? item.followUps[0] : undefined
    if (s.config.includeFollowUps && !t.isFollowUp && followUp && score < 0.85) {
      s.turns.splice(s.current + 1, 0, { index: s.current + 1, itemId: null, questionMd: followUp, isFollowUp: true, answer: null, outcome: null, secondsTaken: null })
      s.turns.forEach((x, i) => (x.index = i))
    }
    s.current++
    return wait(s, 800)
  },
  skipInterviewQuestion: async (sid) => { const s = sessions.get(sid) ?? findSession(sid).s; s.current = Math.min(s.turns.length, s.current + 1); return wait(s) },
  finishInterview: async (sid) => {
    const s = sessions.get(sid) ?? findSession(sid).s
    const graded = s.turns.filter((t) => t.outcome)
    const overall = graded.length ? graded.reduce((a, t) => a + (t.outcome?.score ?? 0), 0) / graded.length : 0
    const p = need(s.config.packId)
    const byMod = new Map<string, number[]>()
    graded.forEach((t) => { const m = p.items.find((i) => i.id === t.itemId)?.moduleId; if (m) byMod.set(m, [...(byMod.get(m) ?? []), t.outcome?.score ?? 0]) })
    s.report = {
      overall, byModule: [...byMod].map(([moduleId, sc]) => ({ moduleId, score: sc.reduce((a, b) => a + b, 0) / sc.length, questions: sc.length })),
      strengths: overall >= 0.6 ? ['Answers were structured and on topic'] : ['You attempted every question'], gaps: ['Several rubric points were not covered', 'Add concrete examples and numbers'],
      drillItemIds: graded.filter((t) => (t.outcome?.score ?? 0) < 0.7 && t.itemId).map((t) => t.itemId as string),
      summaryMd: `You scored **${Math.round(overall * 100)}%** over ${graded.length} answered question${graded.length === 1 ? '' : 's'}. Drill the items below, then run another session.`
    }
    s.endedAt = iso(now())
    sessions.delete(s.id)
    const list = interviews.get(s.config.packId) ?? []
    if (!list.some((x) => x.id === s.id)) interviews.set(s.config.packId, [s, ...list])
    bumpDay({ minutes: Math.round(s.turns.length * 2) })
    return wait(s)
  },
  getInterview: async (sid) => { try { return wait(structuredClone(sessions.get(sid) ?? findSession(sid).s)) } catch { return wait(null) } },
  listInterviews: async (id) => wait((interviews.get(id) ?? []).filter((s) => s.endedAt)),

  tutor: async (req) => {
    const p = packs.get(req.packId)
    const lesson = p?.lessons.find((l) => l.id === req.lessonId)
    const item = p?.items.find((i) => i.id === req.itemId)
    const about = lesson ? `the lesson **${lesson.title}**` : item ? `the item **${item.title}**` : `**${p?.manifest.title ?? 'this pack'}**`
    return wait({ text: `Good question about ${about}.\n\nHere is a way to think about it:\n\n1. Name the symptom precisely.\n2. Decide which stage is failing.\n3. Check the cheapest explanation first.\n\n\`\`\`bash\nldd ./app | grep "not found"\n\`\`\`\n\nWant me to quiz you on it?` }, 1100)
  },

  fetchSources: async (urls) => wait(urls.map((u, i) => (i % 3 === 2 ? { url: u, ok: false, title: '', chars: 0, error: 'HTTP 404' } : { url: u, ok: true, title: new URL(u, 'https://x.invalid').hostname, chars: 8200 + i * 900 }))),
  draftOutline: async (brief) => {
    const job = makeJob('outline', `Outline: ${brief.topic.slice(0, 48)}`, null, ['Fetch sources', 'Draft outline'])
    runJob(job, 1400, undefined, (j) => { j.outline = sampleOutline(brief) })
    return wait(job)
  },
  generatePack: async (brief, outline) => {
    let id = slug(outline.title)
    while (packs.has(id)) id += '-2'
    const mods = outline.modules.map((m, i) => ({ id: m.id, title: m.title, summary: m.summary, order: i + 1 }))
    const pack: Pack = { manifest: { schema: 1, id, title: outline.title, subtitle: outline.subtitle, description: outline.description, goal: brief.goal, origin: 'generated', capabilities: [], instruments: clone(outline.instruments), accent: outline.accent, icon: outline.icon, createdAt: iso(now()), updatedAt: iso(now()), version: 1, brief, modules: mods }, lessons: [], items: [], cheatsheet: [], customInstruments: [] }
    packs.set(id, pack); progress.set(id, { packId: id, lessonsRead: [], items: {}, lastStudiedAt: null })
    const specs = outline.customSpecs ?? []
    const planned = outline.tabs
    if (planned) pack.manifest.tabs = tabsFromOutline(planned)
    const failedTools = new Set<string>()
    const actions: { label: string; run: () => void }[] = []
    for (const m of outline.modules) {
      if (m.lessons.length) actions.push({ label: `${m.title} · lessons`, run: () => m.lessons.forEach((l, k) => pack.lessons.push({ id: `${m.id}-${k + 1}`, moduleId: m.id, order: k + 1, title: l.title, minutes: l.minutes, difficulty: 'basic', bodyMd: `## ${l.title}\n\n${l.summary}\n\n(Preview mode: placeholder body.)`, keyPoints: ['Key point one', 'Key point two', 'Key point three'], sources: [], verified: false })) })
      if (Object.values(m.itemPlan).some((n) => (n ?? 0) > 0)) actions.push({ label: `${m.title} · items`, run: () => writeMockItems(pack, m, failedTools) })
    }
    if (planned?.some((t) => t.id === 'reference')) actions.push({ label: 'Reference sheet', run: () => { pack.cheatsheet = outline.modules.map((m) => ({ section: m.title, term: m.title, meaningMd: m.summary })) } })
    for (const t of (planned ?? []).filter((x) => isPageTab(x.id))) {
      actions.push({ label: `Page: ${t.label}`, run: () => { (pack.pages ??= []).push({ id: t.id.slice(5), title: t.label.slice(0, MAX_TAB_LABEL), bodyMd: `## ${t.label}\n\n${t.summary ?? ''}\n\n(Preview mode: placeholder page.)` }) } })
    }
    const labels = ['Fetch sources', ...specs.flatMap((c) => [`${c.title} · Write`, `${c.title} · Scan`, `${c.title} · Live check`, `${c.title} · Repair`, `Tool: ${c.title}`]), ...actions.map((a) => a.label), 'Validate pack']
    const job = makeJob('generate', `Generating: ${outline.title}`, id, labels)
    const toolSteps = specs.length * 5
    runJob(job, 1500, (i) => {
      if (i === 0) return
      if (i <= toolSteps) {
        if ((i - 1) % 5 !== 4) return // the last step of a tool's group: write it now
        const c = specs[Math.floor((i - 1) / 5)]
        const base = i - 5 // write, scan, live check, repair, then the tool's own step
        const marker = markerOf(c.spec)
        const tool = writeMockTool(c.id as CustomInstrument['id'], c.title, c.spec, c.grading, marker, marker === 'always-fail' ? false : true)
        if (marker === 'always-fail') {
          failedTools.add(c.id)
          job.steps[base + 4].state = 'failed'; job.steps[base + 4].detail = "The tool could not be made to work: the safety scan found fetch(). The practice for this tool's modules will use standard question types instead."
          job.steps[base + 1].state = 'failed'; job.steps[base + 1].detail = 'The tool uses fetch(): custom tools cannot use the network.'
          job.steps[base + 2].detail = 'Waiting for the safety scan'; job.steps[base + 3].state = 'failed'; job.steps[base + 3].detail = 'The corrected version failed the same rule'
          pack.manifest.instruments = pack.manifest.instruments.filter((u) => u.id !== c.id)
        } else {
          pack.customInstruments.push({ ...tool, verified: verifiedNow(['Loaded with 3 configs; no errors; rendered; selfTest passed']) })
          job.steps[base + 4].detail = `${tool.title} written and checked`
          job.steps[base + 1].detail = 'No forbidden constructs'; job.steps[base + 2].detail = 'Passed'
          job.steps[base + 3].detail = marker ? 'The corrected version passed' : 'Not needed'
        }
        touch(pack)
        return
      }
      actions[i - 1 - toolSteps]?.run()
      touch(pack)
    })
    return wait(job)
  },
  extendPack: async (id, request) => {
    const p = need(id)
    const job = makeJob('extend', `Extending ${p.manifest.title}`, id, ['Plan module', 'Write lessons', 'Write items'])
    runJob(job, 1500, undefined, () => {
      const mid = `ext-${p.manifest.modules.length + 1}`
      p.manifest.modules.push({ id: mid, title: request.slice(0, 40) || 'New module', summary: request, order: p.manifest.modules.length + 1 })
      p.lessons.push({ id: mid + '-1', moduleId: mid, order: 1, title: request.slice(0, 40) || 'New lesson', minutes: 6, difficulty: 'basic', bodyMd: 'Preview mode placeholder.', keyPoints: ['A', 'B', 'C'], sources: [], verified: false })
      touch(p)
    })
    return wait(job)
  },
  moreItems: async (id, moduleId, type, count, focus) => {
    if (type.startsWith('instrument:') && !packInstruments(need(id)).includes(type.slice(11) as never)) throw new Error('This pack does not use that instrument')
    const p = need(id)
    const job = makeJob('more-items', `More ${type} items`, id, ['Write items', 'Validate'])
    runJob(job, 1200, undefined, () => {
      for (let k = 0; k < count; k++) p.items.push({ id: `mi-${Date.now()}-${k}`, type: 'recall', moduleId, difficulty: 'intermediate', tags: [type], title: `${focus || type} card ${k + 1}`, promptMd: `Extra ${type} question ${k + 1}`, answerMd: 'Answer.' })
      touch(p)
    })
    return wait(job)
  },
  regenerateLesson: async (id, lessonId, instruction) => {
    const p = need(id)
    const job = makeJob('regenerate-lesson', 'Rewriting lesson', id, ['Rewrite', 'Validate'])
    runJob(job, 1200, undefined, () => {
      const l = p.lessons.find((x) => x.id === lessonId)
      if (l) { l.bodyMd += `\n\n> Rewritten with instruction: ${instruction}`; l.verified = false }
      touch(p)
    })
    return wait(job)
  },
  verifySources: async (id) => {
    const p = need(id)
    const job = makeJob('verify-sources', `Checking sources for ${p.manifest.title}`, id, ['Fetch each source', 'Update flags'])
    runJob(job, 1300, undefined, () => {
      p.lessons.forEach((l) => l.sources.forEach((s) => { s.reachable = !/vtune|llm_optims/.test(s.url); s.checkedAt = iso(now()) }))
      touch(p)
    })
    return wait(job)
  },
  listJobs: async () => wait([...jobs].reverse()),
  cancelJob: async (jobId) => {
    const j = jobs.find((x) => x.id === jobId)
    if (j && (j.state === 'running' || j.state === 'queued')) {
      window.clearTimeout(timers.get(jobId)); j.state = 'cancelled'; j.endedAt = iso(now()); j.steps.forEach((s) => s.state === 'running' && (s.state = 'pending'))
      emit(j)
    }
    return wait([...jobs])
  },
  onJob: (listener) => {
    listeners.add(listener)
    return () => listeners.delete(listener)
  },

  getNotes: async (id) => wait(notes.get(id) ?? { packId: id, notesMd: '', stories: [] }),
  saveNotes: async (n) => { notes.set(n.packId, clone(n)); return wait(n) },

  getSettings: async () => wait(settings),
  saveSettings: async (patch) => { settings = { ...settings, ...patch }; return wait(settings) },
  openExternal: async (url) => { window.open(url, '_blank', 'noopener') },
  revealDataFolder: async () => { console.info('[mock] revealDataFolder') }
}

function computeStats(): StudyStats {
  const days: DailyStats[] = []
  for (let i = 29; i >= 0; i--) {
    const k = dayKey(now() - i * DAY)
    const d = dailyMinutes[k] ?? { minutes: 0, itemsAnswered: 0, lessonsRead: 0 }
    days.push({ date: k, ...d })
  }
  let streak = 0
  for (let i = days.length - 1; i >= 0; i--) {
    if (days[i].minutes > 0) streak++
    else if (i === days.length - 1) continue // today not yet studied does not break the streak
    else break
  }
  return { streakDays: streak, today: days[days.length - 1], last30: days, dailyGoalMinutes: settings.dailyGoalMinutes }
}

seed()
