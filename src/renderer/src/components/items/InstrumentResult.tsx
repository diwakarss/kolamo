import type { ReactNode } from 'react'
import type { GradeOutcome, InstrumentItem } from '../../../../shared/pack'
import { MarkdownView } from '../../ui'
import { PointList, ScoreRing } from './shared'

/** True when `haystack` already contains the start of `needle` (so it is not repeated). */
const includesStart = (haystack: string, needle: string): boolean => haystack.includes(needle.slice(0, 40))

/** The generic result of an instrument item: score, who graded it, feedback, rubric verdicts, model answer. Instruments wrap it to add a `before` block. */
export function GenericResult(props: { item: InstrumentItem; outcome: GradeOutcome; summary?: string; before?: ReactNode; after?: ReactNode }): JSX.Element {
  const { item, outcome, before, after } = props
  const points = outcome.points ?? []
  const by = outcome.gradedBy === 'self' ? 'Self-assessed' : outcome.gradedBy === 'ai' ? 'Graded by AI' : 'Auto-graded'
  const covered = points.filter((p) => p.verdict === 'covered').length
  const summary = props.summary ?? (points.length ? `${covered} of ${points.length} points covered` : undefined)
  const model = item.modelAnswerMd?.trim()
  const showModel = !!model && !includesStart(outcome.feedbackMd, model)
  return (
    <div className="ir-result in-result" role="status" aria-label="Result">
      <div className={`ir-result-head is-${outcome.pass ? 'ok' : 'danger'}`}>
        <ScoreRing score={outcome.score} size={76} stroke={6} />
        <div className="u-grow">
          <div className="ir-result-title">{outcome.pass ? 'Passed' : 'Not yet'} <span className="ir-result-by">{by}</span></div>
          <div className="t-small t-muted">{[summary, !outcome.pass ? 'pass mark is 70%' : ''].filter(Boolean).join(' · ')}</div>
        </div>
      </div>
      {before}
      {outcome.feedbackMd && <div className="ir-feedback"><MarkdownView source={outcome.feedbackMd} /></div>}
      {points.length > 0 && (
        <section aria-label="Rubric verdicts">
          <div className="ir-sec-head"><h3>Rubric</h3></div>
          <PointList points={points} />
        </section>
      )}
      {showModel && item.modelAnswerMd && (
        <details className="ir-details">
          <summary>Model answer</summary>
          <div className="ir-details-body"><MarkdownView source={item.modelAnswerMd} /></div>
        </details>
      )}
      {after}
    </div>
  )
}
