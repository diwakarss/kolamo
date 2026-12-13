import { describe, expect, it, vi } from 'vitest'

// grader imports the registry (database) and the corpus; neither is needed for the pure comparison tests.
vi.mock('../src/main/db/registry', () => ({
  activeDialect: () => 'pglite',
  runQuery: vi.fn(async () => [])
}))
vi.mock('../src/main/corpus/exercises', () => ({ EXERCISES: [] }))
vi.mock('../src/main/corpus/scenarios', () => ({ SCENARIOS: [] }))

import { checkGradable, compareResults } from '../src/main/services/grader'
import type { QueryResult } from '../src/shared/ipc'

function res(columns: string[], rows: unknown[][], error?: string): QueryResult {
  return { columns, rows, rowCount: rows.length, durationMs: 1, dialect: 'pglite', error }
}

describe('compareResults', () => {
  it('passes identical results', () => {
    const a = res(['id', 'name'], [[1, 'a'], [2, 'b']])
    expect(compareResults(a, res(['id', 'name'], [[1, 'a'], [2, 'b']]), true).pass).toBe(true)
  })

  it('ignores column name case and does not fail on different names', () => {
    const r = compareResults(res(['CustomerID'], [[1]]), res(['customerid'], [[1]]), false)
    expect(r.pass).toBe(true)
  })

  it('fails on a different column count', () => {
    const r = compareResults(res(['a', 'b'], [[1, 2]]), res(['a'], [[1]]), false)
    expect(r.pass).toBe(false)
    expect(r.message).toMatch(/column/i)
  })

  it('fails on a different row count', () => {
    const r = compareResults(res(['a'], [[1], [2]]), res(['a'], [[1]]), false)
    expect(r.pass).toBe(false)
    expect(r.message).toMatch(/row/i)
  })

  it('uses a numeric tolerance of 0.005', () => {
    expect(compareResults(res(['x'], [[10.0]]), res(['x'], [[10.004]]), false).pass).toBe(true)
    expect(compareResults(res(['x'], [[10.0]]), res(['x'], [[10.02]]), false).pass).toBe(false)
  })

  it('compares numeric strings with numbers', () => {
    expect(compareResults(res(['x'], [['12.50']]), res(['x'], [[12.5]]), false).pass).toBe(true)
  })

  it('treats null only as equal to null', () => {
    expect(compareResults(res(['x'], [[null]]), res(['x'], [[null]]), false).pass).toBe(true)
    expect(compareResults(res(['x'], [[null]]), res(['x'], [[0]]), false).pass).toBe(false)
  })

  it('ignores row order when orderMatters is false', () => {
    const e = res(['a'], [[1], [2], [3]])
    expect(compareResults(e, res(['a'], [[3], [1], [2]]), false).pass).toBe(true)
  })

  it('fails on row order when orderMatters is true and mentions ORDER BY', () => {
    const e = res(['a'], [[1], [2], [3]])
    const r = compareResults(e, res(['a'], [[3], [1], [2]]), true)
    expect(r.pass).toBe(false)
    expect(r.message).toMatch(/order/i)
  })

  it('handles duplicate rows as a multiset', () => {
    const e = res(['a'], [[1], [1], [2]])
    expect(compareResults(e, res(['a'], [[1], [2], [2]]), false).pass).toBe(false)
    expect(compareResults(e, res(['a'], [[2], [1], [1]]), false).pass).toBe(true)
  })

  it('reports the first differing row', () => {
    const r = compareResults(res(['a'], [[1], [2]]), res(['a'], [[1], [9]]), true)
    expect(r.pass).toBe(false)
    expect(r.message).toContain('row 2')
  })

  it('surfaces SQL errors', () => {
    const r = compareResults(res(['a'], [[1]]), res([], [], 'relation "x" does not exist'), false)
    expect(r.pass).toBe(false)
    expect(r.message).toContain('relation "x" does not exist')
  })
})

describe('checkGradable', () => {
  it('accepts SELECT and WITH', () => {
    expect(checkGradable('SELECT * FROM Customers;')).toBeNull()
    expect(checkGradable(';WITH c AS (SELECT 1 AS x) SELECT x FROM c')).toBeNull() // T-SQL leading semicolon
    expect(checkGradable('-- hi\nWITH c AS (SELECT 1 AS x) SELECT x FROM c')).toBeNull()
  })

  it('rejects multiple statements, DML, DDL and GO', () => {
    expect(checkGradable('SELECT 1; SELECT 2')).not.toBeNull()
    expect(checkGradable('DELETE FROM Orders')).not.toBeNull()
    expect(checkGradable('SELECT * INTO t FROM Orders')).not.toBeNull()
    expect(checkGradable('SELECT 1\nGO\nSELECT 2')).not.toBeNull()
    expect(checkGradable('   ')).not.toBeNull()
  })

  it('is not fooled by keywords inside strings or semicolons in strings', () => {
    expect(checkGradable("SELECT 'a;b' AS x, 'delete' AS y")).toBeNull()
  })
})
