import { useState } from 'react'
import { Check, Copy, Loader2 } from 'lucide-react'
import type { QueryResult } from '../../../shared/ipc'
import { cellText, copyText, toCsv } from '../lib/format'

const MAX_ROWS = 500

function OneResult(props: { r: QueryResult; title: string; tall?: boolean }): JSX.Element {
  const { r, title, tall } = props
  const [copied, setCopied] = useState(false)
  const copy = async (): Promise<void> => {
    if (await copyText(toCsv(r))) {
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    }
  }
  const shown = r.rows.length > MAX_ROWS ? r.rows.slice(0, MAX_ROWS) : r.rows
  return (
    <section className="result" aria-label={title}>
      <div className="result-head">
        <span className="title">{title}</span>
        {!r.error && (
          <span>
            {r.rowCount} row{r.rowCount === 1 ? '' : 's'}
          </span>
        )}
        <span>{Math.round(r.durationMs)} ms</span>
        {!r.error && r.columns.length > 0 && (
          <button className="btn ghost sm" onClick={() => void copy()} title="Copy result as CSV">
            {copied ? <Check size={13} /> : <Copy size={13} />} {copied ? 'Copied' : 'Copy CSV'}
          </button>
        )}
      </div>
      {r.error ? (
        <pre className="error-panel" role="alert">
          {r.error}
        </pre>
      ) : r.columns.length === 0 ? (
        <div className="result-empty">Statement completed. No result set returned.</div>
      ) : (
        <>
          <div className={'grid-wrap' + (tall ? ' tall' : '')} tabIndex={0}>
            <table className="grid">
              <thead>
                <tr>
                  {r.columns.map((c, i) => (
                    <th key={i}>{c}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {shown.map((row, ri) => (
                  <tr key={ri}>
                    {row.map((v, ci) => (
                      <td key={ci} className={typeof v === 'number' ? 'num' : undefined} title={cellText(v)}>
                        {v === null || v === undefined ? <span className="null">NULL</span> : cellText(v)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {r.rows.length === 0 && <div className="result-empty">0 rows.</div>}
          {r.rows.length > MAX_ROWS && (
            <div className="result-empty">
              Showing the first {MAX_ROWS} of {r.rows.length} rows (Copy CSV exports all of them).
            </div>
          )}
        </>
      )}
    </section>
  )
}

// Stacked result sets, each with sticky header, row count, duration, CSV copy.
export function ResultGrid(props: {
  results: QueryResult[] | null
  busy?: boolean
  failure?: string | null
  title?: string
  tall?: boolean
  emptyHint?: string
}): JSX.Element | null {
  const { results, busy, failure, title, tall, emptyHint } = props
  return (
    <div className="results" aria-live="polite">
      {busy && (
        <div className="state-row">
          <Loader2 size={15} className="spin" /> Running…
        </div>
      )}
      {failure && (
        <pre className="error-panel" role="alert">
          {failure}
        </pre>
      )}
      {results &&
        results.map((r, i) => (
          <OneResult
            key={i}
            r={r}
            tall={tall}
            title={title ?? (results.length > 1 ? `Result ${i + 1} of ${results.length}` : 'Result')}
          />
        ))}
      {!busy && !failure && !results && emptyHint && <div className="hint-text">{emptyHint}</div>}
    </div>
  )
}
