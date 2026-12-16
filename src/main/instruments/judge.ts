// Shared judge for instruments whose evidence is text (and optionally images): grade against item.rubric with the AI
// engine, else use the learner's self-score, else ask for a self-check.
import type { InstrumentItem, PointVerdict } from '../../shared/pack'
import { gradeRubric, rubricBlock, type RubricSpec } from '../study/rubric'
import type { EngineImage } from '../study/llm'
import type { GradeCore, GradeCtx } from './registry'

const clamp01 = (n: number): number => (Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0)

export const SELF_CHECK_MESSAGE = 'Check your work yourself against the rubric.'

/** Model answer / explanation as feedback markdown for self-assessed outcomes. */
export function referenceMd(item: InstrumentItem): string {
  const parts: string[] = []
  if (item.modelAnswerMd?.trim()) parts.push(`**Model answer**\n\n${item.modelAnswerMd.trim()}`)
  if (item.explainMd?.trim()) parts.push(item.explainMd.trim())
  return parts.join('\n\n')
}

/**
 * summaryText: a plain-text description of what the learner did (notes, a table of results, the custom widget's summary).
 * images: optional photos or drawings; when given, the engine must support images or the call falls back to self-check.
 * Order: selfScore (the learner already scored themselves) -> AI judge -> `error` result meaning "ask for a self-check".
 */
export async function judgeWithRubric(item: InstrumentItem, summaryText: string, ctx: GradeCtx, images?: EngineImage[]): Promise<GradeCore> {
  if (typeof ctx.selfScore === 'number') {
    return { score: clamp01(ctx.selfScore), gradedBy: 'self', feedbackMd: referenceMd(item) || 'Self-assessed against the rubric.' }
  }
  const rubric = item.rubric ?? []
  const needCheck = (error: string): GradeCore => ({ score: 0, gradedBy: 'self', feedbackMd: SELF_CHECK_MESSAGE, error })
  if (rubric.length === 0) return needCheck('This item has no rubric to judge against')
  const spec: RubricSpec = {
    head: [`TASK:\n${item.promptMd}`, rubricBlock('RUBRIC', rubric)],
    rubric,
    modelAnswerMd: item.modelAnswerMd,
    answerLabel: "LEARNER'S WORK",
    systemExtra: `The learner's work is described by a summary${images?.length ? ' and attached images' : ''}; it may be a record of a physical or practical task, not an essay. Judge what it shows against each rubric point; if the evidence does not show a point, mark it missed.`
  }
  const g = await gradeRubric(spec, summaryText.trim() || '(no description given)', { images })
  if (g.error) return needCheck(g.error)
  const points: PointVerdict[] | undefined = g.points
  return { score: g.score, feedbackMd: g.feedbackMd, points, gradedBy: 'ai' }
}
