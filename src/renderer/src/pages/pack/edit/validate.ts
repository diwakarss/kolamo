import type { CustomInstrument, Difficulty, PackItem, PackLesson, PackModule } from '../../../../../shared/pack'
import { INSTRUMENT_INFO, isCustomInstrumentId, isNativeInstrumentId } from '../../../../../shared/instruments'
import '../../../instruments/index'
import { getInstrument } from '../../../instruments/registry'
import { isHttpUrl } from '../../studio/common'

/** Field key -> message. Keys: 'title', 'promptMd', 'choice.2', 'rubric.0.weight', ... */
export type Errors = Record<string, string>
export interface Checked { errors: Errors; warnings: string[] }

export const DIFFICULTIES: Difficulty[] = ['basic', 'intermediate', 'advanced', 'expert']

export function checkLesson(l: PackLesson, modules: PackModule[]): Checked {
  const errors: Errors = {}
  const warnings: string[] = []
  if (!l.title.trim()) errors.title = 'Give the lesson a title.'
  if (!modules.some((m) => m.id === l.moduleId)) errors.moduleId = 'Choose a module for this lesson.'
  if (!Number.isFinite(l.minutes) || l.minutes < 1) errors.minutes = 'Reading time must be at least 1 minute.'
  if (!l.bodyMd.trim()) errors.bodyMd = 'The lesson body is empty.'
  const kp = l.keyPoints.filter((k) => k.trim())
  if (kp.length < 3 || kp.length > 6) warnings.push(`A lesson has 3 to 6 key points (this one has ${kp.length}).`)
  l.sources.forEach((s, i) => {
    if (!s.title.trim()) errors[`source.${i}.title`] = 'Name the source.'
    if (!isHttpUrl(s.url)) errors[`source.${i}.url`] = 'Use a full address starting with http:// or https://.'
  })
  if (l.sources.length === 0) warnings.push('This lesson has no sources, so it shows an "Unsourced" label.')
  return { errors, warnings }
}

export function checkItem(it: PackItem, modules: PackModule[], lessonIds: string[], customs: CustomInstrument[] = []): Checked {
  const errors: Errors = {}
  const warnings: string[] = []
  if (!it.title.trim()) errors.title = 'Give the item a short title (it labels it in lists).'
  if (!modules.some((m) => m.id === it.moduleId)) errors.moduleId = 'Choose a module for this item.'
  if (it.lessonId && !lessonIds.includes(it.lessonId)) errors.lessonId = 'That lesson no longer exists.'
  const need = (k: string, v: string, msg: string): void => {
    if (!v.trim()) errors[k] = msg
  }
  switch (it.type) {
    case 'recall':
      need('promptMd', it.promptMd, 'Write the question side of the card.')
      need('answerMd', it.answerMd, 'Write the answer side of the card.')
      break
    case 'mcq': {
      need('promptMd', it.promptMd, 'Write the question.')
      if (it.choices.length < 2) errors.choices = 'A multiple choice question needs at least 2 choices.'
      it.choices.forEach((c, i) => {
        if (!c.trim()) errors[`choice.${i}`] = 'Empty choice.'
      })
      if (it.correct.length === 0) errors.correct = 'Mark at least one choice as correct.'
      if (it.correct.some((i) => i >= it.choices.length)) errors.correct = 'A correct answer points at a choice that no longer exists.'
      if (!it.explainMd.trim()) warnings.push('Add an explanation so a wrong answer teaches something.')
      break
    }
    case 'explain':
      need('promptMd', it.promptMd, 'Write the question.')
      rubric(it.rubric, 'rubric', errors)
      if (it.rubric.length && (it.rubric.length < 3 || it.rubric.length > 7)) warnings.push('Rubrics work best with 3 to 7 points.')
      need('modelAnswerMd', it.modelAnswerMd, 'Write a model answer (shown after the learner answers).')
      break
    case 'diagnose':
      if (!it.artifact.text.trim()) errors['artifact.text'] = 'Paste the log, error, ticket or code the learner will read.'
      need('questionMd', it.questionMd, 'Write what the learner is asked.')
      rubric(it.expectedFindings, 'findings', errors)
      need('modelAnswerMd', it.modelAnswerMd, 'Write a model diagnosis.')
      break
    case 'sequence':
      need('promptMd', it.promptMd, 'Write what the learner is ordering.')
      if (it.steps.length < 2) errors.steps = 'Add at least 2 steps.'
      it.steps.forEach((s, i) => {
        if (!s.trim()) errors[`step.${i}`] = 'Empty step.'
      })
      break
    case 'sql':
      break
    case 'instrument': {
      need('promptMd', it.promptMd, 'Write what the learner must do.')
      if (!it.instrument) errors.instrument = 'Choose a tool.'
      if (!it.config || typeof it.config !== 'object' || Array.isArray(it.config)) errors.config = 'The configuration must be a JSON object.'
      else {
        const first = getInstrument(it.instrument)?.checkConfig?.(it.config)
        const bad = first?.find((i) => i.severity === 'error')
        if (bad) errors.config = bad.message
        first?.filter((i) => i.severity === 'warning').forEach((i) => warnings.push(i.message))
      }
      const grading = isCustomInstrumentId(it.instrument) ? customs.find((c) => c.id === it.instrument)?.grading : isNativeInstrumentId(it.instrument) ? INSTRUMENT_INFO[it.instrument].grading : undefined
      if (grading === 'judged' || (it.rubric && it.rubric.length > 0)) rubric(it.rubric ?? [], 'rubric', errors)
      if (grading === 'self' && !(it.rubric && it.rubric.length)) warnings.push('Without a rubric the learner rates themselves with a single choice.')
      break
    }
  }
  return { errors, warnings }
}

function rubric(rows: { point: string; weight: number }[], key: string, errors: Errors): void {
  if (rows.length === 0) errors[key] = 'Add at least one point.'
  rows.forEach((r, i) => {
    if (!r.point.trim()) errors[`${key}.${i}.point`] = 'Say what a good answer covers.'
    if (!(r.weight > 0)) errors[`${key}.${i}.weight`] = 'Weight must be above 0.'
  })
}
