import { useState } from 'react'

interface Item {
  id: string
  label: string
  links: string[] // ids on the other side
  dashed?: string[] // links drawn dashed
  note: string
}

const WRITTEN: Item[] = [
  { id: 'w-select', label: 'SELECT', links: ['r-select', 'r-distinct'], dashed: ['r-distinct'], note: 'You write the output list first, but it is evaluated fifth; DISTINCT and TOP are modifiers written here too.' },
  { id: 'w-from', label: 'FROM', links: ['r-from'], note: 'Names the source tables and is logically evaluated first.' },
  { id: 'w-join', label: 'JOIN ... ON', links: ['r-from'], note: 'ON decides which rows pair up; outer-join NULL padding happens here, before WHERE runs.' },
  { id: 'w-where', label: 'WHERE', links: ['r-where'], note: 'Filters individual rows before any grouping.' },
  { id: 'w-group', label: 'GROUP BY', links: ['r-group'], note: 'Collapses rows into groups, one output row per group.' },
  { id: 'w-having', label: 'HAVING', links: ['r-having'], note: 'Filters whole groups using aggregates such as COUNT(*) or SUM().' },
  { id: 'w-order', label: 'ORDER BY', links: ['r-order', 'r-top'], dashed: ['r-top'], note: 'Written last and run last (before TOP/OFFSET), so it may use SELECT aliases.' }
]

const RUNS: Item[] = [
  { id: 'r-from', label: 'FROM / JOIN', links: ['w-from', 'w-join'], note: 'Tables are combined first, so every later step sees the joined rows.' },
  { id: 'r-where', label: 'WHERE', links: ['w-where'], note: 'WHERE cannot see SELECT aliases or aggregates; they do not exist yet.' },
  { id: 'r-group', label: 'GROUP BY', links: ['w-group'], note: 'After grouping, only grouped columns and aggregates may be selected.' },
  { id: 'r-having', label: 'HAVING', links: ['w-having'], note: 'HAVING filters groups, after aggregation; WHERE filters rows, before it.' },
  { id: 'r-select', label: 'SELECT', links: ['w-select'], note: 'Expressions and aliases are computed here, which is why earlier steps cannot use them.' },
  { id: 'r-distinct', label: 'DISTINCT', links: ['w-select'], note: 'Removes duplicate output rows once the select list is known.' },
  { id: 'r-order', label: 'ORDER BY', links: ['w-order'], note: 'Runs after SELECT, so it is the one clause that can sort by an alias.' },
  { id: 'r-top', label: 'TOP / OFFSET', links: ['w-order'], note: 'Cuts the sorted result; without ORDER BY the rows you get are arbitrary.' }
]

const ALL: Item[] = [...WRITTEN, ...RUNS]
const LX = 40
const RX = 600
const BW = 240
const BH = 40
const wy = (i: number): number => 50 + i * 54
const ry = (i: number): number => 40 + i * 54

export default function QueryOrderDiagram() {
  const [active, setActive] = useState<string | null>(null)
  const act = ALL.find((i) => i.id === active) ?? null
  const hot = (id: string): boolean => active === id || (act !== null && act.links.includes(id))
  const dim = active !== null

  const box = (item: Item, x: number, y: number, step?: number) => {
    const on = hot(item.id)
    return (
      <g
        key={item.id}
        tabIndex={0}
        role="button"
        aria-label={`${step ? `Step ${step}, ` : ''}${item.label}. ${item.note}`}
        opacity={dim && !on ? 0.45 : 1}
        style={{ cursor: 'pointer', outline: 'none' }}
        onMouseEnter={() => setActive(item.id)}
        onMouseLeave={() => setActive((a) => (a === item.id ? null : a))}
        onFocus={() => setActive(item.id)}
        onBlur={() => setActive((a) => (a === item.id ? null : a))}
        onClick={() => setActive(item.id)}
      >
        <title>{item.note}</title>
        <rect
          x={x}
          y={y}
          width={BW}
          height={BH}
          rx="8"
          fill={on ? 'var(--accent-soft)' : 'var(--panel)'}
          stroke={on ? 'var(--accent)' : 'var(--border)'}
          strokeWidth={on ? 2.5 : 1}
        />
        {step !== undefined && (
          <>
            <circle cx={x + 22} cy={y + BH / 2} r="12" fill={on ? 'var(--accent)' : 'var(--border)'} />
            <text x={x + 22} y={y + BH / 2 + 4} fontSize="12" fontWeight="700" textAnchor="middle" fill={on ? 'var(--bg)' : 'var(--text)'}>
              {step}
            </text>
          </>
        )}
        <text x={x + (step !== undefined ? 46 : 16)} y={y + BH / 2 + 5} fontSize="15" fontFamily="var(--mono)" fontWeight="600" fill="var(--text)">
          {item.label}
        </text>
      </g>
    )
  }

  return (
    <figure className="diagram-card" style={{ margin: 0 }}>
      <svg
        viewBox="0 0 880 440"
        width="100%"
        role="group"
        aria-label="Order you write a SELECT statement compared with the order SQL Server runs it"
        style={{ display: 'block', maxWidth: '100%', height: 'auto' }}
      >
        <title>Written order versus logical processing order of a SELECT statement</title>
        <text x={LX} y="26" fontSize="14" fontWeight="700" fill="var(--text)">
          Order you write it
        </text>
        <text x={RX} y="26" fontSize="14" fontWeight="700" fill="var(--text)">
          Order SQL Server runs it
        </text>

        {WRITTEN.map((w, i) =>
          w.links.map((rid) => {
            const j = RUNS.findIndex((r) => r.id === rid)
            const x1 = LX + BW
            const x2 = RX
            const y1 = wy(i) + BH / 2
            const y2 = ry(j) + BH / 2
            const on = active !== null && (active === w.id || active === rid)
            const dashed = w.dashed?.includes(rid)
            return (
              <path
                key={`${w.id}-${rid}`}
                d={`M${x1} ${y1} C${x1 + 150} ${y1} ${x2 - 150} ${y2} ${x2 - 8} ${y2}`}
                fill="none"
                stroke={on ? 'var(--accent)' : 'var(--muted)'}
                strokeWidth={on ? 2.5 : 1.25}
                strokeDasharray={dashed ? '5 4' : undefined}
                opacity={dim && !on ? 0.2 : 0.9}
                markerEnd="none"
              />
            )
          })
        )}
        {RUNS.map((r, j) => {
          const on = hot(r.id)
          const y = ry(j) + BH / 2
          return (
            <path
              key={`arrow-${r.id}`}
              d={`M${RX - 12} ${y - 5} L${RX - 4} ${y} L${RX - 12} ${y + 5} Z`}
              fill={on ? 'var(--accent)' : 'var(--muted)'}
              opacity={dim && !on ? 0.2 : 1}
            />
          )
        })}

        {WRITTEN.map((w, i) => box(w, LX, wy(i)))}
        {RUNS.map((r, j) => box(r, RX, ry(j), j + 1))}
      </svg>
      <div
        aria-live="polite"
        style={{
          minHeight: 44,
          padding: '10px 12px',
          marginTop: 8,
          border: '1px solid var(--border)',
          borderRadius: 8,
          background: 'var(--bg)',
          color: act ? 'var(--text)' : 'var(--muted)',
          fontSize: 14
        }}
      >
        {act ? (
          <>
            <strong style={{ fontFamily: 'var(--mono)' }}>{act.label}</strong>: {act.note}
          </>
        ) : (
          'Hover or focus a step to see what it means for the query you write.'
        )}
      </div>
      <figcaption className="diagram-caption">
        Dashed arrows show a clause that is written in one place but has a separate logical step (DISTINCT, TOP/OFFSET).
      </figcaption>
    </figure>
  )
}

export { QueryOrderDiagram }
