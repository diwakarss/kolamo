import type { DbStatus, Dialect, MssqlConfig, QueryResult } from '../../shared/ipc'
import { msConnect, msQuery, msReset, msState } from './mssql'
import { pgQuery, pgReady, pgReset } from './pglite'

let active: Dialect = 'pglite'
let pgError: string | undefined
let mssqlNote: string | undefined

export function activeDialect(): Dialect {
  return active
}

function msg(e: unknown): string {
  return e instanceof Error ? e.message : String(e)
}

export async function dbStatus(): Promise<DbStatus> {
  let ready = false
  try {
    await pgReady()
    ready = true
    pgError = undefined
  } catch (e) {
    pgError = msg(e)
  }
  const ms = msState()
  return {
    active,
    mssql: { configured: ms.configured, connected: ms.connected, server: ms.server, database: ms.database, error: mssqlNote ?? ms.error },
    pglite: { ready, error: pgError }
  }
}

export async function dbConnectMssql(cfg: MssqlConfig): Promise<DbStatus> {
  mssqlNote = undefined
  try {
    await msConnect(cfg)
    active = 'mssql'
  } catch {
    // msConnect recorded the error in msState().error
  }
  return dbStatus()
}

export async function dbUse(d: Dialect): Promise<DbStatus> {
  mssqlNote = undefined
  if (d === 'mssql' && !msState().connected) {
    mssqlNote = 'Not connected to SQL Server. Connect first.'
  } else {
    active = d
  }
  return dbStatus()
}

export async function dbReset(): Promise<DbStatus> {
  mssqlNote = undefined
  try {
    if (active === 'mssql') await msReset()
    else await pgReset()
  } catch (e) {
    if (active === 'mssql') mssqlNote = msg(e)
    else pgError = msg(e)
  }
  return dbStatus()
}

const MS_PER_DAY = 86400000

function toCell(v: unknown): unknown {
  if (v === null || v === undefined) return null
  if (typeof v === 'bigint') return Number.isSafeInteger(Number(v)) ? Number(v) : v.toString()
  if (v instanceof Date) {
    if (Number.isNaN(v.getTime())) return null
    return v.getTime() % MS_PER_DAY === 0 ? v.toISOString().slice(0, 10) : v.toISOString()
  }
  if (v instanceof Uint8Array) return '0x' + Array.from(v, (b) => b.toString(16).padStart(2, '0')).join('')
  if (Array.isArray(v)) return v.map(toCell)
  if (typeof v === 'object') {
    const o = v as { toNumber?: () => number; toString: () => string }
    if (typeof o.toNumber === 'function') return o.toNumber() // decimal-like
    try {
      return JSON.stringify(v)
    } catch {
      return String(v)
    }
  }
  return v
}

function normalise(r: QueryResult): QueryResult {
  return { ...r, rows: r.rows.map((row) => row.map(toCell)) }
}

export async function runQuery(sql: string): Promise<QueryResult[]> {
  const d = active
  try {
    const results = d === 'mssql' ? await msQuery(sql) : await pgQuery(sql)
    return results.map(normalise)
  } catch (e) {
    return [{ columns: [], rows: [], rowCount: 0, durationMs: 0, dialect: d, error: msg(e) }]
  }
}
