import { createRequire } from 'node:module'
import { join } from 'node:path'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import type { MssqlConfig, Progress, SavedQuery } from '../../shared/ipc'

// JSON persistence in userData. The Electron app is loaded lazily so the logic is
// testable without Electron: tests call configureStore({ dir }).

export interface StoredSettings {
  activeAi: string | null
  claudeBin: string | null
  localModel: string | null
  /** Last MSSQL connection, never including the password. */
  mssql: Omit<MssqlConfig, 'password'> | null
  /** Encrypted API keys ("enc:<b64>" via safeStorage, or "plain:<key>" when no keyring). */
  apiKeys: Record<string, string>
}

interface Crypto {
  encrypt(s: string): string
  decrypt(s: string): string | null
}

let dirOverride: string | null = null
let cryptoOverride: Crypto | null = null

export function configureStore(opts: { dir?: string; crypto?: Crypto }): void {
  if (opts.dir !== undefined) dirOverride = opts.dir
  if (opts.crypto) cryptoOverride = opts.crypto
}

type ElectronMod = typeof import('electron')
function electron(): ElectronMod {
  return createRequire(import.meta.url)('electron') as ElectronMod
}

function dir(): string {
  const d = dirOverride ?? electron().app.getPath('userData')
  if (!existsSync(d)) mkdirSync(d, { recursive: true })
  return d
}

function readJson<T>(name: string, fallback: T): T {
  try {
    const f = join(dir(), name)
    if (existsSync(f)) return { ...fallback, ...(JSON.parse(readFileSync(f, 'utf8')) as object) } as T
  } catch {
    /* corrupt file -> defaults */
  }
  return fallback
}

function writeJson(name: string, value: unknown): void {
  const f = join(dir(), name)
  const tmp = `${f}.tmp`
  writeFileSync(tmp, JSON.stringify(value, null, 2))
  renameSync(tmp, f)
}

// ---- settings -------------------------------------------------------------

const DEFAULT_SETTINGS: StoredSettings = { activeAi: null, claudeBin: null, localModel: null, mssql: null, apiKeys: {} }

export function getSettings(): StoredSettings {
  return { ...DEFAULT_SETTINGS, ...readJson<StoredSettings>('settings.json', DEFAULT_SETTINGS) }
}

export function setSettings(patch: Partial<StoredSettings>): StoredSettings {
  const next = { ...getSettings(), ...patch }
  writeJson('settings.json', next)
  return next
}

/** Remember the connection but never the password. */
export function saveMssqlConfig(cfg: MssqlConfig): void {
  const { password: _password, ...rest } = cfg
  setSettings({ mssql: rest })
}

export function getMssqlConfig(): Omit<MssqlConfig, 'password'> | null {
  return getSettings().mssql
}

// ---- API keys -------------------------------------------------------------

function crypto(): Crypto {
  if (cryptoOverride) return cryptoOverride
  const { safeStorage } = electron()
  return {
    encrypt: (s) =>
      safeStorage.isEncryptionAvailable()
        ? `enc:${safeStorage.encryptString(s).toString('base64')}`
        : `plain:${s}`,
    decrypt: (s) => {
      try {
        if (s.startsWith('enc:')) return safeStorage.decryptString(Buffer.from(s.slice(4), 'base64'))
        if (s.startsWith('plain:')) return s.slice(6)
      } catch {
        /* key from another machine/keychain */
      }
      return null
    }
  }
}

export function saveApiKey(provider: 'anthropic', key: string): void {
  const k = key.trim()
  if (!k) throw new Error('API key is empty')
  setSettings({ apiKeys: { ...getSettings().apiKeys, [provider]: crypto().encrypt(k) } })
}

export function getApiKey(provider: 'anthropic'): string | null {
  const stored = getSettings().apiKeys[provider]
  return stored ? crypto().decrypt(stored) : null
}

// ---- saved queries ----------------------------------------------------------

export function savedQueries(): SavedQuery[] {
  return readJson<{ items: SavedQuery[] }>('queries.json', { items: [] }).items
}

export function saveQuery(q: { id?: string; name: string; sql: string }): SavedQuery[] {
  const items = savedQueries()
  const now = new Date().toISOString()
  const idx = q.id ? items.findIndex((x) => x.id === q.id) : -1
  if (idx >= 0) items[idx] = { ...items[idx], name: q.name, sql: q.sql, updatedAt: now }
  else items.unshift({ id: q.id ?? randomUUID(), name: q.name, sql: q.sql, updatedAt: now })
  writeJson('queries.json', { items })
  return items
}

export function deleteQuery(id: string): SavedQuery[] {
  const items = savedQueries().filter((x) => x.id !== id)
  writeJson('queries.json', { items })
  return items
}

// ---- progress ---------------------------------------------------------------

export function getProgress(): Progress {
  return readJson<Progress>('progress.json', { completedExercises: [], lessonsRead: [] })
}

function mark(key: keyof Progress, id: string): Progress {
  const p = getProgress()
  if (!p[key].includes(id)) p[key] = [...p[key], id]
  writeJson('progress.json', p)
  return p
}

export const markExercise = (id: string): Progress => mark('completedExercises', id)
export const markLesson = (id: string): Progress => mark('lessonsRead', id)

export function resetProgress(): Progress {
  const p: Progress = { completedExercises: [], lessonsRead: [] }
  writeJson('progress.json', p)
  return p
}
