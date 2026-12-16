import { lazy } from 'react'
import type { PracticeLogConfig } from '../../../../shared/instruments'
import { selfVerdicts, softenUnseen, validatePracticeLogConfig } from '../../../../shared/practiceLog'
import type { PointVerdict } from '../../../../shared/pack'
import type { RendererInstrument } from '../registry'

const VALUE = { covered: 1, partial: 0.5, missed: 0 } as const

export const practiceLog: RendererInstrument = {
  id: 'practice-log',
  title: 'Practice log',
  icon: 'Camera',
  Runner: lazy(() => import('./Runner').then((m) => ({ default: m.PracticeLogRunner }))),
  Result: lazy(() => import('./Result').then((m) => ({ default: m.PracticeLogResult }))),
  Editor: lazy(() => import('./Editor').then((m) => ({ default: m.PracticeLogEditor }))),
  defaultConfig: (): PracticeLogConfig => ({ photo: 'required', guidanceMd: '' }),
  checkConfig: (config) => validatePracticeLogConfig(config, 'config').issues,
  mockGrade(item, submission, selfScore) {
    const cfg = validatePracticeLogConfig(item.config, item.id).ok
    if (!cfg) throw new Error('This practice-log item has an invalid configuration')
    const sub = (submission ?? {}) as { photoIds?: unknown; notes?: unknown; selfPoints?: unknown }
    const ids = Array.isArray(sub.photoIds) ? sub.photoIds : []
    const rubric = item.rubric ?? []
    if (!rubric.length) throw new Error('A practice-log item needs a rubric to be judged against')
    if (cfg.photo === 'required' && ids.length === 0) throw new Error('This task needs a photo of what you made. Add one and submit again.')
    const detail = { photoIds: ids, mode: typeof selfScore === 'number' ? 'self' : 'ai' }
    if (typeof selfScore === 'number') return { score: Math.max(0, Math.min(1, selfScore)), feedbackMd: item.modelAnswerMd ? `**Model answer**\n\n${item.modelAnswerMd}` : 'Self-assessed against the rubric.', points: selfVerdicts(rubric, sub.selfPoints), detail, gradedBy: 'self' }
    // Preview mode: a stand-in for the AI judge. Each point is "covered" when the notes share a word with it, else "partial: cannot tell".
    const STOP = new Set(['photo', 'notes', 'shows', 'which', 'about', 'there', 'their', 'visible'])
    const words = String(sub.notes ?? '').toLowerCase().split(/\W+/).filter((w) => w.length >= 5 && !STOP.has(w))
    const points: PointVerdict[] = rubric.map((r) => {
      const hit = words.some((w) => r.point.toLowerCase().includes(w))
      return hit ? { point: r.point, verdict: 'covered', note: 'Your note speaks to this, and the photo is consistent with it. (Preview mode: no real AI is looking.)' } : { point: r.point, verdict: 'partial', note: 'Cannot tell from the photo and notes alone. (Preview mode: no real AI is looking.)' }
    })
    const soft = softenUnseen(points).points
    const total = rubric.reduce((a, r) => a + (r.weight > 0 ? r.weight : 1), 0)
    const score = rubric.reduce((a, r, i) => a + (r.weight > 0 ? r.weight : 1) * VALUE[soft[i].verdict], 0) / total
    return { score, feedbackMd: 'Preview mode cannot look at photos; this is a stand-in verdict. In the app, the connected AI engine assesses what is visible and says plainly what it cannot tell.', points: soft, detail, gradedBy: 'ai' }
  },
  sampleSubmission: () => ({ photoIds: [], notes: 'Baked it; the crust browned evenly and the crumb looked open.' })
}
