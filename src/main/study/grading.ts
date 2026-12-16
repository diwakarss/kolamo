// OWNER: AI. answer() for all item types (auto, AI, self).
import { isPermutation, sequenceScore } from '../../shared/sequence'
import type {
  AnswerPayload, DiagnoseItem, ExplainItem, GradeOutcome, InterviewConfig, ItemState, PackItem, ReviewGrade, RubricPoint
} from '../../shared/pack'
import { grade as gradeSql } from '../services/grader'
import { getLlm, untrusted } from './llm'
import { buildRubricPrompt, gradeRubric, scoreFromVerdicts, type OpenGrade, type RubricSpec } from './rubric'
import { loadPack } from './packStore'
import { getInstrument } from '../instruments'
import { gradeCustom } from '../instruments/custom'
import { isCustomInstrumentId } from '../../shared/instruments'
import { loadProgress, recordOutcome } from './progress'

const PASS = 0.7
const clamp01 = (n: number): number => (Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0)
const letter = (i: number): string => String.fromCharCode(65 + (i % 26))

const GRADE_SCORE: Record<ReviewGrade, number> = { again: 0, hard: 0.5, good: 0.8, easy: 1 }

function initialState(itemId: string): ItemState {
  return { itemId, attempts: 0, lastScore: null, bestScore: null, lastAttemptAt: null, ease: 2.5, intervalDays: 0, dueAt: null, lapses: 0 }
}

export type { OpenGrade } from './rubric'

// ───────────────────────── open-answer grading ─────────────────────────
// The rubric machinery (prompt, verdict parsing, scoring) lives in ./rubric so instruments can reuse it.

function rubricOf(item: ExplainItem | DiagnoseItem): RubricPoint[] {
  return item.type === 'explain' ? item.rubric : item.expectedFindings
}

export function buildGradeSpec(item: ExplainItem | DiagnoseItem, persona?: InterviewConfig['persona']): RubricSpec {
  const rubric = rubricOf(item)
  const head: string[] = []
  if (item.type === 'explain') {
    head.push(`QUESTION:\n${item.promptMd}`)
    head.push(`PERSONAL ITEM: ${item.personal ? 'yes (judge structure and specificity, not facts)' : 'no'}`)
    head.push(`RUBRIC (one entry per point, weight in brackets):\n${rubric.map((r, i) => `${i + 1}. ${r.point} [weight ${r.weight}]`).join('\n')}`)
  } else {
    head.push(`TASK:\n${item.questionMd}`)
    head.push(untrusted(`ARTIFACT (${item.artifact.kind}${item.artifact.language ? ', ' + item.artifact.language : ''})`, item.artifact.text))
    head.push(`EXPECTED FINDINGS (one entry per point, weight in brackets):\n${rubric.map((r, i) => `${i + 1}. ${r.point} [weight ${r.weight}]`).join('\n')}`)
    if (item.askFor.length) head.push(`A good answer also asks for: ${item.askFor.join('; ')}`)
  }
  return { head, rubric, modelAnswerMd: item.modelAnswerMd, persona }
}

export function buildGradePrompt(item: ExplainItem | DiagnoseItem, text: string, persona?: InterviewConfig['persona']): { system: string; user: string } {
  return buildRubricPrompt(buildGradeSpec(item, persona), text)
}

/** Grade an open answer without recording progress. Never throws: failures come back as `error` with gradedBy 'self'. */
export async function gradeOpenAnswer(item: ExplainItem | DiagnoseItem, text: string, persona?: InterviewConfig['persona']): Promise<OpenGrade> {
  return gradeRubric(buildGradeSpec(item, persona), text)
}

export { scoreFromVerdicts }

// ───────────────────────── scoring helpers ─────────────────────────

export function mcqScore(correct: number[], selected: number[]): { score: number; exact: boolean; correctPicked: number; wrongPicked: number } {
  const c = new Set(correct)
  const sel = new Set(selected)
  let correctPicked = 0
  let wrongPicked = 0
  sel.forEach((s) => (c.has(s) ? correctPicked++ : wrongPicked++))
  const exact = correctPicked === c.size && wrongPicked === 0
  const score = exact ? 1 : c.size === 0 ? 0 : Math.max(0, (correctPicked - wrongPicked) / c.size)
  return { score, exact, correctPicked, wrongPicked }
}

export function lcsLength(a: number[], b: number[]): number {
  const dp: number[][] = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0))
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) dp[i][j] = a[i - 1] === b[j - 1] ? dp[i - 1][j - 1] + 1 : Math.max(dp[i - 1][j], dp[i][j - 1])
  return dp[a.length][b.length]
}

export { sequenceScore }

// ───────────────────────── answer ─────────────────────────

function find(pack: { items: PackItem[] }, itemId: string): PackItem {
  const item = pack.items.find((i) => i.id === itemId)
  if (!item) throw new Error(`Item not found: ${itemId}`)
  return item
}

export async function answer(packId: string, itemId: string, payload: AnswerPayload): Promise<GradeOutcome> {
  const pack = loadPack(packId)
  const item = find(pack, itemId)
  if (payload.type !== item.type) throw new Error(`Answer type "${payload.type}" does not match item type "${item.type}"`)

  const done = (score: number, gradedBy: GradeOutcome['gradedBy'], feedbackMd: string, extra: Partial<GradeOutcome> = {}, grade?: ReviewGrade, pass?: boolean): GradeOutcome => {
    const s = clamp01(score)
    const state = recordOutcome(packId, itemId, s, grade ? { grade } : undefined)
    return { itemId, score: s, pass: pass ?? s >= PASS, gradedBy, feedbackMd, state, ...extra }
  }

  switch (item.type) {
    case 'recall': {
      const p = payload as Extract<AnswerPayload, { type: 'recall' }>
      if (!(p.grade in GRADE_SCORE)) throw new Error('Unknown recall grade')
      return done(GRADE_SCORE[p.grade], 'self', item.answerMd, {}, p.grade, p.grade !== 'again')
    }
    case 'mcq': {
      const p = payload as Extract<AnswerPayload, { type: 'mcq' }>
      const r = mcqScore(item.correct, p.selected ?? [])
      const right = [...item.correct].sort((a, b) => a - b).map((i) => `${letter(i)}. ${item.choices[i] ?? ''}`).join('; ')
      const lead = r.exact ? 'Correct.' : r.score > 0 ? `Partly right (${r.correctPicked} of ${item.correct.length} correct choices${r.wrongPicked ? `, ${r.wrongPicked} wrong` : ''}).` : 'Not quite.'
      return done(r.score, 'auto', `${lead}\n\n**Right ${item.correct.length === 1 ? 'choice' : 'choices'}:** ${right}\n\n${item.explainMd}`.trim())
    }
    case 'sequence': {
      const p = payload as Extract<AnswerPayload, { type: 'sequence' }>
      const n = item.steps.length
      if (!isPermutation(p.order, n)) throw new Error(`Sequence answer must be a permutation of 0..${n - 1}`)
      const score = sequenceScore(n, p.order)
      const correct = item.steps.map((s, i) => `${i + 1}. ${s}`).join('\n')
      const lead = score === 1 ? 'Correct order.' : `${Math.round(score * n)} of ${n} steps are in a correct relative order.`
      return done(score, 'auto', `${lead}\n\n**Correct order:**\n${correct}\n\n${item.explainMd}`.trim())
    }
    case 'sql': {
      const p = payload as Extract<AnswerPayload, { type: 'sql' }>
      try {
        const r = await gradeSql(item.id, p.sql)
        return done(r.pass ? 1 : 0, 'auto', r.pass ? `${r.message}\n\n${item.explainMd}`.trim() : r.message)
      } catch (e) {
        return needsSelfCheck(packId, itemId, `The SQL could not be graded: ${e instanceof Error ? e.message : String(e)}`)
      }
    }
    case 'instrument': {
      const p = payload as Extract<AnswerPayload, { type: 'instrument' }>
      if (p.instrument !== item.instrument) throw new Error(`Answer is for the "${p.instrument}" instrument but the item uses "${item.instrument}"`)
      if (p.selfScore !== undefined && (typeof p.selfScore !== 'number' || !Number.isFinite(p.selfScore))) throw new Error('selfScore must be a number')
      const ctx = { pack, llm: getLlm(), packId, selfScore: p.selfScore }
      let core
      if (isCustomInstrumentId(item.instrument)) {
        const inst = pack.customInstruments.find((c) => c.id === item.instrument)
        if (!inst) return needsSelfCheck(packId, itemId, `This item uses the custom tool ${item.instrument}, which is not in the pack`, 'This item cannot be graded.')
        core = await gradeCustom(inst, item, p.submission, ctx)
      } else {
        const inst = getInstrument(item.instrument)
        if (!inst) return needsSelfCheck(packId, itemId, `This item needs the "${item.instrument}" instrument, which this version of the app does not have`, 'This item cannot be graded here.')
        core = await inst.grade(item, p.submission, ctx)
      }
      if (core.error) return needsSelfCheck(packId, itemId, core.error, core.feedbackMd)
      return done(core.score, core.gradedBy, core.feedbackMd, { ...(core.points ? { points: core.points } : {}), ...(core.detail !== undefined ? { detail: core.detail } : {}) }, undefined, core.pass)
    }
    case 'explain':
    case 'diagnose': {
      const p = payload as Extract<AnswerPayload, { type: 'explain' | 'diagnose' }>
      if (typeof p.selfScore === 'number') {
        return done(p.selfScore, 'self', `**Model answer**\n\n${item.modelAnswerMd}`)
      }
      const g = await gradeOpenAnswer(item, p.text ?? '')
      if (g.error) return needsSelfCheck(packId, itemId, g.error)
      return done(g.score, 'ai', g.feedbackMd, { points: g.points, followUp: g.followUp })
    }
  }
}

/** An unrecorded outcome that tells the UI to fall back to self-check. */
function needsSelfCheck(packId: string, itemId: string, error: string, feedbackMd = 'Check your answer yourself against the model answer and rubric.'): GradeOutcome {
  let state: ItemState
  try {
    state = loadProgress(packId).items[itemId] ?? initialState(itemId)
  } catch {
    state = initialState(itemId)
  }
  return { itemId, score: 0, pass: false, gradedBy: 'self', feedbackMd, state, error }
}
