// Practice schema + seed data, authored once as typed data and rendered per dialect.
//
// Deliberate anomalies (scenarios and exercises rely on these) and the ids that carry them:
//  - Customers with no orders ............ CustomerID 23, 24, 25
//  - Failed sync orders .................. OrderID 12, 38
//  - Pending sync orders (all dated before 2026-11-24, i.e. >7 days before 2026-12-01) .. OrderID 20, 31, 44
//  - Invoices whose Amount <> SUM(Qty*UnitPrice) .. InvoiceID of OrderID 14 (+125.00) and OrderID 33 (10% low)
//  - Shipped order with no invoice ....... OrderID 49
//  - Duplicate customer (Name+Country) ... CustomerID 22 duplicates CustomerID 1 (Nordvik Industri AB, Sweden)
//  - Customers with NULL Email ........... CustomerID 8, 24 (customer 8 also has an unpaid invoice: OrderID 35)
//  - Order with no lines ................. OrderID 57
//  - Products never ordered .............. ProductID 29, 30
//  - Inventory below ReorderLevel ........ (WarehouseID, ProductID) = (1, 9), (2, 3), (3, 18)
//  - Order line price <> Products.UnitPrice .. OrderID 10, second line (OrderLine for ProductID ((10*5+9)%28)+1 = 4)
//  - Invoice paid before issued .......... the invoice of OrderID 21 (PaidDate = IssuedDate - 4 days)
//
// Orders: 60 (30 Invoiced, 16 Shipped, 9 Open, 5 Cancelled). Invoices: 45 (all Invoiced + all Shipped except order 49).

import type { Dialect } from '../../shared/ipc'

type Cell = string | number | null
type ColType = 'int' | 'text' | 'money' | 'date'

interface Col {
  name: string
  type: ColType
  len?: number
  nullable?: boolean
}
interface Fk {
  cols: string[]
  ref: string
  refCols: string[]
}
interface TableDef {
  name: string
  cols: Col[]
  pk: string[]
  unique?: string[][]
  fks?: Fk[]
  rows: Cell[][]
}

const int = (name: string): Col => ({ name, type: 'int' })
const text = (name: string, len: number, nullable = false): Col => ({ name, type: 'text', len, nullable })
const money = (name: string): Col => ({ name, type: 'money' })
const date = (name: string, nullable = false): Col => ({ name, type: 'date', nullable })

// ---------------------------------------------------------------- helpers

function addDays(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number)
  const t = new Date(Date.UTC(y, m - 1, d + days))
  return t.toISOString().slice(0, 10)
}

// ---------------------------------------------------------------- reference data

// [WarehouseID, Name, City, Country]
const WAREHOUSES: Cell[][] = [
  [1, 'Göteborg Central', 'Gothenburg', 'Sweden'],
  [2, 'Oslo Logistikk', 'Oslo', 'Norway'],
  [3, 'Aarhus Lager', 'Aarhus', 'Denmark'],
  [4, 'Hamburg Distribution', 'Hamburg', 'Germany']
]

// [CustomerID, Name, Country, Segment, CreditLimit, Email, CreatedAt]
const CUSTOMERS: Cell[][] = [
  [1, 'Nordvik Industri AB', 'Sweden', 'Manufacturing', 250000, 'inkop@nordvik-industri.example', '2026-01-03'],
  [2, 'Fjordtech AS', 'Norway', 'Manufacturing', 180000, 'post@fjordtech.example', '2026-01-04'],
  [3, 'Kolding Maskin A/S', 'Denmark', 'Manufacturing', 150000, 'indkoeb@koldingmaskin.example', '2026-01-05'],
  [4, 'Helsinki Tools Oy', 'Finland', 'Wholesale', 120000, 'tilaukset@helsinkitools.example', '2026-01-02'],
  [5, 'Bergmann Werkzeuge GmbH', 'Germany', 'Wholesale', 200000, 'einkauf@bergmann-werkzeuge.example', '2026-01-03'],
  [6, 'Svea Bygg & Verktyg AB', 'Sweden', 'Retail', 40000, 'butik@sveabygg.example', '2026-01-04'],
  [7, 'Oslo Rørlegger AS', 'Norway', 'Retail', 35000, 'kontor@oslororlegger.example', '2026-01-05'],
  [8, 'Aarhus Stål A/S', 'Denmark', 'Wholesale', 90000, null, '2026-01-02'],
  [9, 'Tampere Hydrauliikka Oy', 'Finland', 'Manufacturing', 160000, 'osto@tamperehydrauliikka.example', '2026-01-03'],
  [10, 'Hansa Industrietechnik GmbH', 'Germany', 'Manufacturing', 300000, 'beschaffung@hansa-it.example', '2026-01-04'],
  [11, 'Göteborg Lager AB', 'Sweden', 'Wholesale', 110000, 'order@goteborglager.example', '2026-01-05'],
  [12, 'Stavanger Offshore Supply AS', 'Norway', 'Wholesale', 220000, 'supply@stavanger-offshore.example', '2026-01-02'],
  [13, 'Odense Fastener A/S', 'Denmark', 'Retail', 30000, 'salg@odensefastener.example', '2026-01-03'],
  [14, 'Oulu Pumput Oy', 'Finland', 'Wholesale', 85000, 'myynti@oulupumput.example', '2026-01-04'],
  [15, 'Munich Antriebe GmbH', 'Germany', 'Manufacturing', 275000, 'einkauf@munich-antriebe.example', '2026-01-05'],
  [16, 'Malmö Elteknik AB', 'Sweden', 'Retail', 45000, 'info@malmoelteknik.example', '2026-01-02'],
  [17, 'Bergen Marine AS', 'Norway', 'Manufacturing', 140000, 'innkjop@bergenmarine.example', '2026-01-03'],
  [18, 'Copenhagen Bearings A/S', 'Denmark', 'Wholesale', 125000, 'orders@cphbearings.example', '2026-01-04'],
  [19, 'Espoo Automaatio Oy', 'Finland', 'Manufacturing', 130000, 'hankinta@espooautomaatio.example', '2026-01-05'],
  [20, 'Uppsala Kullager AB', 'Sweden', 'Wholesale', 100000, 'order@uppsalakullager.example', '2026-01-02'],
  [21, 'Trondheim Verktøy AS', 'Norway', 'Retail', 38000, 'butikk@trondheimverktoy.example', '2026-01-03'],
  [22, 'Nordvik Industri AB', 'Sweden', 'Manufacturing', 250000, 'ekonomi@nordvik-industri.example', '2026-05-20'],
  [23, 'Vaasa Kone Oy', 'Finland', 'Retail', 25000, 'info@vaasakone.example', '2026-08-03'],
  [24, 'Aalborg Pakning A/S', 'Denmark', 'Wholesale', 70000, null, '2026-09-10'],
  [25, 'Berlin Dichtungen GmbH', 'Germany', 'Retail', 50000, 'verkauf@berlin-dichtungen.example', '2026-11-02']
]

// [ProductID, SKU, Name, Category, UnitPrice, Discontinued]
const PRODUCTS: Cell[][] = [
  [1, 'BRG-6204-2RS', 'Ball bearing 6204-2RS', 'Bearings', 4.85, 0],
  [2, 'BRG-6205-2RS', 'Ball bearing 6205-2RS', 'Bearings', 5.4, 0],
  [3, 'BRG-NU208', 'Cylindrical roller bearing NU208', 'Bearings', 18.9, 0],
  [4, 'FST-M8X40-A2', 'Hex bolt M8x40 A2 stainless', 'Fasteners', 0.35, 0],
  [5, 'FST-M10X60-A4', 'Hex bolt M10x60 A4 stainless', 'Fasteners', 0.72, 0],
  [6, 'FST-NUT-M8', 'Nylock nut M8', 'Fasteners', 0.12, 0],
  [7, 'FST-WSH-M10', 'Flat washer M10', 'Fasteners', 0.05, 0],
  [8, 'HYD-HOSE-12-2M', 'Hydraulic hose 1/2 inch 2 m', 'Hydraulics', 42.5, 0],
  [9, 'HYD-CYL-50-200', 'Hydraulic cylinder 50x200', 'Hydraulics', 385, 0],
  [10, 'HYD-PUMP-GP2', 'Gear pump GP2', 'Hydraulics', 612, 0],
  [11, 'HYD-FIT-90', 'Elbow fitting 90 degree', 'Hydraulics', 6.8, 0],
  [12, 'ELC-CON-24V', 'Contactor 24V 3-pole', 'Electrical', 38.2, 0],
  [13, 'ELC-MCB-16A', 'Circuit breaker 16A', 'Electrical', 12.6, 0],
  [14, 'ELC-CBL-3G15', 'Cable 3G1.5 (50 m)', 'Electrical', 64, 0],
  [15, 'ELC-SENS-PRX', 'Proximity sensor M12', 'Electrical', 29.9, 0],
  [16, 'ELC-PSU-24V10A', 'Power supply 24V 10A', 'Electrical', 118, 0],
  [17, 'TLS-DRL-HSS10', 'HSS drill bit 10 mm', 'Tools', 7.45, 0],
  [18, 'TLS-WRN-SET', 'Combination wrench set', 'Tools', 89, 0],
  [19, 'TLS-GRN-125', 'Angle grinder disc 125 mm', 'Tools', 2.35, 0],
  [20, 'TLS-TQW-200', 'Torque wrench 200 Nm', 'Tools', 245, 0],
  [21, 'SEL-ORING-NBR-50', 'O-ring NBR 50 mm', 'Seals', 0.95, 0],
  [22, 'SEL-GSK-FLG-DN50', 'Flange gasket DN50', 'Seals', 3.4, 0],
  [23, 'SEL-OILSL-35', 'Oil seal 35x52x7', 'Seals', 2.8, 0],
  [24, 'SEL-PTFE-TAPE', 'PTFE thread tape 12 m', 'Seals', 0.85, 0],
  [25, 'BRG-PILL-UCP205', 'Pillow block UCP205', 'Bearings', 22.5, 0],
  [26, 'FST-ANCH-M12', 'Wedge anchor M12', 'Fasteners', 1.45, 0],
  [27, 'HYD-VALVE-DCV', 'Directional control valve', 'Hydraulics', 164, 0],
  [28, 'ELC-MOT-15KW', 'Electric motor 1.5 kW', 'Electrical', 210, 1],
  [29, 'TLS-CALIP-150', 'Digital caliper 150 mm', 'Tools', 34, 0],
  [30, 'SEL-VITON-80', 'Viton O-ring 80 mm', 'Seals', 2.1, 1]
]

// ---------------------------------------------------------------- inventory

// [WarehouseID, ProductID] -> [QtyOnHand, ReorderLevel] : the three below-reorder anomalies
const LOW_STOCK = new Map<string, [number, number]>([
  ['1:9', [4, 10]],
  ['2:3', [12, 25]],
  ['3:18', [0, 50]]
])

function buildInventory(): Cell[][] {
  const rows: Cell[][] = []
  for (let wh = 1; wh <= WAREHOUSES.length; wh++) {
    for (let p = 1; p <= PRODUCTS.length; p++) {
      const key = `${wh}:${p}`
      const low = LOW_STOCK.get(key)
      if ((p + wh) % 4 === 0 && !low) continue
      const reorder = 40 + ((p * 7) % 50)
      const qty = reorder + 30 + ((p * 37 + wh * 11) % 300)
      rows.push(low ? [wh, p, low[0], low[1]] : [wh, p, qty, reorder])
    }
  }
  return rows
}

// ---------------------------------------------------------------- orders, lines, invoices

const ORDER_DATES: string[] = [
  '2026-01-07', '2026-01-14', '2026-01-22', '2026-01-29', '2026-02-04', '2026-02-12', '2026-02-19', '2026-02-26',
  '2026-03-03', '2026-03-10', '2026-03-17', '2026-03-24', '2026-03-31', '2026-04-07', '2026-04-14', '2026-04-22',
  '2026-04-29', '2026-05-06', '2026-05-13', '2026-05-20', '2026-05-27', '2026-06-03', '2026-06-10', '2026-06-17',
  '2026-06-24', '2026-07-01', '2026-07-08', '2026-07-15', '2026-07-22', '2026-07-29', '2026-08-05', '2026-08-12',
  '2026-08-19', '2026-08-26', '2026-09-02', '2026-09-09', '2026-09-16', '2026-09-23', '2026-09-30', '2026-10-06',
  '2026-10-12', '2026-10-16', '2026-10-20', '2026-10-24', '2026-10-28', '2026-11-02', '2026-11-06', '2026-11-10',
  '2026-11-13', '2026-11-17', '2026-11-20', '2026-11-23', '2026-11-26', '2026-11-30', '2026-12-02', '2026-12-04',
  '2026-12-06', '2026-12-08', '2026-12-09', '2026-12-10'
]

const CANCELLED = new Set([9, 25, 41, 52, 58])
const OPEN = new Set([50, 51, 53, 54, 55, 56, 57, 59, 60])
const FAILED = new Set([12, 38])
const PENDING = new Set([20, 31, 44])
const NO_INVOICE_SHIPPED = 49
const NO_LINES = 57
const DUP_CUSTOMER_ORDERS = new Set([40, 47]) // belong to the duplicate customer 22

function orderStatus(id: number): string {
  if (CANCELLED.has(id)) return 'Cancelled'
  if (OPEN.has(id)) return 'Open'
  if (id >= 33 && id <= 49) return 'Shipped'
  return 'Invoiced'
}

interface Line {
  orderId: number
  productId: number
  qty: number
  priceCents: number
}

const cents = (n: number): number => Math.round(n * 100)
const fromCents = (c: number): number => c / 100

function buildOrders(): { orders: Cell[][]; lines: Cell[][]; invoices: Cell[][] } {
  const orders: Cell[][] = []
  const allLines: Line[] = []

  for (let i = 0; i < ORDER_DATES.length; i++) {
    const id = i + 1
    const date = ORDER_DATES[i]
    const customer = DUP_CUSTOMER_ORDERS.has(id) ? 22 : ((id * 5) % 21) + 1
    const wh = ((id * 3) % 4) + 1
    const sync = FAILED.has(id) ? 'Failed' : PENDING.has(id) ? 'Pending' : 'Synced'
    const syncedAt = sync === 'Synced' ? addDays(date, 1) : null
    orders.push([id, customer, wh, date, orderStatus(id), sync, syncedAt])

    if (id === NO_LINES) continue
    const n = 2 + (id % 2 === 0 ? 1 : 0) + (id % 7 === 0 ? 1 : 0)
    for (let k = 0; k < n; k++) {
      const pid = ((id * 5 + k * 9) % 28) + 1 // products 29 and 30 are never ordered
      const price = PRODUCTS[pid - 1][4] as number
      const mult = price < 5 ? 50 : price < 50 ? 10 : 1
      const qty = (1 + ((id * 3 + k * 7) % 10)) * mult
      let priceCents = cents(price)
      if (id === 10 && k === 1) priceCents = cents(Math.round(price * 1.15 * 100) / 100) // line price anomaly
      allLines.push({ orderId: id, productId: pid, qty, priceCents })
    }
  }

  const lines: Cell[][] = allLines.map((l, idx) => [idx + 1, l.orderId, l.productId, l.qty, fromCents(l.priceCents)])

  const totals = new Map<number, number>()
  for (const l of allLines) totals.set(l.orderId, (totals.get(l.orderId) ?? 0) + l.qty * l.priceCents)

  const invoices: Cell[][] = []
  let invId = 0
  for (const o of orders) {
    const oid = o[0] as number
    const status = o[4] as string
    if (status !== 'Invoiced' && status !== 'Shipped') continue
    if (oid === NO_INVOICE_SHIPPED) continue
    let amount = totals.get(oid) ?? 0
    if (oid === 14) amount += 12500 // invoice higher than lines
    if (oid === 33) amount = Math.round(amount * 0.9) // invoice lower than lines
    const issued = addDays(o[3] as string, 3)
    let paid: string | null
    if (oid === 21) paid = addDays(issued, -4) // paid before issued
    else if (oid === 35) paid = null // unpaid invoice for a customer with NULL Email (CustomerID 8)
    else if (issued < '2026-10-15' && oid % 6 !== 0) paid = addDays(issued, 12 + (oid % 17))
    else paid = null
    invId += 1
    invoices.push([invId, oid, fromCents(amount), issued, paid])
  }
  return { orders, lines, invoices }
}

const built = buildOrders()

// ---------------------------------------------------------------- table definitions (FK-dependency order)

const TABLES: TableDef[] = [
  {
    name: 'Warehouses',
    cols: [int('WarehouseID'), text('Name', 100), text('City', 60), text('Country', 40)],
    pk: ['WarehouseID'],
    rows: WAREHOUSES
  },
  {
    name: 'Customers',
    cols: [
      int('CustomerID'), text('Name', 100), text('Country', 40), text('Segment', 20),
      money('CreditLimit'), text('Email', 120, true), date('CreatedAt')
    ],
    pk: ['CustomerID'],
    rows: CUSTOMERS
  },
  {
    name: 'Products',
    cols: [int('ProductID'), text('SKU', 30), text('Name', 100), text('Category', 40), money('UnitPrice'), int('Discontinued')],
    pk: ['ProductID'],
    unique: [['SKU']],
    rows: PRODUCTS
  },
  {
    name: 'Inventory',
    cols: [int('WarehouseID'), int('ProductID'), int('QtyOnHand'), int('ReorderLevel')],
    pk: ['WarehouseID', 'ProductID'],
    fks: [
      { cols: ['WarehouseID'], ref: 'Warehouses', refCols: ['WarehouseID'] },
      { cols: ['ProductID'], ref: 'Products', refCols: ['ProductID'] }
    ],
    rows: buildInventory()
  },
  {
    name: 'Orders',
    cols: [
      int('OrderID'), int('CustomerID'), int('WarehouseID'), date('OrderDate'),
      text('Status', 20), text('SyncStatus', 20), date('SyncedAt', true)
    ],
    pk: ['OrderID'],
    fks: [
      { cols: ['CustomerID'], ref: 'Customers', refCols: ['CustomerID'] },
      { cols: ['WarehouseID'], ref: 'Warehouses', refCols: ['WarehouseID'] }
    ],
    rows: built.orders
  },
  {
    name: 'OrderLines',
    cols: [int('OrderLineID'), int('OrderID'), int('ProductID'), int('Qty'), money('UnitPrice')],
    pk: ['OrderLineID'],
    fks: [
      { cols: ['OrderID'], ref: 'Orders', refCols: ['OrderID'] },
      { cols: ['ProductID'], ref: 'Products', refCols: ['ProductID'] }
    ],
    rows: built.lines
  },
  {
    name: 'Invoices',
    cols: [int('InvoiceID'), int('OrderID'), money('Amount'), date('IssuedDate'), date('PaidDate', true)],
    pk: ['InvoiceID'],
    fks: [{ cols: ['OrderID'], ref: 'Orders', refCols: ['OrderID'] }],
    rows: built.invoices
  }
]

// ---------------------------------------------------------------- SQL generation

function typeSql(c: Col, d: Dialect): string {
  switch (c.type) {
    case 'int':
      return d === 'mssql' ? 'INT' : 'INTEGER'
    case 'text':
      return d === 'mssql' ? `NVARCHAR(${c.len ?? 100})` : `VARCHAR(${c.len ?? 100})`
    case 'money':
      return d === 'mssql' ? 'DECIMAL(12,2)' : 'NUMERIC(12,2)'
    case 'date':
      return 'DATE'
  }
}

function createTable(t: TableDef, d: Dialect): string {
  const lines: string[] = t.cols.map((c) => `  ${c.name} ${typeSql(c, d)} ${c.nullable ? 'NULL' : 'NOT NULL'}`)
  lines.push(`  CONSTRAINT PK_${t.name} PRIMARY KEY (${t.pk.join(', ')})`)
  for (const u of t.unique ?? []) lines.push(`  CONSTRAINT UQ_${t.name}_${u.join('_')} UNIQUE (${u.join(', ')})`)
  for (const f of t.fks ?? [])
    lines.push(`  CONSTRAINT FK_${t.name}_${f.cols.join('_')} FOREIGN KEY (${f.cols.join(', ')}) REFERENCES ${f.ref} (${f.refCols.join(', ')})`)
  return `CREATE TABLE ${t.name} (\n${lines.join(',\n')}\n)`
}

function literal(v: Cell, c: Col, d: Dialect): string {
  if (v === null) return 'NULL'
  switch (c.type) {
    case 'int':
      return String(v)
    case 'money':
      return Number(v).toFixed(2)
    case 'date':
      return `'${String(v)}'`
    case 'text':
      return `${d === 'mssql' ? 'N' : ''}'${String(v).replace(/'/g, "''")}'`
  }
}

function insertStatements(t: TableDef, d: Dialect): string[] {
  const out: string[] = []
  const colList = t.cols.map((c) => c.name).join(', ')
  for (let i = 0; i < t.rows.length; i += 100) {
    const chunk = t.rows.slice(i, i + 100)
    const values = chunk.map((r) => `(${r.map((v, j) => literal(v, t.cols[j], d)).join(', ')})`)
    out.push(`INSERT INTO ${t.name} (${colList}) VALUES\n${values.join(',\n')}`)
  }
  return out
}

/** CREATE TABLE statements in FK-dependency order. */
export function ddl(d: Dialect): string[] {
  return TABLES.map((t) => createTable(t, d))
}

/** INSERT statements (<= 100 rows each) in FK-dependency order. */
export function seed(d: Dialect): string[] {
  return TABLES.flatMap((t) => insertStatements(t, d))
}

/** DROP statements in reverse FK order. */
export function dropAll(d: Dialect): string[] {
  return [...TABLES].reverse().map((t) => (d === 'mssql' ? `DROP TABLE IF EXISTS ${t.name}` : `DROP TABLE IF EXISTS ${t.name} CASCADE`))
}
