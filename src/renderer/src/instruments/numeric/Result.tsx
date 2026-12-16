import type { NumericDetail } from '../../../../shared/numeric'
import { formatNumber } from '../../../../shared/numeric'
import { GenericResult } from '../../components/items/InstrumentResult'
import type { ResultProps } from '../registry'

/** Your number beside the expected one, then the shared feedback (which holds the worked solution). */
export function NumericResult({ item, outcome }: ResultProps): JSX.Element {
  const d = outcome.detail as NumericDetail | undefined
  return (
    <GenericResult
      item={item}
      outcome={outcome}
      summary={d ? `${d.ok ? 'Within tolerance' : 'Outside tolerance'}${!d.ok && d.allowed > 0 ? ` (allowed ±${formatNumber(d.allowed)})` : ''}` : undefined}
      before={
        d ? (
          <div className="in-num-cmp" aria-label="Your answer and the expected answer">
            <div className={`in-num-cell ${d.ok ? 'is-ok' : 'is-bad'}`}><small>Your answer</small><b>{formatNumber(d.value)}</b>{d.unit && <span>{d.unit}</span>}</div>
            <div className="in-num-cell"><small>Expected</small><b>{formatNumber(d.expected)}</b>{d.unit && <span>{d.unit}</span>}</div>
            <div className="in-num-cell"><small>Allowed difference</small><b>±{formatNumber(d.allowed)}</b>{d.unit && <span>{d.unit}</span>}</div>
          </div>
        ) : null
      }
    />
  )
}
