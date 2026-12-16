import type { InterviewConfig, InterviewReport, InterviewSession, Pack, PointVerdict } from '../../../../../shared/pack'

/** Renderer-side memory of interview sessions so a reload (or navigating away and back) can resume. */
const cache = new Map<string, InterviewSession>()
const key = (id: string): string => `interview:session:${id}`
const selfKey = (id: string): string => `interview:self:${id}`

export function remember(s: InterviewSession): void {
  cache.set(s.id, s)
  try {
    sessionStorage.setItem(key(s.id), JSON.stringify(s))
  } catch {
    /* ignore */
  }
}

export function recall(id: string): InterviewSession | null {
  const hit = cache.get(id)
  if (hit) return hit
  try {
    const raw = sessionStorage.getItem(key(id))
    if (raw) return JSON.parse(raw) as InterviewSession
  } catch {
    /* ignore */
  }
  return null
}

export interface SelfScore { score: number; points: PointVerdict[] }
export type SelfScores = Record<number, SelfScore>

export function loadSelf(id: string): SelfScores {
  try {
    return JSON.parse(sessionStorage.getItem(selfKey(id)) ?? '{}') as SelfScores
  } catch {
    return {}
  }
}
export function saveSelf(id: string, v: SelfScores): void {
  try {
    sessionStorage.setItem(selfKey(id), JSON.stringify(v))
  } catch {
    /* ignore */
  }
}

/** Answered turns the engine could not grade (no AI) and the learner has not scored yet. */
export function needsScoring(s: InterviewSession, self: SelfScores): boolean {
  return s.turns.some((t) => t.answer && t.answer.trim() && !t.outcome && !self[t.index])
}

/** Fills turns without an outcome from the learner's own scores and recomputes the headline numbers. */
export function withSelfScores(s: InterviewSession, self: SelfScores, pack: Pack): InterviewSession {
  if (!Object.keys(self).length || !s.turns.some((t) => !t.outcome && self[t.index])) return s
  const turns = s.turns.map((t) => (!t.outcome && self[t.index] ? { ...t, outcome: { score: self[t.index].score, points: self[t.index].points, feedbackMd: 'Self-assessed against the rubric.', gradedBy: 'self' as const } } : t))
  const graded = turns.filter((t) => t.outcome)
  const overall = graded.length ? graded.reduce((a, t) => a + (t.outcome?.score ?? 0), 0) / graded.length : 0
  const byMod = new Map<string, number[]>()
  for (const t of graded) {
    const m = pack.items.find((i) => i.id === t.itemId)?.moduleId
    if (m) byMod.set(m, [...(byMod.get(m) ?? []), t.outcome?.score ?? 0])
  }
  const drill = new Set(s.report?.drillItemIds ?? [])
  for (const t of graded) if (t.itemId && (t.outcome?.score ?? 1) < 0.7) drill.add(t.itemId)
  const selfTurns = turns.filter((t) => self[t.index])
  const pts = (verdict: PointVerdict['verdict'], good: boolean): string[] =>
    [...new Set(selfTurns.filter((t) => (good ? (t.outcome?.score ?? 0) >= 0.5 : true)).flatMap((t) => (t.outcome?.points ?? []).filter((p) => p.verdict === verdict).map((p) => p.point)))].slice(0, 4)
  const strengths = pts('covered', true).map((p) => `You covered: ${p}`)
  const gaps = pts('missed', false).map((p) => `Missed: ${p}`)
  const report: InterviewReport = {
    ...(s.report ?? { strengths: [], gaps: [], drillItemIds: [], byModule: [], summaryMd: '', overall: 0 }),
    strengths: strengths.length ? strengths : ['You answered every question you were asked'],
    gaps: gaps.length ? gaps : ['No rubric points were marked as missed'],
    summaryMd: `You scored **${Math.round(overall * 100)}%** across ${graded.length} answer${graded.length === 1 ? '' : 's'}, marked by you against each rubric. Drill the items below, then run another session.`,
    overall,
    byModule: [...byMod].map(([moduleId, sc]) => ({ moduleId, score: sc.reduce((a, b) => a + b, 0) / sc.length, questions: sc.length })),
    drillItemIds: [...drill]
  }
  return { ...s, turns, report }
}

export function configLabel(c: InterviewConfig): string {
  return `${c.questionCount} questions · ${c.minutesPerQuestion} min each`
}

export const PERSONAS: { id: InterviewConfig['persona']; title: string; blurb: string; focus: string }[] = [
  { id: 'recruiter', title: 'Recruiter', blurb: 'A friendly screening call. Plain-language answers, motivation and how clearly you communicate.', focus: 'Clarity, breadth' },
  { id: 'technical', title: 'Technical interviewer', blurb: 'An engineer who probes for depth: correctness, trade-offs and how you reason step by step.', focus: 'Depth, accuracy' },
  { id: 'hiring-manager', title: 'Hiring manager', blurb: 'Judgement, ownership and teamwork. Expect "tell me about a time" and what you would do differently.', focus: 'Judgement, stories' }
]
export const personaTitle = (id: InterviewConfig['persona']): string => PERSONAS.find((p) => p.id === id)?.title ?? id
