import { PGlite } from '@electric-sql/pglite'
import type { QueryResult } from '../../shared/ipc'
import { ddl, dropAll, seed } from './schema'

let dataDirPath: string | undefined
let db: PGlite | null = null
let starting: Promise<PGlite> | null = null

/** Optionally call before first use to persist the database in a directory (default: in-memory). */
export function pgInit(dataDir?: string): void {
  dataDirPath = dataDir
  const old = db
  db = null
  starting = null
  if (old) void old.close().catch(() => undefined)
}

async function runAll(inst: PGlite, statements: string[]): Promise<void> {
  for (const s of statements) await inst.exec(s)
}

async function open(): Promise<PGlite> {
  const inst = dataDirPath ? new PGlite(dataDirPath) : new PGlite()
  await inst.waitReady
  const r = await inst.query<{ present: boolean }>("SELECT to_regclass('public.customers') IS NOT NULL AS present")
  if (!r.rows[0]?.present) await runAll(inst, [...ddl('pglite'), ...seed('pglite')])
  return inst
}

async function getDb(): Promise<PGlite> {
  if (!starting) {
    starting = open().then(
      (inst) => {
        db = inst
        return inst
      },
      (e) => {
        starting = null
        throw e
      }
    )
  }
  return starting
}

/** Lazily creates the instance and seeds the practice schema when missing. */
export async function pgReady(): Promise<void> {
  await getDb()
}

interface PgExecResult {
  rows: unknown[]
  fields: { name: string }[]
  affectedRows?: number
}

function errMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e)
}

// Return numbers (not strings/BigInt) for NUMERIC (1700) and INT8 (20).
const EXEC_OPTIONS = {
  rowMode: 'array',
  parsers: { 1700: (v: string) => Number(v), 20: (v: string) => Number(v) }
} as unknown as Parameters<PGlite['exec']>[1]

export async function pgQuery(sql: string): Promise<QueryResult[]> {
  const started = Date.now()
  try {
    const inst = await getDb()
    const results = (await inst.exec(sql, EXEC_OPTIONS)) as unknown as PgExecResult[]
    const durationMs = Date.now() - started
    const out: QueryResult[] = []
    let affected = 0
    for (const r of results) {
      affected += r.affectedRows ?? 0
      if (!r.fields || r.fields.length === 0) continue
      const columns = r.fields.map((f) => f.name)
      const rows = r.rows.map((row) => (Array.isArray(row) ? row : columns.map((c) => (row as Record<string, unknown>)[c])))
      out.push({ columns, rows, rowCount: rows.length, durationMs, dialect: 'pglite' })
    }
    if (out.length === 0) out.push({ columns: [], rows: [], rowCount: affected, durationMs, dialect: 'pglite' })
    return out
  } catch (e) {
    return [{ columns: [], rows: [], rowCount: 0, durationMs: Date.now() - started, dialect: 'pglite', error: errMessage(e) }]
  }
}

/** Drops and reseeds the practice schema. */
export async function pgReset(): Promise<void> {
  const inst = await getDb()
  await runAll(inst, [...dropAll('pglite'), ...ddl('pglite'), ...seed('pglite')])
}
