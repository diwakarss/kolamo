import { beforeAll, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { ddl, dropAll, seed } from '../src/main/db/schema'

let db: PGlite

async function count(sql: string): Promise<number> {
  const r = await db.query<{ n: number }>(sql)
  return Number(r.rows[0].n)
}

beforeAll(async () => {
  db = new PGlite()
  await db.waitReady
  for (const s of [...ddl('pglite'), ...seed('pglite')]) await db.exec(s)
})

describe('practice schema (pglite)', () => {
  it('has the expected row counts', async () => {
    expect(await count('SELECT COUNT(*)::int AS n FROM Warehouses')).toBe(4)
    expect(await count('SELECT COUNT(*)::int AS n FROM Customers')).toBe(25)
    expect(await count('SELECT COUNT(*)::int AS n FROM Products')).toBe(30)
    expect(await count('SELECT COUNT(*)::int AS n FROM Orders')).toBe(60)
    expect(await count('SELECT COUNT(*)::int AS n FROM Invoices')).toBe(45)
    expect(await count('SELECT COUNT(*)::int AS n FROM OrderLines')).toBeGreaterThan(120)
    expect(await count('SELECT COUNT(*)::int AS n FROM Inventory')).toBeGreaterThan(60)
  })

  it('keeps all order dates in 2026', async () => {
    expect(await count("SELECT COUNT(*)::int AS n FROM Orders WHERE OrderDate < DATE '2026-01-01' OR OrderDate > DATE '2026-12-31'")).toBe(0)
  })

  it('anomaly: 3 customers with no orders', async () => {
    expect(
      await count('SELECT COUNT(*)::int AS n FROM Customers c LEFT JOIN Orders o ON o.CustomerID = c.CustomerID WHERE o.OrderID IS NULL')
    ).toBe(3)
  })

  it('anomaly: 2 Failed and 3 Pending sync orders older than 7 days before 2026-12-01', async () => {
    expect(await count("SELECT COUNT(*)::int AS n FROM Orders WHERE SyncStatus = 'Failed' AND OrderDate < DATE '2026-11-24'")).toBe(2)
    expect(await count("SELECT COUNT(*)::int AS n FROM Orders WHERE SyncStatus = 'Pending' AND OrderDate < DATE '2026-11-24'")).toBe(3)
    expect(await count("SELECT COUNT(*)::int AS n FROM Orders WHERE SyncStatus IN ('Failed','Pending')")).toBe(5)
  })

  it('anomaly: 2 invoices whose Amount differs from the sum of the order lines', async () => {
    expect(
      await count(
        `SELECT COUNT(*)::int AS n FROM Invoices i
         JOIN (SELECT OrderID, SUM(Qty * UnitPrice) AS t FROM OrderLines GROUP BY OrderID) l ON l.OrderID = i.OrderID
         WHERE ABS(i.Amount - l.t) > 0.005`
      )
    ).toBe(2)
  })

  it('anomaly: 1 Shipped order with no invoice', async () => {
    expect(
      await count(
        `SELECT COUNT(*)::int AS n FROM Orders o LEFT JOIN Invoices i ON i.OrderID = o.OrderID
         WHERE o.Status = 'Shipped' AND i.InvoiceID IS NULL`
      )
    ).toBe(1)
  })

  it('anomaly: 1 duplicate customer (same Name + Country)', async () => {
    expect(
      await count('SELECT COUNT(*)::int AS n FROM (SELECT Name, Country FROM Customers GROUP BY Name, Country HAVING COUNT(*) > 1) d')
    ).toBe(1)
  })

  it('anomaly: 2 customers with NULL Email', async () => {
    expect(await count('SELECT COUNT(*)::int AS n FROM Customers WHERE Email IS NULL')).toBe(2)
  })

  it('anomaly: 1 order with no lines', async () => {
    expect(
      await count('SELECT COUNT(*)::int AS n FROM Orders o LEFT JOIN OrderLines l ON l.OrderID = o.OrderID WHERE l.OrderLineID IS NULL')
    ).toBe(1)
  })

  it('anomaly: 2 products never ordered', async () => {
    expect(
      await count('SELECT COUNT(*)::int AS n FROM Products p LEFT JOIN OrderLines l ON l.ProductID = p.ProductID WHERE l.OrderLineID IS NULL')
    ).toBe(2)
  })

  it('anomaly: 3 inventory rows below ReorderLevel', async () => {
    expect(await count('SELECT COUNT(*)::int AS n FROM Inventory WHERE QtyOnHand < ReorderLevel')).toBe(3)
  })

  it('anomaly: 1 order line whose UnitPrice differs from the product price', async () => {
    expect(
      await count('SELECT COUNT(*)::int AS n FROM OrderLines l JOIN Products p ON p.ProductID = l.ProductID WHERE l.UnitPrice <> p.UnitPrice')
    ).toBe(1)
  })

  it('anomaly: 1 invoice paid before it was issued', async () => {
    expect(await count('SELECT COUNT(*)::int AS n FROM Invoices WHERE PaidDate < IssuedDate')).toBe(1)
  })

  it('enforces foreign keys', async () => {
    await expect(db.exec('INSERT INTO OrderLines (OrderLineID, OrderID, ProductID, Qty, UnitPrice) VALUES (99999, 99999, 1, 1, 1.00)')).rejects.toThrow()
  })
})

describe('schema generation', () => {
  it('chunks inserts to at most 100 rows', () => {
    for (const d of ['pglite', 'mssql'] as const) {
      for (const s of seed(d)) {
        const rows = s.split('\n').length - 1 // first line is the INSERT header
        expect(rows).toBeLessThanOrEqual(100)
      }
    }
  })

  it('uses N-prefixed strings for mssql only', () => {
    expect(seed('mssql').join('\n')).toContain("N'Göteborg Central'")
    expect(seed('pglite').join('\n')).not.toContain("N'")
  })

  it('dropAll then ddl+seed rebuilds the schema', async () => {
    for (const s of dropAll('pglite')) await db.exec(s)
    for (const s of [...ddl('pglite'), ...seed('pglite')]) await db.exec(s)
    expect(await count('SELECT COUNT(*)::int AS n FROM Customers')).toBe(25)
  })
})
