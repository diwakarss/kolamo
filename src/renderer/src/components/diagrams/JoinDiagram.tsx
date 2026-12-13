import { useEffect, useId, useState } from 'react'

export type JoinKind = 'join-inner' | 'join-left' | 'join-full' | 'join-anti'

const KINDS: { kind: JoinKind; label: string; sql: string; blurb: string }[] = [
  {
    kind: 'join-inner',
    label: 'INNER',
    sql: 'SELECT c.Name, o.OrderID\nFROM Customers c\nINNER JOIN Orders o\n  ON o.CustomerID = c.CustomerID;',
    blurb: 'Only rows that match on both sides. Dara has no orders, so Dara disappears.'
  },
  {
    kind: 'join-left',
    label: 'LEFT',
    sql: 'SELECT c.Name, o.OrderID\nFROM Customers c\nLEFT JOIN Orders o\n  ON o.CustomerID = c.CustomerID;',
    blurb: 'Every customer is kept. Customers without orders get NULL in the Orders columns.'
  },
  {
    kind: 'join-full',
    label: 'FULL',
    sql: 'SELECT c.Name, o.OrderID\nFROM Customers c\nFULL OUTER JOIN Orders o\n  ON o.CustomerID = c.CustomerID;',
    blurb: 'Everything from both sides. Unmatched rows on either side are padded with NULL.'
  },
  {
    kind: 'join-anti',
    label: 'ANTI',
    sql: 'SELECT c.Name\nFROM Customers c\nLEFT JOIN Orders o\n  ON o.CustomerID = c.CustomerID\nWHERE o.OrderID IS NULL;',
    blurb: 'Customers with no matching order: a LEFT JOIN, then keep only the padded rows.'
  }
]

const CUSTOMERS = [
  { id: 1, name: 'Asha' },
  { id: 2, name: 'Bjorn' },
  { id: 3, name: 'Chen' },
  { id: 4, name: 'Dara' }
]
const ORDERS: { id: number; cust: number | null }[] = [
  { id: 101, cust: 1 },
  { id: 102, cust: 1 },
  { id: 103, cust: 2 },
  { id: 104, cust: 3 },
  { id: 105, cust: null }
]

interface Res {
  name: string | null
  order: number | null
}

const CSS = `
.jd-tabs{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 12px}
.jd-tab{font:inherit;font-size:13px;font-weight:600;padding:6px 14px;border-radius:999px;border:1px solid var(--border);background:var(--panel);color:var(--text);cursor:pointer}
.jd-tab[aria-pressed="true"]{background:var(--accent-soft);border-color:var(--accent);color:var(--text)}
.jd-tab:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.jd-row{display:flex;flex-wrap:wrap;gap:16px;align-items:flex-start;margin-top:12px}
.jd-sql{margin:0;padding:10px 12px;border:1px solid var(--border);border-radius:8px;background:var(--bg);color:var(--text);font-family:var(--mono);font-size:12.5px;line-height:1.5;overflow-x:auto;flex:1 1 280px}
.jd-res{border-collapse:collapse;font-family:var(--mono);font-size:13px;min-width:220px}
.jd-res th,.jd-res td{border:1px solid var(--border);padding:4px 12px;text-align:left}
.jd-res th{background:var(--accent-soft);color:var(--text)}
.jd-res td.jd-null{color:var(--warn);font-style:italic}
.jd-sub{font-size:12px;color:var(--muted);margin:14px 0 4px}
`

function Venn({ kind }: { kind: JoinKind }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '')
  const clipId = `jdclip${uid}`
  const fill = 'var(--accent)'
  return (
    <svg viewBox="0 0 120 70" width="96" role="img" aria-label={`Venn icon for ${kind.replace('join-', '')} join`} style={{ flex: '0 0 auto' }}>
      <title>{`Venn icon: ${kind.replace('join-', '')} join`}</title>
      <defs>
        <clipPath id={clipId}>
          <circle cx="75" cy="35" r="24" />
        </clipPath>
      </defs>
      {kind === 'join-inner' && <circle cx="45" cy="35" r="24" fill={fill} clipPath={`url(#${clipId})`} />}
      {(kind === 'join-left' || kind === 'join-full' || kind === 'join-anti') && <circle cx="45" cy="35" r="24" fill={fill} />}
      {kind === 'join-full' && <circle cx="75" cy="35" r="24" fill={fill} />}
      {kind === 'join-anti' && <circle cx="75" cy="35" r="24" fill="var(--panel)" />}
      <circle cx="45" cy="35" r="24" fill="none" stroke="var(--text)" strokeWidth="1.5" />
      <circle cx="75" cy="35" r="24" fill="none" stroke="var(--text)" strokeWidth="1.5" />
      <text x="32" y="38" fontSize="10" fontWeight="700" fill="var(--text)" textAnchor="middle">
        C
      </text>
      <text x="88" y="38" fontSize="10" fontWeight="700" fill="var(--text)" textAnchor="middle">
        O
      </text>
    </svg>
  )
}

export default function JoinDiagram({ kind = 'join-inner' }: { kind?: JoinKind }) {
  const [sel, setSel] = useState<JoinKind>(kind)
  useEffect(() => setSel(kind), [kind])

  const info = KINDS.find((k) => k.kind === sel) ?? KINDS[0]
  const orders = sel === 'join-full' ? ORDERS : ORDERS.slice(0, 4)
  const custMatched = (id: number): boolean => orders.some((o) => o.cust === id)
  const inCust = (id: number): boolean => (sel === 'join-inner' ? custMatched(id) : sel === 'join-anti' ? !custMatched(id) : true)
  const inOrd = (cust: number | null): boolean => (sel === 'join-full' ? true : sel === 'join-anti' ? false : cust !== null)

  const result: Res[] = []
  for (const o of orders) {
    const c = CUSTOMERS.find((x) => x.id === o.cust)
    if (c && sel !== 'join-anti') result.push({ name: c.name, order: o.id })
  }
  if (sel !== 'join-inner') {
    for (const c of CUSTOMERS) if (!custMatched(c.id)) result.push({ name: c.name, order: null })
  }
  if (sel === 'join-full') {
    for (const o of orders) if (o.cust === null) result.push({ name: null, order: o.id })
  }

  const rowY = (i: number): number => 56 + i * 24
  const lineOn = sel !== 'join-anti'
  const showOrderCol = sel !== 'join-anti'

  const Cell = ({ v }: { v: string | number | null }) =>
    v === null ? <td className="jd-null">NULL</td> : <td>{v}</td>

  return (
    <figure className="diagram-card" style={{ margin: 0 }}>
      <style>{CSS}</style>
      <div className="jd-tabs" role="group" aria-label="Choose a join type">
        {KINDS.map((k) => (
          <button key={k.kind} type="button" className="jd-tab" aria-pressed={sel === k.kind} onClick={() => setSel(k.kind)}>
            {k.label} JOIN
          </button>
        ))}
      </div>

      <svg
        viewBox="0 0 760 190"
        width="100%"
        role="img"
        aria-label={`${info.label} join: sample Customers and Orders rows with matching lines`}
        style={{ display: 'block', maxWidth: '100%', height: 'auto', fontFamily: 'var(--mono)' }}
      >
        <title>{`${info.label} join on sample Customers and Orders rows`}</title>
        {/* Customers */}
        <rect x="40" y="10" width="230" height="26" rx="6" fill="var(--accent-soft)" stroke="var(--border)" />
        <text x="52" y="28" fontSize="14" fontWeight="700" fill="var(--text)">
          Customers
        </text>
        <text x="52" y="50" fontSize="11" fill="var(--muted)">
          CustomerID
        </text>
        <text x="150" y="50" fontSize="11" fill="var(--muted)">
          Name
        </text>
        {CUSTOMERS.map((c, i) => {
          const on = inCust(c.id)
          return (
            <g key={c.id} opacity={on ? 1 : 0.4}>
              <rect
                x="40"
                y={rowY(i)}
                width="230"
                height="24"
                fill={on ? 'var(--accent-soft)' : 'var(--panel)'}
                stroke={custMatched(c.id) ? 'var(--border)' : 'var(--warn)'}
                strokeDasharray={custMatched(c.id) ? undefined : '4 3'}
              />
              <text x="52" y={rowY(i) + 16} fontSize="13" fill="var(--text)">
                {c.id}
              </text>
              <text x="150" y={rowY(i) + 16} fontSize="13" fill="var(--text)">
                {c.name}
              </text>
            </g>
          )
        })}
        {/* Orders */}
        <rect x="490" y="10" width="230" height="26" rx="6" fill="var(--accent-soft)" stroke="var(--border)" />
        <text x="502" y="28" fontSize="14" fontWeight="700" fill="var(--text)">
          Orders
        </text>
        <text x="502" y="50" fontSize="11" fill="var(--muted)">
          OrderID
        </text>
        <text x="600" y="50" fontSize="11" fill="var(--muted)">
          CustomerID
        </text>
        {orders.map((o, i) => {
          const on = inOrd(o.cust)
          return (
            <g key={o.id} opacity={on ? 1 : 0.4}>
              <rect
                x="490"
                y={rowY(i)}
                width="230"
                height="24"
                fill={on ? 'var(--accent-soft)' : 'var(--panel)'}
                stroke={o.cust !== null ? 'var(--border)' : 'var(--warn)'}
                strokeDasharray={o.cust !== null ? undefined : '4 3'}
              />
              <text x="502" y={rowY(i) + 16} fontSize="13" fill="var(--text)">
                {o.id}
              </text>
              <text x="600" y={rowY(i) + 16} fontSize="13" fill={o.cust === null ? 'var(--warn)' : 'var(--text)'}>
                {o.cust === null ? 'NULL' : o.cust}
              </text>
            </g>
          )
        })}
        {/* Match lines */}
        {orders.map((o, oi) => {
          if (o.cust === null) return null
          const ci = CUSTOMERS.findIndex((c) => c.id === o.cust)
          return (
            <line
              key={o.id}
              x1="270"
              y1={rowY(ci) + 12}
              x2="490"
              y2={rowY(oi) + 12}
              stroke={lineOn ? 'var(--accent)' : 'var(--muted)'}
              strokeWidth={lineOn ? 2 : 1}
              strokeDasharray={lineOn ? undefined : '3 4'}
              opacity={lineOn ? 1 : 0.5}
            />
          )
        })}
        <text x="380" y="30" fontSize="11" textAnchor="middle" fill="var(--muted)">
          ON o.CustomerID = c.CustomerID
        </text>
      </svg>

      <div className="jd-sub">Result ({result.length} {result.length === 1 ? 'row' : 'rows'})</div>
      <table className="jd-res" aria-label={`${info.label} join result`}>
        <thead>
          <tr>
            <th>Name</th>
            {showOrderCol && <th>OrderID</th>}
          </tr>
        </thead>
        <tbody>
          {result.map((r, i) => (
            <tr key={i}>
              <Cell v={r.name} />
              {showOrderCol && <Cell v={r.order} />}
            </tr>
          ))}
        </tbody>
      </table>

      <div className="jd-row">
        <Venn kind={sel} />
        <pre className="jd-sql" aria-label="SQL for this join">
          <code>{info.sql}</code>
        </pre>
      </div>
      <figcaption className="diagram-caption">
        {info.blurb} Dashed outlines mark rows with no partner; NULL shows where a join pads a missing side.
      </figcaption>
    </figure>
  )
}

export { JoinDiagram }
