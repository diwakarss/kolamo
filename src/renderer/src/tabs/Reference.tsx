import { useEffect, useMemo, useState } from 'react'
import { Check, Copy, RefreshCw, Search } from 'lucide-react'
import type { CheatRow, SsgApi } from '../../../shared/ipc'
import { JoinDiagram, QueryOrderDiagram, SchemaDiagram, WindowDiagram } from '../components/diagrams'

const api = (): SsgApi => (window as unknown as { ssg: SsgApi }).ssg

const CSS = `
.rf-note{margin:12px 0 0;padding:10px 14px;border:1px solid var(--border);border-left:4px solid var(--warn);border-radius:8px;background:var(--panel);color:var(--text);font-size:14px;line-height:1.55}
.rf-pick{margin:10px 0 0;font-size:14px;color:var(--text)}
.rf-pick code,.rf-code{font-family:var(--mono)}
.rf-chips{display:flex;flex-wrap:wrap;gap:6px;margin:10px 0}
.rf-chip{font:inherit;font-size:12.5px;padding:4px 12px;border-radius:999px;border:1px solid var(--border);background:var(--panel);color:var(--text);cursor:pointer}
.rf-chip[aria-pressed="true"]{background:var(--accent-soft);border-color:var(--accent);font-weight:600}
.rf-chip:focus-visible,.rf-copy:focus-visible,.rf-retry:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.rf-filter{display:flex;align-items:center;gap:8px}
.rf-filter input{flex:1 1 auto;min-width:0}
.rf-scroll{overflow-x:auto}
.rf-table td,.rf-table th{vertical-align:top;text-align:left}
.rf-cell{display:flex;gap:8px;align-items:flex-start;justify-content:space-between}
.rf-code{white-space:pre-wrap;word-break:break-word;font-size:12.5px}
.rf-copy{flex:0 0 auto;display:inline-flex;align-items:center;gap:4px;font:inherit;font-size:11px;padding:2px 6px;border:1px solid var(--border);border-radius:6px;background:var(--panel);color:var(--muted);cursor:pointer}
.rf-copy:hover{color:var(--text);border-color:var(--accent)}
.rf-status{padding:12px 0;color:var(--muted);font-size:14px}
.rf-err{color:var(--err)}
.rf-retry{display:inline-flex;align-items:center;gap:6px;margin-left:10px;font:inherit;font-size:13px;padding:4px 10px;border:1px solid var(--border);border-radius:6px;background:var(--panel);color:var(--text);cursor:pointer}
.rf-list{margin:8px 0 0;padding:0;list-style:none;display:grid;gap:8px}
.rf-list li{display:flex;gap:10px;align-items:flex-start;line-height:1.5}
.rf-list svg{flex:0 0 auto;margin-top:3px;color:var(--ok)}
`

const TALK_TRACK: { head: string; detail: string }[] = [
  { head: 'Restate the question', detail: 'Say it back in your own words, including what one output row represents.' },
  { head: 'Name the tables and keys', detail: 'Say which tables you need and how they join: primary keys, foreign keys, and the grain of each table.' },
  { head: 'Say the join type and why', detail: 'INNER if unmatched rows are irrelevant, LEFT if you must keep every row on one side, anti-join for "never".' },
  { head: 'Filter, then aggregate', detail: 'WHERE trims rows first, GROUP BY collapses them, HAVING filters the groups.' },
  { head: 'Check NULLs and duplicates', detail: 'NULLs in joins, filters and aggregates; duplicate keys that fan out the row count.' },
  { head: 'Sanity-check row counts', detail: 'Compare counts before and after each join and against a quick independent total.' },
  { head: 'Explain how you would verify on production safely', detail: 'Read-only access, a limited window or TOP, run on a replica or off-peak, look at the plan, and never test a write without a transaction and a rollback.' }
]

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    try {
      const ta = document.createElement('textarea')
      ta.value = text
      ta.setAttribute('readonly', '')
      ta.style.position = 'fixed'
      ta.style.opacity = '0'
      document.body.appendChild(ta)
      ta.select()
      const ok = document.execCommand('copy')
      document.body.removeChild(ta)
      return ok
    } catch {
      return false
    }
  }
}

function CheatSheet() {
  const [rows, setRows] = useState<CheatRow[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [query, setQuery] = useState('')
  const [topic, setTopic] = useState<string | null>(null)
  const [copied, setCopied] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    setRows(null)
    setError(null)
    api()
      .cheatSheet()
      .then((r) => {
        if (!cancelled) setRows(r)
      })
      .catch((e: unknown) => {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e))
      })
    return () => {
      cancelled = true
    }
  }, [attempt])

  useEffect(() => {
    if (!copied) return
    const t = window.setTimeout(() => setCopied(null), 1200)
    return () => window.clearTimeout(t)
  }, [copied])

  const topics = useMemo(() => (rows ? Array.from(new Set(rows.map((r) => r.topic))) : []), [rows])
  const shown = useMemo(() => {
    if (!rows) return []
    const q = query.trim().toLowerCase()
    return rows.filter(
      (r) =>
        (topic === null || r.topic === topic) &&
        (q === '' || `${r.topic} ${r.tsql} ${r.postgres} ${r.note ?? ''}`.toLowerCase().includes(q))
    )
  }, [rows, query, topic])

  const copy = async (key: string, text: string): Promise<void> => {
    if (await copyText(text)) setCopied(key)
  }

  const codeCell = (key: string, label: string, text: string) => (
    <div className="rf-cell">
      <code className="rf-code">{text}</code>
      <button type="button" className="rf-copy" aria-label={`Copy ${label}`} onClick={() => void copy(key, text)}>
        {copied === key ? <Check size={12} aria-hidden="true" /> : <Copy size={12} aria-hidden="true" />}
        {copied === key ? 'Copied' : 'Copy'}
      </button>
    </div>
  )

  if (error) {
    return (
      <div className="rf-status rf-err" role="alert">
        Could not load the cheat sheet: {error}
        <button type="button" className="rf-retry" onClick={() => setAttempt((n) => n + 1)}>
          <RefreshCw size={14} aria-hidden="true" /> Retry
        </button>
      </div>
    )
  }
  if (!rows) {
    return (
      <div className="rf-status" role="status">
        Loading the cheat sheet...
      </div>
    )
  }

  return (
    <div>
      <label className="rf-filter">
        <Search size={16} aria-hidden="true" />
        <input
          className="cheat-filter"
          type="search"
          value={query}
          placeholder="Filter by keyword, e.g. date, string, pagination"
          aria-label="Filter the cheat sheet"
          onChange={(e) => setQuery(e.target.value)}
        />
      </label>
      <div className="rf-chips" role="group" aria-label="Filter by topic">
        <button type="button" className="rf-chip" aria-pressed={topic === null} onClick={() => setTopic(null)}>
          All
        </button>
        {topics.map((t) => (
          <button key={t} type="button" className="rf-chip" aria-pressed={topic === t} onClick={() => setTopic(topic === t ? null : t)}>
            {t}
          </button>
        ))}
      </div>
      {shown.length === 0 ? (
        <div className="rf-status" role="status">
          No cheat-sheet rows match that filter.
        </div>
      ) : (
        <div className="rf-scroll">
          <table className="cheat-table rf-table">
            <thead>
              <tr>
                <th scope="col">Topic</th>
                <th scope="col">SQL Server (T-SQL)</th>
                <th scope="col">PostgreSQL practice engine</th>
                <th scope="col">Note</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r, i) => {
                const key = `${r.topic}-${i}`
                return (
                  <tr key={key}>
                    <th scope="row">{r.topic}</th>
                    <td>{codeCell(`${key}-t`, `T-SQL for ${r.topic}`, r.tsql)}</td>
                    <td>{codeCell(`${key}-p`, `PostgreSQL for ${r.topic}`, r.postgres)}</td>
                    <td>{r.note ?? ''}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

export function Reference() {
  const [picked, setPicked] = useState<string | null>(null)

  return (
    <div className="ref-wrap">
      <style>{CSS}</style>

      <section className="ref-section" aria-labelledby="ref-schema">
        <h2 className="ref-title" id="ref-schema">
          Schema
        </h2>
        <SchemaDiagram onPickTable={setPicked} />
        {picked && (
          <p className="rf-pick" role="status">
            Picked <strong>{picked}</strong>. Try <code>SELECT TOP 5 * FROM {picked};</code> (T-SQL) or{' '}
            <code>SELECT * FROM {picked} LIMIT 5;</code> (PostgreSQL practice engine).
          </p>
        )}
        <p className="rf-note">
          The practice data is deliberately messy, like real systems. Hunt for customers who never ordered, orders whose
          sync stalled or failed, invoices whose amount does not match their order lines, a possible duplicate customer,
          missing emails, an order with no lines, products nobody bought, stock below its reorder level, a price that
          differs between a line and its product, and an invoice paid before it was issued.
        </p>
      </section>

      <section className="ref-section" aria-labelledby="ref-joins">
        <h2 className="ref-title" id="ref-joins">
          Joins
        </h2>
        <JoinDiagram kind="join-inner" />
      </section>

      <section className="ref-section" aria-labelledby="ref-order">
        <h2 className="ref-title" id="ref-order">
          How a query is processed
        </h2>
        <QueryOrderDiagram />
      </section>

      <section className="ref-section" aria-labelledby="ref-window">
        <h2 className="ref-title" id="ref-window">
          Window functions
        </h2>
        <WindowDiagram />
      </section>

      <section className="ref-section" aria-labelledby="ref-cheat">
        <h2 className="ref-title" id="ref-cheat">
          T-SQL cheat sheet
        </h2>
        <CheatSheet />
      </section>

      <section className="ref-section" aria-labelledby="ref-talk">
        <h2 className="ref-title" id="ref-talk">
          Interview talk-track
        </h2>
        <ol className="rf-list" style={{ listStyle: 'none' }}>
          {TALK_TRACK.map((t) => (
            <li key={t.head}>
              <Check size={16} aria-hidden="true" />
              <span>
                <strong>{t.head}.</strong> {t.detail}
              </span>
            </li>
          ))}
        </ol>
      </section>
    </div>
  )
}

export default Reference
