import { useState, type FormEvent } from 'react'
import { Database, Loader2, RotateCcw, Server } from 'lucide-react'
import type { DbStatus, MssqlConfig } from '../../../shared/ipc'
import { errMsg } from '../lib/format'

const PRESETS = ['(localdb)\\MSSQLLocalDB', 'localhost\\SQLEXPRESS']

export function DbConnect(props: { db: DbStatus | null; onDb: (s: DbStatus) => void }): JSX.Element {
  const { db, onDb } = props
  const [server, setServer] = useState(PRESETS[0])
  const [database, setDatabase] = useState('SqlGuide')
  const [port, setPort] = useState('')
  const [auth, setAuth] = useState<'windows' | 'sql'>('windows')
  const [user, setUser] = useState('')
  const [password, setPassword] = useState('')
  const [encrypt, setEncrypt] = useState(false)
  const [busy, setBusy] = useState<null | 'connect' | 'switch' | 'reset'>(null)
  const [error, setError] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const [confirmReset, setConfirmReset] = useState(false)

  const wrap = async (kind: 'connect' | 'switch' | 'reset', fn: () => Promise<DbStatus>): Promise<DbStatus | null> => {
    setBusy(kind)
    setError(null)
    setNote(null)
    try {
      const s = await fn()
      onDb(s)
      return s
    } catch (e) {
      setError(errMsg(e))
      return null
    } finally {
      setBusy(null)
    }
  }

  const connect = async (e: FormEvent): Promise<void> => {
    e.preventDefault()
    const cfg: MssqlConfig = {
      server: server.trim(),
      database: database.trim() || 'SqlGuide',
      encrypt,
      trusted: auth === 'windows'
    }
    if (port.trim() && Number(port) > 0) cfg.port = Number(port)
    if (auth === 'sql') {
      cfg.user = user
      cfg.password = password
    }
    const s = await wrap('connect', () => window.ssg.dbConnectMssql(cfg))
    if (!s) return
    if (!s.mssql.connected) {
      setError(s.mssql.error ?? 'Could not connect to SQL Server.')
      return
    }
    if (s.active !== 'mssql') await wrap('connect', () => window.ssg.dbUse('mssql'))
    setNote('Connected. Practice schema is ready in the database.')
  }

  const active = db?.active
  const mssqlErr = db?.mssql.error
  return (
    <div className="card">
      <h2>
        <Database size={18} /> Database engine
      </h2>
      <div className="status-row">
        <span className="label">Active engine</span>
        <span>{!db ? 'Checking…' : active === 'mssql' ? `SQL Server · ${db.mssql.server ?? ''}` : 'Practice engine (Postgres)'}</span>
      </div>
      <div className="status-row">
        <span className="label">Practice engine</span>
        <span className={'pill ' + (db?.pglite.ready ? 'ok' : db?.pglite.error ? 'err' : '')}>
          {db?.pglite.ready ? 'Ready' : db?.pglite.error ? 'Error' : 'Starting…'}
        </span>
      </div>
      <div className="status-row">
        <span className="label">SQL Server</span>
        <span className={'pill ' + (db?.mssql.connected ? 'ok' : db?.mssql.configured ? 'warn' : '')}>
          {db?.mssql.connected
            ? `Connected · ${db.mssql.database ?? ''}`
            : db?.mssql.configured
              ? 'Configured, not connected'
              : 'Not configured'}
        </span>
      </div>
      {db?.pglite.error && <div className="banner err">{db.pglite.error}</div>}
      {mssqlErr && !db?.mssql.connected && <div className="banner err">SQL Server: {mssqlErr}</div>}

      <div className="row" style={{ margin: '12px 0' }}>
        {active === 'mssql' && (
          <button className="btn" disabled={!!busy} onClick={() => void wrap('switch', () => window.ssg.dbUse('pglite'))}>
            {busy === 'switch' && <Loader2 size={14} className="spin" />} Switch back to practice engine
          </button>
        )}
        {active === 'pglite' && db?.mssql.connected && (
          <button className="btn" disabled={!!busy} onClick={() => void wrap('switch', () => window.ssg.dbUse('mssql'))}>
            {busy === 'switch' && <Loader2 size={14} className="spin" />} Use SQL Server
          </button>
        )}
      </div>

      <h3>
        <Server size={15} style={{ verticalAlign: '-2px' }} /> Connect to SQL Server
      </h3>
      <form onSubmit={(e) => void connect(e)}>
        <div className="row" style={{ marginBottom: 8 }}>
          <span className="small muted">Presets:</span>
          {PRESETS.map((p) => (
            <button type="button" key={p} className="chip" onClick={() => setServer(p)}>
              {p}
            </button>
          ))}
        </div>
        <div className="row" style={{ alignItems: 'flex-start' }}>
          <label className="field grow">
            Server
            <input className="input" value={server} onChange={(e) => setServer(e.target.value)} required spellCheck={false} />
          </label>
          <label className="field" style={{ width: 90 }}>
            Port
            <input className="input" value={port} inputMode="numeric" placeholder="auto" onChange={(e) => setPort(e.target.value.replace(/\D/g, ''))} />
          </label>
        </div>
        <label className="field">
          Database (created with the practice schema if missing)
          <input className="input" value={database} onChange={(e) => setDatabase(e.target.value)} spellCheck={false} />
        </label>
        <div className="row" style={{ marginBottom: 10 }}>
          <div className="seg" role="group" aria-label="Authentication">
            <button type="button" aria-pressed={auth === 'windows'} onClick={() => setAuth('windows')}>
              Windows authentication
            </button>
            <button type="button" aria-pressed={auth === 'sql'} onClick={() => setAuth('sql')}>
              SQL login
            </button>
          </div>
          <label className="check">
            <input type="checkbox" checked={encrypt} onChange={(e) => setEncrypt(e.target.checked)} /> Encrypt connection
          </label>
        </div>
        {auth === 'sql' && (
          <div className="row" style={{ alignItems: 'flex-start' }}>
            <label className="field grow">
              User
              <input className="input" value={user} onChange={(e) => setUser(e.target.value)} autoComplete="username" required />
            </label>
            <label className="field grow">
              Password
              <input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
            </label>
          </div>
        )}
        <div className="row">
          <button className="btn primary" type="submit" disabled={!!busy || !server.trim()}>
            {busy === 'connect' && <Loader2 size={14} className="spin" />} Connect
          </button>
        </div>
      </form>
      {error && (
        <div className="banner err" role="alert">
          {error}
        </div>
      )}
      {note && <div className="banner ok">{note}</div>}

      <hr style={{ border: 'none', borderTop: '1px solid var(--border)', margin: '16px 0' }} />
      <h3>Practice data</h3>
      <p className="small muted" style={{ margin: '0 0 8px' }}>
        Drops and recreates the practice tables with the original seed data on the active engine (
        {active === 'mssql' ? 'SQL Server' : 'practice engine'}). Your own changes to those tables are lost.
      </p>
      {!confirmReset ? (
        <button className="btn" disabled={!!busy || !db} onClick={() => setConfirmReset(true)}>
          <RotateCcw size={14} /> Reset practice data
        </button>
      ) : (
        <div className="row" role="alertdialog" aria-label="Confirm reset">
          <span className="small">Reset all practice data now?</span>
          <button
            className="btn danger"
            disabled={!!busy}
            onClick={() => {
              setConfirmReset(false)
              void wrap('reset', () => window.ssg.dbReset()).then((s) => s && setNote('Practice data was reset.'))
            }}
          >
            {busy === 'reset' && <Loader2 size={14} className="spin" />} Yes, reset
          </button>
          <button className="btn ghost" onClick={() => setConfirmReset(false)}>
            Cancel
          </button>
        </div>
      )}
    </div>
  )
}
