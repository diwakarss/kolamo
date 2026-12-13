// Live SQL Server verification. SKIPPED unless SSG_MSSQL_SERVER is set.
//
//   SSG_MSSQL_SERVER=localhost\SQLEXPRESS SSG_MSSQL_USER=sa SSG_MSSQL_PASSWORD=... npm run test:mssql
//   SSG_MSSQL_SERVER="(localdb)\MSSQLLocalDB" SSG_MSSQL_TRUSTED=1 npm run test:mssql   (needs msnodesqlv8)
//
// Optional: SSG_MSSQL_DATABASE (default SqlGuideVerify), SSG_MSSQL_PORT, SSG_MSSQL_ENCRYPT=1.
// The database is created if missing and RESET (dropped tables recreated + reseeded) before the checks.
//
// What it proves, per item: (1) schema/seed row counts equal PGlite's; (2) every exercise and scenario
// `solution.mssql` runs and returns the same result as `solution.pglite` under the grader's own comparison
// rules; (3) every lesson example (`tsql ?? sql`) executes without a SQL Server error.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EXERCISES } from '../src/main/corpus/exercises'
import { SCENARIOS } from '../src/main/corpus/scenarios'
import { LESSONS } from '../src/main/corpus/lessons'
import { dbConnectMssql, dbReset, dbUse, runQuery } from '../src/main/db/registry'
import { pgInit, pgReady } from '../src/main/db/pglite'
import { compareResults } from '../src/main/services/grader'
import type { MssqlConfig } from '../src/shared/ipc'

const server = process.env['SSG_MSSQL_SERVER']
const TABLES = ['Warehouses', 'Customers', 'Products', 'Inventory', 'Orders', 'OrderLines', 'Invoices']

function cfg(): MssqlConfig {
  const e = process.env
  return {
    server: server as string,
    database: e['SSG_MSSQL_DATABASE'] || 'SqlGuideVerify',
    port: e['SSG_MSSQL_PORT'] ? Number(e['SSG_MSSQL_PORT']) : undefined,
    user: e['SSG_MSSQL_USER'],
    password: e['SSG_MSSQL_PASSWORD'],
    trusted: e['SSG_MSSQL_TRUSTED'] === '1',
    encrypt: e['SSG_MSSQL_ENCRYPT'] === '1'
  }
}

async function onEngine(d: 'mssql' | 'pglite', sql: string) {
  await dbUse(d)
  return runQuery(sql)
}

describe.skipIf(!server)('live SQL Server', () => {
  beforeAll(async () => {
    pgInit()
    await pgReady()
    const st = await dbConnectMssql(cfg())
    if (!st.mssql.connected) throw new Error(`Could not connect to SQL Server: ${st.mssql.error}`)
    await dbUse('mssql')
    const st2 = await dbReset() // active engine is mssql -> drop, recreate, reseed
    if (st2.mssql.error) throw new Error(`Reset failed: ${st2.mssql.error}`)
  }, 120000)

  afterAll(async () => {
    await dbUse('pglite')
  })

  it('seed row counts match PGlite', async () => {
    for (const t of TABLES) {
      const sql = `SELECT COUNT(*) AS n FROM ${t}`
      const [ms] = await onEngine('mssql', sql)
      const [pg] = await onEngine('pglite', sql)
      expect(ms.error, t).toBeUndefined()
      expect(Number(ms.rows[0][0]), t).toBe(Number(pg.rows[0][0]))
    }
  })

  describe('exercise + scenario solutions: mssql result equals pglite result', () => {
    for (const ex of [...EXERCISES, ...SCENARIOS]) {
      it(ex.id, async () => {
        const ms = (await onEngine('mssql', ex.solution.mssql))[0]
        const pg = (await onEngine('pglite', ex.solution.pglite))[0]
        expect(ms.error, `mssql error in ${ex.id}`).toBeUndefined()
        expect(pg.error, `pglite error in ${ex.id}`).toBeUndefined()
        const cmp = compareResults(pg, ms, ex.orderMatters)
        expect(cmp.pass, `${ex.id}: ${cmp.message}`).toBe(true)
      })
    }
  })

  describe('lesson examples execute on SQL Server (tsql ?? sql)', () => {
    for (const lesson of LESSONS) {
      for (const [i, ex] of lesson.examples.entries()) {
        it(`${lesson.id} #${i + 1} ${ex.title}`, async () => {
          // Examples that use a three-part name hard-code the app's default database (SqlGuide);
          // point them at the database this run actually uses.
          const rs = await onEngine('mssql', (ex.tsql ?? ex.sql).replace(/\bSqlGuide\.dbo\./g, `[${cfg().database}].dbo.`))
          const err = rs.find((r) => r.error)?.error
          expect(err).toBeUndefined()
        })
      }
    }
  })
})
