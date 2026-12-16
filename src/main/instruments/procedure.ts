// Procedure instrument: a recipe or any stepwise physical task. Graded by completion, blended with the learner's own
// rubric self-check (0.4 completion + 0.6 rubric). Every graded run is appended to the pack's practice log.
// Pure code: src/shared/procedure.ts. Docs: docs/INSTRUMENTS.md.
import type { InstrumentItem } from '../../shared/pack'
import { INSTRUMENT_INFO } from '../../shared/instruments'
import { PROCEDURE_PROMPT_EXAMPLE, formatDuration, gradeProcedure, parseProcedureSubmission, scaleLabel, validateProcedureConfig } from '../../shared/procedure'
import { appendPracticeEntry } from '../study/practice'
import { referenceMd } from './judge'
import type { GradeCore, GradeCtx, MainInstrument } from './registry'

async function grade(item: InstrumentItem, submission: unknown, ctx: GradeCtx): Promise<GradeCore> {
  const cfg = validateProcedureConfig(item.config, item.id).ok
  if (!cfg) throw new Error('This procedure item has an invalid configuration')
  const sub = parseProcedureSubmission(submission, cfg.steps.length)
  const g = gradeProcedure(cfg, sub, item.rubric, ctx.selfScore)
  const ref = referenceMd(item)
  const feedbackMd = ref ? `${g.feedbackMd}\n\n${ref}` : g.feedbackMd
  const head = `${cfg.title}${sub.scale !== 1 ? ` (${scaleLabel(sub.scale)})` : ''}: ${g.detail.completed} of ${g.detail.total} steps${sub.durationSeconds > 0 ? `, ${formatDuration(sub.durationSeconds)}` : ''}.`
  appendPracticeEntry(ctx.packId, { itemId: item.id, photoIds: [], notes: sub.notes.trim() ? `${head}\n${sub.notes.trim()}` : head, score: g.score, feedbackMd: g.feedbackMd })
  return { score: g.score, feedbackMd, gradedBy: 'self', detail: g.detail }
}

export const procedure: MainInstrument = {
  id: 'procedure',
  info: INSTRUMENT_INFO.procedure,
  promptGuide: `Instrument "procedure": a recipe or any stepwise physical task the learner carries out for real, with a quantity scaler, a step checklist and timers. Graded by completion, blended with the learner's own self-check against the item's rubric.
config: { "title": string, "yield"?: { "amount": number, "unit": string }, "scalable"?: boolean,
  "ingredients"?: [{ "name": string, "qty": number > 0, "unit": string (g, kg, ml, l, tsp, tbsp, cup, or "" for a count), "base"?: true (the flour: marks the 100% of baker's percentages), "bakersPct"?: number, "note"?: string }],
  "steps": [{ "text": string, "timerSeconds"?: integer 1..86400, "checkpoint"?: string, "passive"?: true (waiting, such as rising or baking) }] }
Rules:
- Use real quantities with units, in grams for dry goods and flour, and realistic timings. Do not invent folklore or precise claims you cannot support; where it depends, give a range in the step text and describe the visual checkpoint.
- Add a "checkpoint" to every step where judgement matters: what "done" looks, feels or sounds like.
- Add a short safety note in the step text where it matters (hot oven, hot oil, raw meat, sharp tools, food that must reach a safe temperature).
- Put a timer only on steps that wait or run on the clock. Mark waiting steps "passive".
- The item needs a "rubric" of 2-4 points the learner checks about their result (colour, texture, shape), each judgeable by looking.
- "promptMd" says what to make and how to use the scaler.
Example item:
${JSON.stringify(PROCEDURE_PROMPT_EXAMPLE)}`,
  validateConfig: validateProcedureConfig,
  grade
}
