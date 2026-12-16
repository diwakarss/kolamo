// Grading for custom (sealed-frame) instruments. The frame reports { submission, score?, summary }; how that becomes a
// score depends on the instrument's declared grading mode.
import type { CustomInstrument, InstrumentItem } from '../../shared/pack'
import { jsonSize } from '../../shared/instruments'
import { judgeWithRubric, referenceMd, SELF_CHECK_MESSAGE } from './judge'
import type { GradeCore, GradeCtx } from './registry'

const clamp01 = (n: number): number => (Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0)

export interface CustomSubmission { submission: unknown; score?: number; summary: string }

/** Strictly parses what the renderer sends for a custom instrument. Throws for anything malformed. */
export function parseCustomSubmission(raw: unknown): CustomSubmission {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('A custom instrument submission must be an object')
  const r = raw as Record<string, unknown>
  if (typeof r.summary !== 'string') throw new Error('A custom instrument submission needs a text summary')
  if (r.score !== undefined && (typeof r.score !== 'number' || !Number.isFinite(r.score))) throw new Error('The score must be a number')
  if (jsonSize(r.submission ?? null) === null) throw new Error('The submission must be plain JSON')
  return { submission: r.submission ?? null, ...(r.score !== undefined ? { score: r.score as number } : {}), summary: r.summary.slice(0, 20_000) }
}

export async function gradeCustom(inst: CustomInstrument, item: InstrumentItem, rawSubmission: unknown, ctx: GradeCtx): Promise<GradeCore> {
  const sub = parseCustomSubmission(rawSubmission)
  switch (inst.grading) {
    case 'computed': {
      if (typeof sub.score !== 'number') throw new Error(`"${inst.title}" must report a score between 0 and 1 when it finishes`)
      const score = clamp01(sub.score)
      const parts = [`The tool scored this **${Math.round(score * 100)}%**.`]
      if (sub.summary.trim()) parts.push(sub.summary.trim())
      const ref = referenceMd(item)
      if (ref) parts.push(ref)
      return { score, gradedBy: 'auto', feedbackMd: parts.join('\n\n'), detail: { summary: sub.summary, reported: sub.score } }
    }
    case 'judged':
      return judgeWithRubric(item, sub.summary, ctx)
    case 'self': {
      if (typeof ctx.selfScore === 'number') return { score: clamp01(ctx.selfScore), gradedBy: 'self', feedbackMd: referenceMd(item) || 'Self-assessed.' }
      return { score: 0, gradedBy: 'self', feedbackMd: SELF_CHECK_MESSAGE, error: 'Rate your own result' }
    }
  }
}
