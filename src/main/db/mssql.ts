import * as mssqlModule from 'mssql'
import type { MssqlConfig, QueryResult } from '../../shared/ipc'
import { ddl, dropAll, seed } from './schema'

// Minimal structural types so we do not depend on the exact @types/mssql shapes.
interface MsRequest {
  arrayRowMode: boolean
  query(q: string): Promise<{ recordsets: unknown; rowsAffected: number[] }>
}
interface MsPool {
  connect(): Promise<MsPool>
  close(): Promise<void>
  request(): MsRequest
}
interface MsDriver {
  ConnectionPool: new (cfg: Record<string, unknown>) => MsPool
}

/**
 * The ONLY place that chooses the SQL Server driver.
 * - SQL logins / remote servers: the pure-JS `tedious` driver bundled with `mssql`.
 * - Windows authentication / LocalDB ("(localdb)\\MSSQLLocalDB"): requires the native
 *   `mssql/msnodesqlv8` driver (Windows only; `npm i msnodesqlv8`). It is loaded lazily so the
 *   app still runs where it is not installed.
 */
async function loadDriver(trusted: boolean): Promise<MsDriver> {
  if (trusted) {
    const name = 'mssql/msnodesqlv8'
    try {
      const mod = (await import(/* @vite-ignore */ name)) as unknown as { default?: MsDriver } & Partial<MsDriver>
      const drv = mod.ConnectionPool ? (mod as MsDriver) : mod.default
      if (drv) return drv
    } catch {
      /* fall through */
    }
    throw new Error(
      'Windows authentication needs the native driver "mssql/msnodesqlv8" (Windows only, npm i msnodesqlv8). Use a SQL login instead, or install it.'
    )
  }
  const mod = mssqlModule as unknown as { default?: MsDriver } & Partial<MsDriver>
  const drv = mod.ConnectionPool ? (mod as MsDriver) : mod.default
  if (!drv) throw new Error('Could not load the mssql driver')
  return drv
}

function buildConfig(cfg: MssqlConfig, database: string): Record<string, unknown> {
  const encrypt = cfg.encrypt ?? false
  if (cfg.trusted) {
    return {
      server: cfg.server,
      database,
      driver: 'msnodesqlv8',
      options: { trustedConnection: true, trustServerCertificate: true, encrypt },
      requestTimeout: 60000
    }
  }
  const [host, instance] = cfg.server.split('\\')
  const options: Record<string, unknown> = { encrypt, trustServerCertificate: true }
  if (instance && !cfg.port) options.instanceName = instance
  return {
    server: host,
    port: cfg.port,
    database,
    user: cfg.user,
    password: cfg.password,
    options,
    requestTimeout: 60000,
    connectionTimeout: 15000
  }
}

let pool: MsPool | null = null
let configured = false
let lastServer: string | undefined
let lastDatabase: string | undefined
let lastError: string | undefined

function errMessage(e: unknown): string {
  const err = e as {
    message?: string
    number?: number
    lineNumber?: number
    originalError?: { info?: { number?: number; lineNumber?: number; message?: string } }
  }
  const info = err?.originalError?.info
  const num = err?.number ?? info?.number
  const line = err?.lineNumber ?? info?.lineNumber
  const msg = err?.message ?? info?.message ?? String(e)
  const extra = [num !== undefined ? `Msg ${num}` : '', line !== undefined ? `line ${line}` : ''].filter(Boolean).join(', ')
  return extra ? `${msg} (${extra})` : msg
}

async function execAll(p: MsPool, statements: string[]): Promise<void> {
  for (const s of statements) await p.request().query(s)
}

/** Connects (creating the database and practice schema when missing). Throws on failure. */
export async function msConnect(cfg: MssqlConfig): Promise<void> {
  configured = true
  lastServer = cfg.server
  lastDatabase = cfg.database
  lastError = undefined
  await closePool()
  let master: MsPool | null = null
  try {
    const drv = await loadDriver(!!cfg.trusted)
    master = await new drv.ConnectionPool(buildConfig(cfg, 'master')).connect()
    const lit = cfg.database.replace(/'/g, "''")
    const ident = cfg.database.replace(/]/g, ']]')
    await master.request().query(`IF DB_ID(N'${lit}') IS NULL CREATE DATABASE [${ident}]`)
    await master.close()
    master = null

    const p = await new drv.ConnectionPool(buildConfig(cfg, cfg.database)).connect()
    const r = await p.request().query("SELECT OBJECT_ID(N'dbo.Customers') AS id")
    const first = (r.recordsets as unknown as Array<Array<{ id: number | null }>>)[0]?.[0]
    if (!first || first.id === null || first.id === undefined) await execAll(p, [...ddl('mssql'), ...seed('mssql')])
    pool = p
  } catch (e) {
    lastError = errMessage(e)
    if (master) await master.close().catch(() => undefined)
    throw new Error(lastError)
  }
}

async function closePool(): Promise<void> {
  const old = pool
  pool = null
  if (old) await old.close().catch(() => undefined)
}

type Recordset = unknown[][] & { columns?: unknown }

function columnNames(rs: Recordset): string[] {
  const cols = rs.columns
  if (Array.isArray(cols)) return cols.map((c) => String((c as { name?: string }).name ?? ''))
  if (cols && typeof cols === 'object') {
    return Object.entries(cols as Record<string, { index?: number; name?: string }>)
      .sort((a, b) => (a[1].index ?? 0) - (b[1].index ?? 0))
      .map(([k, v]) => v.name ?? k)
  }
  return []
}

function splitBatches(sql: string): string[] {
  return sql
    .split(/^[ \t]*GO[ \t]*\r?$/gim)
    .map((b) => b.trim())
    .filter((b) => b.length > 0)
}

function errorResult(message: string, durationMs: number): QueryResult {
  return { columns: [], rows: [], rowCount: 0, durationMs, dialect: 'mssql', error: message }
}

/** Runs T-SQL split on GO lines; one QueryResult per recordset. Never throws. */
export async function msQuery(sql: string): Promise<QueryResult[]> {
  if (!pool) return [errorResult('Not connected to SQL Server. Connect from the database panel first.', 0)]
  const out: QueryResult[] = []
  let affected = 0
  for (const batch of splitBatches(sql)) {
    const started = Date.now()
    try {
      const req = pool.request()
      req.arrayRowMode = true
      const res = await req.query(batch)
      const durationMs = Date.now() - started
      affected += (res.rowsAffected ?? []).reduce((a, b) => a + b, 0)
      const sets = (Array.isArray(res.recordsets) ? res.recordsets : Object.values((res.recordsets as object) ?? {})) as Recordset[]
      for (const rs of sets) {
        const rows = Array.from(rs as unknown[][])
        out.push({ columns: columnNames(rs), rows, rowCount: rows.length, durationMs, dialect: 'mssql' })
      }
    } catch (e) {
      out.push(errorResult(errMessage(e), Date.now() - started))
    }
  }
  if (out.length === 0) out.push({ columns: [], rows: [], rowCount: affected, durationMs: 0, dialect: 'mssql' })
  return out
}

/** Drops and reseeds the practice schema in the connected database. */
export async function msReset(): Promise<void> {
  if (!pool) throw new Error('Not connected to SQL Server')
  await execAll(pool, [...dropAll('mssql'), ...ddl('mssql'), ...seed('mssql')])
}

export function msState(): { configured: boolean; connected: boolean; server?: string; database?: string; error?: string } {
  return { configured, connected: pool !== null, server: lastServer, database: lastDatabase, error: lastError }
}
