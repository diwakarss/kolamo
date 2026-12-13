import { beforeAll, describe, expect, it } from 'vitest'
import { LESSONS } from '../src/main/corpus/lessons'
import { EXERCISES } from '../src/main/corpus/exercises'
import { SCENARIOS } from '../src/main/corpus/scenarios'
import { pgInit, pgQuery, pgReady, pgReset } from '../src/main/db/pglite'
import type { QueryResult } from '../src/shared/ipc'

// Exercises whose canonical solution legitimately returns zero rows on the seed data.
// Keep this list short and explain each entry.
const EMPTY_OK = new Set<string>([])

const TABLES = ['Warehouses', 'Customers', 'Products', 'Inventory', 'Orders', 'OrderLines', 'Invoices']

async function counts(): Promise<Record<string, number>> {
  const out: Record<string, number> = {}
  for (const t of TABLES) {
    const r = await pgQuery(`SELECT COUNT(*)::int AS n FROM ${t}`)
    out[t] = Number(r[0].rows[0][0])
  }
  return out
}

function firstError(rs: QueryResult[]): string | undefined {
  return rs.find((r) => r.error)?.error
}

const isModifying = (sql: string): boolean => /\b(INSERT|UPDATE|DELETE|MERGE|TRUNCATE|DROP|ALTER|CREATE)\b/i.test(sql)

beforeAll(async () => {
  pgInit() // fresh in-memory instance
  await pgReady()
})

describe('lesson examples (pglite path)', () => {
  for (const lesson of LESSONS) {
    for (const [i, ex] of lesson.examples.entries()) {
      it(`${lesson.id} #${i + 1} ${ex.title}`, async () => {
        // data-modifying examples run in a transaction that is rolled back so later tests see the seed
        const sql = isModifying(ex.sql) ? `BEGIN;\n${ex.sql}\n;ROLLBACK;` : ex.sql
        const rs = await pgQuery(sql)
        expect(firstError(rs)).toBeUndefined()
      })
    }
  }
})

describe('data-modifying lesson examples leave row counts unchanged', () => {
  for (const lesson of LESSONS) {
    for (const [i, ex] of lesson.examples.entries()) {
      if (!isModifying(ex.sql)) continue
      it(`${lesson.id} #${i + 1}`, async () => {
        const before = await counts()
        const rs = await pgQuery(ex.sql)
        expect(firstError(rs)).toBeUndefined()
        expect(await counts()).toEqual(before)
      })
    }
  }
})

describe('exercise solutions (pglite)', () => {
  beforeAll(async () => {
    await pgReset() // earlier suites may have run data-modifying examples
  })

  for (const ex of EXERCISES) {
    it(`${ex.id}`, async () => {
      expect(ex.kind).toBe('exercise')
      const rs = await pgQuery(ex.solution.pglite)
      expect(firstError(rs)).toBeUndefined()
      if (!EMPTY_OK.has(ex.id)) expect(rs[rs.length - 1].rowCount).toBeGreaterThan(0)
    })
  }
})

describe('scenario solutions (pglite)', () => {
  for (const sc of SCENARIOS) {
    it(`${sc.id}`, async () => {
      expect(sc.kind).toBe('scenario')
      const rs = await pgQuery(sc.solution.pglite)
      expect(firstError(rs)).toBeUndefined()
      expect(rs[rs.length - 1].rowCount).toBeGreaterThan(0)
    })
  }
})

describe('corpus hygiene', () => {
  it('has unique ids', () => {
    const ids = [...EXERCISES, ...SCENARIOS].map((e) => e.id)
    expect(new Set(ids).size).toBe(ids.length)
    const lids = LESSONS.map((l) => l.id)
    expect(new Set(lids).size).toBe(lids.length)
  })

  // Static T-SQL sanity: constructs that do not exist in SQL Server.
  const BAD: [string, RegExp][] = [
    ['LIMIT', /\bLIMIT\s+\d/i],
    ['|| concat', /\|\|/],
    ['::cast', /::\s*[a-z]/i],
    ['ILIKE', /\bILIKE\b/i],
    ['TRUE/FALSE literal', /\b(TRUE|FALSE)\b/i],
    ['NULLS LAST/FIRST', /\bNULLS\s+(LAST|FIRST)\b/i],
    ['FETCH FIRST', /\bFETCH\s+FIRST\b/i],
    ['date + int', /\b(OrderDate|IssuedDate|PaidDate|CreatedAt|SyncedAt)\s*[+-]\s*\d/i],
    ['CURRENT_DATE', /\bCURRENT_DATE\b/i],
    ['EXTRACT(', /\bEXTRACT\s*\(/i],
    ['generate_series', /\bgenerate_series\b/i],
    ['STRING_AGG(... ORDER BY) (needs WITHIN GROUP)', /STRING_AGG\s*\([^)]*ORDER BY/i],
    ["typed literal DATE '...'/TIMESTAMP '...'/INTERVAL '...'", /\b(DATE|TIMESTAMP|INTERVAL)\s+''/i],
    ['LENGTH( (use LEN)', /\bLENGTH\s*\(/i],
    ['RECURSIVE keyword', /\bWITH\s+RECURSIVE\b/i],
    ['LATERAL', /\bLATERAL\b/i],
    ['FILTER (WHERE', /\bFILTER\s*\(\s*WHERE/i],
    ['DATE_TRUNC/TO_CHAR/NOW()', /\b(DATE_TRUNC|TO_CHAR|NOW\s*\(\))/i],
    ['POSITION( / SUBSTRING FROM', /\bPOSITION\s*\(|\bSUBSTRING\s*\([^)]*\bFROM\b/i],
    ['RETURNING / ON CONFLICT', /\b(RETURNING|ON\s+CONFLICT)\b/i],
    ['CREATE TEMP TABLE', /\bCREATE\s+TEMP(ORARY)?\s+TABLE\b/i],
    ['regex operator ~', /\s~\*?\s/],
    ['EXCEPT/INTERSECT ALL', /\b(EXCEPT|INTERSECT)\s+ALL\b/i],
    ['BOOLEAN/TEXT type', /\bAS\s+(BOOLEAN|TEXT)\b/i]
  ]
  function strip(s: string): string {
    return s.replace(/'(?:[^']|'')*'/g, "''").replace(/--[^\n]*/g, '')
  }
  const tsqls: [string, string][] = [
    ...[...EXERCISES, ...SCENARIOS].map((e) => [`${e.id} (solution.mssql)`, e.solution.mssql] as [string, string]),
    ...LESSONS.flatMap((l) => l.examples.map((e, i) => [`${l.id} #${i + 1} (tsql ?? sql)`, e.tsql ?? e.sql] as [string, string]))
  ]
  it('static detector flags known Postgres-only forms', () => {
    for (const bad of ['SELECT 1 LIMIT 5', "SELECT a || b", 'SELECT x::int', "SELECT DATE '2026-01-01'", 'SELECT LENGTH(x)']) {
      expect(BAD.some(([, re]) => re.test(strip(bad)))).toBe(true)
    }
  })

  for (const [name, sql] of tsqls) {
    it(`no Postgres-only syntax in ${name}`, () => {
      const s = strip(sql)
      for (const [label, re] of BAD) expect(re.test(s), `${label} in ${name}`).toBe(false)
    })
  }
})
