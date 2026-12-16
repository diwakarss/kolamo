// REFERENCE INSTRUMENT: numeric answer, graded by the machine. Copy this file's shape for a new instrument.
// The pure code (validation, tolerance check, feedback) is in src/shared/numeric.ts because the renderer and the
// browser mock need it too. Docs: docs/ADDING-AN-INSTRUMENT.md.
import type { InstrumentItem } from '../../shared/pack'
import { INSTRUMENT_INFO } from '../../shared/instruments'
import { gradeNumeric, validateNumericConfig } from '../../shared/numeric'
import { referenceMd } from './judge'
import type { GradeCore, MainInstrument } from './registry'

const isRec = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

async function grade(item: InstrumentItem, submission: unknown): Promise<GradeCore> {
  const cfg = validateNumericConfig(item.config, item.id).ok
  if (!cfg) throw new Error('This numeric item has an invalid configuration')
  const raw = isRec(submission) ? submission.value : undefined
  const value = typeof raw === 'number' ? raw : typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : NaN
  if (!Number.isFinite(value)) throw new Error('A numeric answer needs a finite number')
  const g = gradeNumeric(cfg, value)
  const ref = referenceMd(item)
  return { score: g.score, gradedBy: 'auto', feedbackMd: ref ? `${g.feedbackMd}\n\n${ref}` : g.feedbackMd, detail: g.detail }
}

export const numeric: MainInstrument = {
  id: 'numeric',
  info: INSTRUMENT_INFO.numeric,
  promptGuide: `Instrument "numeric": the learner works out one number and types it in. The machine checks it.
config: { "answer": number, "tolerance": { "abs"?: number, "rel"?: number }, "unit"?: string, "workedSolutionMd": string }
- "answer" is the exact correct value. The answer is accepted when |value - answer| <= max(abs, rel * |answer|). Use "rel" (for example 0.02) for estimates and "abs" for small exact quantities; if the answer is 0 use "abs".
- "unit" is shown next to the input (for example "g", "%", "ms"). The learner types only the number.
- "workedSolutionMd" shows the working step by step, with the numbers. It must reach exactly "answer".
- The question in "promptMd" must give every number needed and say which unit the answer is in. Check the arithmetic twice.
Example item:
{"type":"instrument","instrument":"numeric","title":"Hydration of a 65% dough","difficulty":"basic","tags":["baking"],"promptMd":"A dough uses 1000 g of flour at 65% hydration. How many grams of water?","config":{"answer":650,"tolerance":{"abs":5},"unit":"g","workedSolutionMd":"Hydration is water divided by flour, so water = 0.65 x 1000 g = 650 g."}}`,
  validateConfig: validateNumericConfig,
  grade
}
