import { useState } from 'react'
import type { KeyboardEvent } from 'react'

interface Col {
  name: string
  type: string
  pk?: boolean
  fk?: boolean
}
interface Tbl {
  name: string
  x: number
  y: number
  cols: Col[]
}

const W = 240
const HEAD = 28
const ROW = 20

const TABLES: Tbl[] = [
  {
    name: 'Customers',
    x: 20,
    y: 20,
    cols: [
      { name: 'CustomerID', type: 'INT', pk: true },
      { name: 'Name', type: 'TEXT' },
      { name: 'Country', type: 'TEXT' },
      { name: 'Segment', type: 'TEXT' },
      { name: 'CreditLimit', type: 'DEC(12,2)' },
      { name: 'Email', type: 'TEXT NULL' },
      { name: 'CreatedAt', type: 'DATE' }
    ]
  },
  {
    name: 'Orders',
    x: 370,
    y: 20,
    cols: [
      { name: 'OrderID', type: 'INT', pk: true },
      { name: 'CustomerID', type: 'INT', fk: true },
      { name: 'WarehouseID', type: 'INT', fk: true },
      { name: 'OrderDate', type: 'DATE' },
      { name: 'Status', type: 'TEXT' },
      { name: 'SyncStatus', type: 'TEXT' },
      { name: 'SyncedAt', type: 'DATE NULL' }
    ]
  },
  {
    name: 'Warehouses',
    x: 720,
    y: 20,
    cols: [
      { name: 'WarehouseID', type: 'INT', pk: true },
      { name: 'Name', type: 'TEXT' },
      { name: 'City', type: 'TEXT' },
      { name: 'Country', type: 'TEXT' }
    ]
  },
  {
    name: 'Inventory',
    x: 720,
    y: 170,
    cols: [
      { name: 'WarehouseID', type: 'INT', pk: true, fk: true },
      { name: 'ProductID', type: 'INT', pk: true, fk: true },
      { name: 'QtyOnHand', type: 'INT' },
      { name: 'ReorderLevel', type: 'INT' }
    ]
  },
  {
    name: 'Invoices',
    x: 20,
    y: 330,
    cols: [
      { name: 'InvoiceID', type: 'INT', pk: true },
      { name: 'OrderID', type: 'INT', fk: true },
      { name: 'Amount', type: 'DEC(12,2)' },
      { name: 'IssuedDate', type: 'DATE' },
      { name: 'PaidDate', type: 'DATE NULL' }
    ]
  },
  {
    name: 'OrderLines',
    x: 370,
    y: 330,
    cols: [
      { name: 'OrderLineID', type: 'INT', pk: true },
      { name: 'OrderID', type: 'INT', fk: true },
      { name: 'ProductID', type: 'INT', fk: true },
      { name: 'Qty', type: 'INT' },
      { name: 'UnitPrice', type: 'DEC(12,2)' }
    ]
  },
  {
    name: 'Products',
    x: 720,
    y: 330,
    cols: [
      { name: 'ProductID', type: 'INT', pk: true },
      { name: 'SKU', type: 'TEXT UQ' },
      { name: 'Name', type: 'TEXT' },
      { name: 'Category', type: 'TEXT' },
      { name: 'UnitPrice', type: 'DEC(12,2)' },
      { name: 'Discontinued', type: 'INT 0/1' }
    ]
  }
]

const tableHeight = (t: Tbl): number => HEAD + t.cols.length * ROW + 6

interface Rel {
  id: string
  parent: string
  child: string
  d: string
  one: { x: number; y: number; a: 'start' | 'end' }
  many: { x: number; y: number; a: 'start' | 'end' }
}

const RELS: Rel[] = [
  {
    id: 'cust-orders',
    parent: 'Customers',
    child: 'Orders',
    d: 'M260 58 H315 V78 H370',
    one: { x: 266, y: 52, a: 'start' },
    many: { x: 362, y: 72, a: 'end' }
  },
  {
    id: 'wh-orders',
    parent: 'Warehouses',
    child: 'Orders',
    d: 'M720 58 H665 V98 H610',
    one: { x: 714, y: 52, a: 'end' },
    many: { x: 618, y: 92, a: 'start' }
  },
  {
    id: 'orders-lines',
    parent: 'Orders',
    child: 'OrderLines',
    d: 'M490 194 V330',
    one: { x: 498, y: 210, a: 'start' },
    many: { x: 498, y: 322, a: 'start' }
  },
  {
    id: 'prod-lines',
    parent: 'Products',
    child: 'OrderLines',
    d: 'M720 368 H665 V408 H610',
    one: { x: 714, y: 362, a: 'end' },
    many: { x: 618, y: 402, a: 'start' }
  },
  {
    id: 'orders-inv',
    parent: 'Orders',
    child: 'Invoices',
    d: 'M410 194 V262 H140 V330',
    one: { x: 418, y: 210, a: 'start' },
    many: { x: 148, y: 322, a: 'start' }
  },
  {
    id: 'wh-inv',
    parent: 'Warehouses',
    child: 'Inventory',
    d: 'M840 134 V170',
    one: { x: 848, y: 148, a: 'start' },
    many: { x: 848, y: 164, a: 'start' }
  },
  {
    id: 'prod-inv',
    parent: 'Products',
    child: 'Inventory',
    d: 'M840 330 V284',
    one: { x: 848, y: 322, a: 'start' },
    many: { x: 848, y: 296, a: 'start' }
  }
]

const REL_TEXT: Record<string, string> = {
  'cust-orders': 'Customers 1 to N Orders',
  'wh-orders': 'Warehouses 1 to N Orders',
  'orders-lines': 'Orders 1 to N OrderLines',
  'prod-lines': 'Products 1 to N OrderLines',
  'orders-inv': 'Orders 1 to N Invoices',
  'wh-inv': 'Warehouses 1 to N Inventory',
  'prod-inv': 'Products 1 to N Inventory'
}

function describe(t: Tbl): string {
  const cols = t.cols.map((c) => c.name + (c.pk ? ' (primary key)' : '') + (c.fk ? ' (foreign key)' : '')).join(', ')
  const rels = RELS.filter((r) => r.parent === t.name || r.child === t.name)
    .map((r) => REL_TEXT[r.id])
    .join('; ')
  return `${t.name} table. Columns: ${cols}. Relationships: ${rels}.`
}

export default function SchemaDiagram({ onPickTable }: { onPickTable?: (name: string) => void }) {
  const [active, setActive] = useState<string | null>(null)

  const related = new Set<string>()
  if (active) {
    related.add(active)
    for (const r of RELS) {
      if (r.parent === active) related.add(r.child)
      if (r.child === active) related.add(r.parent)
    }
  }

  const onKey = (e: KeyboardEvent<SVGGElement>, name: string): void => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      onPickTable?.(name)
    }
  }

  return (
    <figure className="diagram-card" style={{ margin: 0 }}>
      <svg
        viewBox="0 0 980 510"
        width="100%"
        role="group"
        aria-label="Entity-relationship diagram of the seven practice tables"
        style={{ display: 'block', maxWidth: '100%', height: 'auto', fontFamily: 'var(--mono)' }}
      >
        <title>Practice schema: seven tables and their relationships</title>

        {RELS.map((r) => {
          const on = active !== null && (r.parent === active || r.child === active)
          const dim = active !== null && !on
          return (
            <g key={r.id} opacity={dim ? 0.25 : 1}>
              <title>{REL_TEXT[r.id]}</title>
              <path
                d={r.d}
                fill="none"
                stroke={on ? 'var(--accent)' : 'var(--muted)'}
                strokeWidth={on ? 2.5 : 1.5}
              />
              <text x={r.one.x} y={r.one.y} textAnchor={r.one.a} fontSize="13" fontWeight="700" fill="var(--text)">
                1
              </text>
              <text x={r.many.x} y={r.many.y} textAnchor={r.many.a} fontSize="13" fontWeight="700" fill="var(--text)">
                N
              </text>
            </g>
          )
        })}

        {TABLES.map((t) => {
          const h = tableHeight(t)
          const isActive = active === t.name
          const isRelated = related.has(t.name)
          const dim = active !== null && !isRelated
          return (
            <g
              key={t.name}
              tabIndex={0}
              role="button"
              aria-label={describe(t) + (onPickTable ? ' Press Enter to pick this table.' : '')}
              opacity={dim ? 0.4 : 1}
              style={{ cursor: onPickTable ? 'pointer' : 'default', outline: 'none' }}
              onMouseEnter={() => setActive(t.name)}
              onMouseLeave={() => setActive((a) => (a === t.name ? null : a))}
              onFocus={() => setActive(t.name)}
              onBlur={() => setActive((a) => (a === t.name ? null : a))}
              onClick={() => onPickTable?.(t.name)}
              onKeyDown={(e) => onKey(e, t.name)}
            >
              <rect
                x={t.x}
                y={t.y}
                width={W}
                height={h}
                rx="8"
                fill="var(--panel)"
                stroke={isRelated ? 'var(--accent)' : 'var(--border)'}
                strokeWidth={isActive ? 3 : isRelated ? 2 : 1}
              />
              <path
                d={`M${t.x} ${t.y + HEAD} V${t.y + 8} Q${t.x} ${t.y} ${t.x + 8} ${t.y} H${t.x + W - 8} Q${t.x + W} ${t.y} ${t.x + W} ${t.y + 8} V${t.y + HEAD} Z`}
                fill="var(--accent-soft)"
              />
              <text x={t.x + 12} y={t.y + 19} fontSize="14" fontWeight="700" fill="var(--text)">
                {t.name}
              </text>
              {t.cols.map((c, i) => {
                const cy = t.y + HEAD + i * ROW + 14
                return (
                  <g key={c.name}>
                    {i > 0 && (
                      <line
                        x1={t.x + 6}
                        x2={t.x + W - 6}
                        y1={t.y + HEAD + i * ROW}
                        y2={t.y + HEAD + i * ROW}
                        stroke="var(--border)"
                        strokeWidth="0.5"
                      />
                    )}
                    {c.pk && (
                      <text x={t.x + 8} y={cy} fontSize="9" fontWeight="700" fill="var(--warn)">
                        PK
                      </text>
                    )}
                    {c.fk && (
                      <text x={t.x + (c.pk ? 22 : 8)} y={cy} fontSize="9" fontWeight="700" fill="var(--accent)">
                        FK
                      </text>
                    )}
                    <text x={t.x + 38} y={cy} fontSize="12" fill="var(--text)" fontWeight={c.pk ? 700 : 400}>
                      {c.name}
                    </text>
                    <text x={t.x + W - 8} y={cy} fontSize="10" textAnchor="end" fill="var(--muted)">
                      {c.type}
                    </text>
                  </g>
                )
              })}
            </g>
          )
        })}
      </svg>
      <figcaption className="diagram-caption">
        PK marks a primary key, FK a foreign key; 1 and N show one-to-many relationships (the N side holds the foreign key).
        Hover or focus a table to highlight its relationships{onPickTable ? '; click it to pick it' : ''}.
      </figcaption>
    </figure>
  )
}

export { SchemaDiagram }
