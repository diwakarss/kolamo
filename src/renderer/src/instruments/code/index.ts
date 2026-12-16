// Renderer half of the code instrument. Keep this file tiny: the editor (CodeMirror) and the Pyodide host are only
// imported from the lazy components, so none of it reaches the main bundle.
import { lazy } from 'react'
import { gradeCode, validateCodeConfig } from '../../../../shared/code'
import type { CodeConfig } from '../../../../shared/instruments'
import type { RendererInstrument } from '../registry'

export const code: RendererInstrument = {
  id: 'code',
  title: 'Code exercise',
  icon: 'Code',
  Runner: lazy(() => import('./Runner').then((m) => ({ default: m.CodeRunner }))),
  Result: lazy(() => import('./Result').then((m) => ({ default: m.CodeResult }))),
  Embed: lazy(() => import('./Embed').then((m) => ({ default: m.CodeEmbed }))),
  Editor: lazy(() => import('./Editor').then((m) => ({ default: m.CodeEditorForm }))),
  defaultConfig: (): CodeConfig => ({
    language: 'python',
    starter: 'def add(a, b):\n    # return the sum of a and b\n    pass\n',
    solution: 'def add(a, b):\n    return a + b\n',
    entry: 'add',
    tests: [
      { name: 'small numbers', args: [2, 3], expected: 5 },
      { name: 'negative number', args: [-1, 1], expected: 0 },
      { name: 'large numbers', args: [1000000, 2000000], expected: 3000000, hidden: true }
    ]
  }),
  quick: false, // writing and running code takes time: never in "10 quick questions"
  checkConfig: (config) => validateCodeConfig(config, 'config').issues,
  async authoringCheck(config) {
    const cfg = validateCodeConfig(config, 'config').ok
    if (!cfg) return []
    const { checkSolution } = await import('./engine')
    return (await checkSolution(cfg)).filter((i) => i.severity === 'error').map((i) => i.message)
  },
  mockGrade(item, submission) {
    const cfg = validateCodeConfig(item.config, item.id).ok
    if (!cfg) throw new Error('This code item has an invalid configuration')
    const ref = [item.modelAnswerMd?.trim() ? `**Model answer**\n\n${item.modelAnswerMd.trim()}` : '', item.explainMd?.trim() ?? ''].filter(Boolean).join('\n\n')
    const g = gradeCode(cfg, submission, ref)
    return { score: g.score, pass: g.allPassed, feedbackMd: g.feedbackMd, detail: g.detail, gradedBy: 'auto' }
  },
  sampleSubmission: (item) => {
    const cfg = validateCodeConfig(item.config, item.id).ok
    return { source: cfg?.solution ?? '', results: (cfg?.tests ?? []).map((t) => ({ name: t.name, pass: true })) }
  }
}
