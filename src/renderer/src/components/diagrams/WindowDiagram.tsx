import { useState } from 'react'

type Fn = 'rn' | 'rank' | 'sum' | 'lag'

const RAW: { cust: number; order: number; date: string; amount: number }[] = [
  { cust: 1, order: 101, date: '2026-01-05', amount: 100 },
  { cust: 1, order: 102, date: '2026-02-10', amount: 250 },
  { cust: 1, order: 107, date: '2026-03-02', amount: 80 },
  { cust: 2, order: 103, date: '2026-01-20', amount: 300 },
  { cust: 2, order: 108, date: '2026-01-20', amount: 120 },
  { cust: 2, order: 110, date: '2026-04-11', amount: 60 },
  { cust: 3, order: 104, date: '2026-02-02', amount: 500 },
  { cust: 3, order: 109, date: '2026-05-09', amount: 150 }
]

interface Row {
  cust: number
  order: number
  date: string
  amount: number
  rn: number
  rank: number
  sum: number
  lag: number | null
  part: number // partition index
  first: number // index of first row in partition
}

const ROWS: Row[] = []
const PARTS: number[][] = []
RAW.forEach((r, idx) => {
  let p = PARTS.length - 1
  if (p < 0 || RAW[PARTS[p][0]].cust !== r.cust) {
    PARTS.push([])
    p++
  }
  const members = PARTS[p]
  const prev = members.length ? ROWS[members[members.length - 1]] : null
  const rank = 1 + members.filter((m) => RAW[m].date < r.date).length
  members.push(idx)
  ROWS.push({
    ...r,
    rn: members.length,
    rank,
    sum: (prev ? prev.sum : 0) + r.amount,
    lag: prev ? prev.amount : null,
    part: p,
    first: members[0]
  })
})

const FNS: { id: Fn; label: string; sql: string; text: string }[] = [
  {
    id: 'rn',
    label: 'ROW_NUMBER',
    sql: 'ROW_NUMBER() OVER (PARTITION BY CustomerID ORDER BY OrderDate)',
    text: 'Numbers the rows 1, 2, 3 inside each customer. Tied dates still get different numbers, in no guaranteed order.'
  },
  {
    id: 'rank',
    label: 'RANK',
    sql: 'RANK() OVER (PARTITION BY CustomerID ORDER BY OrderDate)',
    text: 'Tied rows share a rank and the next rank is skipped (1, 1, 3). See customer 2, where two orders share a date.'
  },
  {
    id: 'sum',
    label: 'Running SUM',
    sql: 'SUM(Amount) OVER (PARTITION BY CustomerID ORDER BY OrderDate\n  ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW)',
    text: 'The frame grows from the first row of the partition to the current row. The shaded band is the frame for the selected row.'
  },
  {
    id: 'lag',
    label: 'LAG',
    sql: 'LAG(Amount) OVER (PARTITION BY CustomerID ORDER BY OrderDate)',
    text: 'Reads Amount from the previous row in the same partition. The first row of each partition has no predecessor, so NULL.'
  }
]

const COLS: { key: string; label: string; x: number; fn?: Fn }[] = [
  { key: 'cust', label: 'CustomerID', x: 90 },
  { key: 'order', label: 'OrderID', x: 180 },
  { key: 'date', label: 'OrderDate', x: 275 },
  { key: 'amount', label: 'Amount', x: 365 },
  { key: 'rn', label: 'ROW_NUMBER', x: 470, fn: 'rn' },
  { key: 'rank', label: 'RANK', x: 575, fn: 'rank' },
  { key: 'sum', label: 'SUM running', x: 675, fn: 'sum' },
  { key: 'lag', label: 'LAG', x: 765, fn: 'lag' }
]

const RH = 30
const PAD_TOP = 22
const PAD_BOT = 6
const GAP = 10
const TOP0 = 40
const X0 = 36
const XW = 800

const partTops: number[] = []
const partHeights: number[] = []
{
  let y = TOP0
  PARTS.forEach((m) => {
    const h = PAD_TOP + m.length * RH + PAD_BOT
    partTops.push(y)
    partHeights.push(h)
    y += h + GAP
  })
}
const rowTop = (idx: number): number => partTops[ROWS[idx].part] + PAD_TOP + (idx - ROWS[idx].first) * RH
const TOTAL_H = partTops[partTops.length - 1] + partHeights[partHeights.length - 1] + 14

export default function WindowDiagram() {
  const [fn, setFn] = useState<Fn>('sum')
  const [sel, setSel] = useState<number>(4)
  const row = ROWS[sel]
  const info = FNS.find((f) => f.id === fn) ?? FNS[0]
  const activeCol = COLS.find((c) => c.fn === fn)
  const frameCount = sel - row.first + 1

  let sentence = ''
  if (fn === 'rn') sentence = `Order ${row.order} is row ${row.rn} of ${PARTS[row.part].length} for customer ${row.cust}.`
  if (fn === 'rank') sentence = `Order ${row.order} has rank ${row.rank} within customer ${row.cust}.`
  if (fn === 'sum') sentence = `Order ${row.order}: ${frameCount} row${frameCount === 1 ? '' : 's'} in the frame, running total ${row.sum}.`
  if (fn === 'lag') sentence = row.lag === null ? `Order ${row.order} is first for customer ${row.cust}, so LAG is NULL.` : `Order ${row.order}: previous Amount in this partition is ${row.lag}.`

  const cell = (v: string | number | null, x: number, y: number, emphasis: boolean) => (
    <text
      x={x}
      y={y}
      textAnchor="middle"
      fontSize="13"
      fontFamily="var(--mono)"
      fontWeight={emphasis ? 700 : 400}
      fill={v === null ? 'var(--warn)' : emphasis ? 'var(--accent)' : 'var(--text)'}
    >
      {v === null ? 'NULL' : v}
    </text>
  )

  return (
    <figure className="diagram-card" style={{ margin: 0 }}>
      <style>{`
.wd-tabs{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 12px}
.wd-tab{font:inherit;font-size:13px;font-weight:600;padding:6px 14px;border-radius:999px;border:1px solid var(--border);background:var(--panel);color:var(--text);cursor:pointer}
.wd-tab[aria-pressed="true"]{background:var(--accent-soft);border-color:var(--accent)}
.wd-tab:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.wd-row:focus-visible rect.wd-hit{stroke:var(--accent);stroke-width:2.5}
.wd-sql{margin:10px 0 0;padding:10px 12px;border:1px solid var(--border);border-radius:8px;background:var(--bg);color:var(--text);font-family:var(--mono);font-size:12.5px;line-height:1.5;overflow-x:auto}
`}</style>
      <div className="wd-tabs" role="group" aria-label="Choose a window function">
        {FNS.map((f) => (
          <button key={f.id} type="button" className="wd-tab" aria-pressed={fn === f.id} onClick={() => setFn(f.id)}>
            {f.label}
          </button>
        ))}
      </div>

      <svg
        viewBox={`0 0 872 ${TOTAL_H}`}
        width="100%"
        role="group"
        aria-label="Order rowset partitioned by CustomerID with ROW_NUMBER, RANK, running SUM and LAG columns"
        style={{ display: 'block', maxWidth: '100%', height: 'auto' }}
      >
        <title>Window functions over a rowset partitioned by CustomerID</title>
        {COLS.map((c) => (
          <text key={c.key} x={c.x} y="24" textAnchor="middle" fontSize="11" fontWeight="700" fill={c.fn === fn ? 'var(--accent)' : 'var(--muted)'}>
            {c.label}
          </text>
        ))}
        {activeCol && (
          <rect x={activeCol.x - 45} y={TOP0 - 10} width="90" height={TOTAL_H - TOP0 - 4} rx="6" fill="var(--accent-soft)" opacity="0.6" />
        )}

        {PARTS.map((_, p) => {
          const own = row.part === p
          return (
            <g key={p}>
              <rect
                x={X0}
                y={partTops[p]}
                width={XW}
                height={partHeights[p]}
                rx="8"
                fill="none"
                stroke={own ? 'var(--accent)' : 'var(--border)'}
                strokeWidth={own ? 2 : 1}
                strokeDasharray="6 4"
              />
              <text x={X0 + 10} y={partTops[p] + 15} fontSize="11" fontWeight="700" fill={own ? 'var(--accent)' : 'var(--muted)'}>
                {`PARTITION  CustomerID = ${RAW[PARTS[p][0]].cust}`}
              </text>
            </g>
          )
        })}

        {fn === 'sum' && (
          <g>
            <rect
              x={X0 + 4}
              y={rowTop(row.first) - 1}
              width={XW - 8}
              height={(sel - row.first + 1) * RH + 2}
              rx="6"
              fill="var(--accent-soft)"
              stroke="var(--accent)"
              strokeWidth="1.5"
            />
            <text x={X0 + XW - 10} y={rowTop(row.first) + 10} textAnchor="end" fontSize="10" fill="var(--accent)" fontWeight="700">
              frame: UNBOUNDED PRECEDING to CURRENT ROW
            </text>
          </g>
        )}
        {fn === 'lag' && row.lag !== null && (
          <g>
            <rect
              x={X0 + 4}
              y={rowTop(sel - 1) - 1}
              width={XW - 8}
              height={RH + 2}
              rx="6"
              fill="var(--accent-soft)"
              stroke="var(--ok)"
              strokeWidth="1.5"
              strokeDasharray="4 3"
            />
            <text x={X0 + XW - 10} y={rowTop(sel - 1) + 10} textAnchor="end" fontSize="10" fill="var(--ok)" fontWeight="700">
              previous row
            </text>
          </g>
        )}

        {ROWS.map((r, i) => {
          const y = rowTop(i)
          const isSel = i === sel
          const mid = y + RH / 2 + 5
          return (
            <g
              key={r.order}
              className="wd-row"
              tabIndex={0}
              role="button"
              aria-pressed={isSel}
              aria-label={`Order ${r.order}, customer ${r.cust}, amount ${r.amount}: row number ${r.rn}, rank ${r.rank}, running sum ${r.sum}, lag ${r.lag === null ? 'NULL' : r.lag}. Select to see its frame.`}
              style={{ cursor: 'pointer', outline: 'none' }}
              onClick={() => setSel(i)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  setSel(i)
                }
              }}
            >
              <rect
                className="wd-hit"
                x={X0 + 6}
                y={y + 2}
                width={XW - 12}
                height={RH - 4}
                rx="5"
                fill={isSel ? 'var(--accent-soft)' : 'transparent'}
                stroke={isSel ? 'var(--accent)' : 'none'}
                strokeWidth="2"
              />
              {cell(r.cust, COLS[0].x, mid, false)}
              {cell(r.order, COLS[1].x, mid, false)}
              {cell(r.date, COLS[2].x, mid, false)}
              {cell(r.amount, COLS[3].x, mid, false)}
              {cell(r.rn, COLS[4].x, mid, fn === 'rn')}
              {cell(r.rank, COLS[5].x, mid, fn === 'rank')}
              {cell(r.sum, COLS[6].x, mid, fn === 'sum')}
              {cell(r.lag, COLS[7].x, mid, fn === 'lag')}
            </g>
          )
        })}
      </svg>

      <pre className="wd-sql" aria-label="SQL for this window function">
        <code>{info.sql}</code>
      </pre>
      <figcaption className="diagram-caption">
        {info.text} <strong>{sentence}</strong> Click or press Enter on a row to move the highlight.
      </figcaption>
    </figure>
  )
}

export { WindowDiagram }
