import { lazy } from 'react'
import type { ProcedureConfig } from '../../../../shared/instruments'
import { gradeProcedure, parseProcedureSubmission, validateProcedureConfig } from '../../../../shared/procedure'
import type { RendererInstrument } from '../registry'

export const procedure: RendererInstrument = {
  id: 'procedure',
  title: 'Step-by-step procedure',
  icon: 'Hammer',
  Runner: lazy(() => import('./Runner').then((m) => ({ default: m.ProcedureRunner }))),
  Result: lazy(() => import('./Result').then((m) => ({ default: m.ProcedureResult }))),
  Embed: lazy(() => import('./Embed').then((m) => ({ default: m.ProcedureEmbed }))),
  Editor: lazy(() => import('./Editor').then((m) => ({ default: m.ProcedureEditor }))),
  defaultConfig: (): ProcedureConfig => ({ title: 'New procedure', scalable: true, ingredients: [{ name: 'Flour', qty: 500, unit: 'g', base: true }], steps: [{ text: 'First step', checkpoint: '' }] }),
  checkConfig: (config) => validateProcedureConfig(config, 'config').issues,
  mockGrade(item, submission, selfScore) {
    const cfg = validateProcedureConfig(item.config, item.id).ok
    if (!cfg) throw new Error('This procedure item has an invalid configuration')
    const g = gradeProcedure(cfg, parseProcedureSubmission(submission, cfg.steps.length), item.rubric, selfScore)
    return { score: g.score, feedbackMd: g.feedbackMd, detail: g.detail, gradedBy: 'self' }
  },
  sampleSubmission: (item) => {
    const n = (item.config as ProcedureConfig).steps.length
    return { scale: 1, completedSteps: Array.from({ length: n }, (_, i) => i), notes: 'Went well.', durationSeconds: 3600 }
  }
}
