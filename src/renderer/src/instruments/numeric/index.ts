// REFERENCE INSTRUMENT (renderer half). Copy this folder's shape for a new instrument; see docs/ADDING-AN-INSTRUMENT.md.
import { lazy } from 'react'
import type { NumericConfig } from '../../../../shared/instruments'
import { gradeNumeric, validateNumericConfig } from '../../../../shared/numeric'
import type { RendererInstrument } from '../registry'

export const numeric: RendererInstrument = {
  id: 'numeric',
  title: 'Numeric answer',
  icon: 'Calculator',
  Runner: lazy(() => import('./Runner').then((m) => ({ default: m.NumericRunner }))),
  Result: lazy(() => import('./Result').then((m) => ({ default: m.NumericResult }))),
  Embed: lazy(() => import('./Embed').then((m) => ({ default: m.NumericEmbed }))),
  Editor: lazy(() => import('./Editor').then((m) => ({ default: m.NumericEditor }))),
  defaultConfig: (): NumericConfig => ({ answer: 0, tolerance: { rel: 0.01 }, workedSolutionMd: '' }),
  quick: true,
  checkConfig: (config) => validateNumericConfig(config, 'config').issues,
  mockGrade(item, submission) {
    const cfg = validateNumericConfig(item.config, item.id).ok
    const value = (submission as { value?: unknown } | null)?.value
    if (!cfg || typeof value !== 'number' || !Number.isFinite(value)) throw new Error('A numeric answer needs a finite number')
    const g = gradeNumeric(cfg, value)
    return { score: g.score, feedbackMd: g.feedbackMd, detail: g.detail, gradedBy: 'auto' }
  },
  sampleSubmission: (item) => ({ value: (item.config as NumericConfig).answer })
}
