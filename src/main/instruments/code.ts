// The `code` instrument (main process half): validates item configs and grades submissions.
//
// The learner's code is executed in the RENDERER (Web Worker / Pyodide), never here and never with Node access. This module
// receives `{ source, results }`, where `results` are the pass/fail flags the renderer computed. Main cannot re-run the code,
// so those flags are TRUSTED. That is a deliberate choice for a local, single-user study app: the only person who could forge
// a result is the learner on their own machine, and the only thing they could cheat is their own progress. What main
// enforces (see src/shared/code.ts): the score is passed / ALL tests in the item config, a missing result counts as a
// failure, result names must match the config's test names exactly, and malformed or oversized submissions are rejected.
import type { InstrumentItem } from '../../shared/pack'
import { INSTRUMENT_INFO } from '../../shared/instruments'
import { CODE_PROMPT_GUIDE, gradeCode, validateCodeConfig } from '../../shared/code'
import { referenceMd } from './judge'
import type { GradeCore, MainInstrument } from './registry'

async function grade(item: InstrumentItem, submission: unknown): Promise<GradeCore> {
  const cfg = validateCodeConfig(item.config, item.id).ok
  if (!cfg) throw new Error('This code item has an invalid configuration')
  const g = gradeCode(cfg, submission, referenceMd(item)) // throws for a malformed submission
  // A code exercise passes only when EVERY test passes: "Passed" next to a failing test would be wrong. The score (tests passed / all tests) still feeds mastery.
  return { score: g.score, pass: g.allPassed, gradedBy: 'auto', feedbackMd: g.feedbackMd, detail: g.detail }
}

export const code: MainInstrument = {
  id: 'code',
  info: INSTRUMENT_INFO.code,
  promptGuide: CODE_PROMPT_GUIDE,
  validateConfig: validateCodeConfig,
  grade
}
