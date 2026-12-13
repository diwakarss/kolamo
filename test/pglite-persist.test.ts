import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { pgInit, pgQuery, pgReady } from '../src/main/db/pglite'

it('persists the practice database in a data directory and reopens without reseeding', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ssg-pg-'))
  try {
    pgInit(join(dir, 'pgdata'))
    await pgReady()
    await pgQuery('UPDATE Warehouses SET City = \'Persisted\' WHERE WarehouseID = 1')
    pgInit(undefined) // closes the first instance
    await new Promise((r) => setTimeout(r, 300))
    pgInit(join(dir, 'pgdata'))
    const r = await pgQuery('SELECT City FROM Warehouses WHERE WarehouseID = 1')
    expect(r[0].error).toBeUndefined()
    expect(r[0].rows[0][0]).toBe('Persisted')
  } finally {
    pgInit(undefined)
    await new Promise((r) => setTimeout(r, 300))
    rmSync(dir, { recursive: true, force: true })
  }
})
