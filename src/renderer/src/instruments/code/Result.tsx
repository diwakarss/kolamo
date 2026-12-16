import { Check, Lock, X } from 'lucide-react'
import type { CodeDetail } from '../../../../shared/code'
import { GenericResult } from '../../components/items/InstrumentResult'
import { CodeBlock } from '../../ui'
import type { ResultProps } from '../registry'
import './code.css'

/** Per-test results (hidden tests show pass or fail only) and, folded away, your code beside the reference solution. */
export function CodeResult({ item, outcome }: ResultProps): JSX.Element {
  const d = outcome.detail as CodeDetail | undefined
  // The feedback text carries a results table and a headline; this view draws the results itself, so only the rest is shown.
  const rest = outcome.feedbackMd.split('\n').filter((l) => !l.startsWith('|') && !/^\*\*(All \d+ tests pass|\d+ of \d+ tests pass)\.\*\*$/.test(l)).join('\n').replace(/\n{3,}/g, '\n\n').trim()
  return (
    <GenericResult
      item={item}
      outcome={d ? { ...outcome, feedbackMd: rest } : outcome}
      summary={d ? `${d.passed} of ${d.total} tests pass` : undefined}
      before={
        d ? (
          <ul className="in-code-res" aria-label="Test results">
            {d.tests.map((t) => (
              <li key={t.name} className={t.pass ? 'is-pass' : 'is-fail'}>
                <span className="in-code-test-icon" aria-hidden="true">{t.pass ? <Check size={15} /> : <X size={15} />}</span>
                <span>{t.name}</span>
                {t.hidden && <span className="in-code-test-tag"><Lock size={9} /> hidden</span>}
                <small>{t.pass ? 'Passed' : 'Failed'}</small>
              </li>
            ))}
          </ul>
        ) : null
      }
      after={
        d ? (
          <details className="ir-details">
            <summary>Compare with the solution</summary>
            <div className="ir-details-body in-code-cmp">
              <div><h4>Your code</h4><CodeBlock code={d.source || '(empty)'} language={d.language} maxHeight={360} /></div>
              <div><h4>Reference solution</h4><CodeBlock code={d.solution} language={d.language} maxHeight={360} /></div>
            </div>
          </details>
        ) : null
      }
    />
  )
}
