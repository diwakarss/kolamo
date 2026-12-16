// Renderer half of the canvas instrument. Components are lazy; the pure code is in src/shared/canvas.ts.
import { lazy } from 'react'
import type { CanvasConfig } from '../../../../shared/instruments'
import { gradeCanvasStrokes, selfTestCanvas, validateCanvasConfig } from '../../../../shared/canvas'
import type { RendererInstrument } from '../registry'
import './canvas.css'

export const canvas: RendererInstrument = {
  id: 'canvas',
  title: 'Drawing on a grid',
  icon: 'PenTool',
  Runner: lazy(() => import('./Runner').then((m) => ({ default: m.CanvasRunner }))),
  Result: lazy(() => import('./Result').then((m) => ({ default: m.CanvasResult }))),
  Embed: lazy(() => import('./Embed').then((m) => ({ default: m.CanvasEmbed }))),
  Editor: lazy(() => import('./Editor').then((m) => ({ default: m.CanvasEditor }))),
  defaultConfig: (): CanvasConfig => ({ grid: { kind: 'square', rows: [3, 3, 3] }, task: 'trace', snap: 'dots' }),
  checkConfig: (config) => validateCanvasConfig(config, 'config').issues,
  async authoringCheck(config) {
    const cfg = validateCanvasConfig(config, 'config').ok
    if (!cfg) return []
    return selfTestCanvas(cfg).checks.filter((c) => !c.ok).map((c) => c.text)
  },
  mockGrade(item, submission, selfScore) {
    const cfg = validateCanvasConfig(item.config, item.id).ok
    const strokes = (submission as { strokes?: unknown } | null)?.strokes
    if (!cfg || !Array.isArray(strokes)) throw new Error('A canvas answer needs a list of strokes')
    if (cfg.task === 'free') {
      const score = typeof selfScore === 'number' ? selfScore : 0.8
      return { score, gradedBy: 'self', feedbackMd: 'Preview: in the app, a free drawing is judged against the rubric from a picture by the AI engine, or rated by you.', detail: { task: 'free', strokes } }
    }
    const g = gradeCanvasStrokes(cfg, strokes as CanvasConfig['given'] & object)
    return { score: g.score, pass: g.pass, feedbackMd: g.feedbackMd, detail: g.detail, gradedBy: 'auto' }
  },
  sampleSubmission: (item) => {
    const cfg = item.config as CanvasConfig
    const ref = cfg.reference ?? []
    // a learner's strokes: the reference minus what is already given (complete tasks)
    if (cfg.task === 'complete' && cfg.given?.length) {
      const key = (s: { points: unknown }): string => JSON.stringify(s.points)
      const given = new Set(cfg.given.map(key))
      return { strokes: ref.filter((s) => !given.has(key(s))) }
    }
    return { strokes: ref }
  }
}
