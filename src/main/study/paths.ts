// OWNER: CORE. Where study data lives. Testable without Electron: tests call configureStudyPaths().
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'

let dataOverride: string | null = null
let builtinOverride: string | null = null

export function configureStudyPaths(opts: { dataDir?: string; builtinDir?: string }): void {
  if (opts.dataDir !== undefined) dataOverride = opts.dataDir
  if (opts.builtinDir !== undefined) builtinOverride = opts.builtinDir
}

type ElectronApp = { getPath(n: string): string; isPackaged: boolean; getAppPath(): string }

/** The Electron app object, or null when running outside Electron (tests, scripts). */
function electronApp(): ElectronApp | null {
  try {
    const mod = createRequire(import.meta.url)('electron') as { app?: ElectronApp } | string
    if (mod && typeof mod === 'object' && mod.app && typeof mod.app.getPath === 'function') return mod.app
  } catch {
    /* not under Electron */
  }
  return null
}

export function dataDir(): string {
  let d = dataOverride
  if (!d) {
    const app = electronApp()
    if (!app) throw new Error('Study data folder is not configured (no Electron app and no override)')
    d = app.getPath('userData')
  }
  if (!existsSync(d)) mkdirSync(d, { recursive: true })
  return d
}

export function builtinPacksDir(): string {
  if (builtinOverride) return builtinOverride
  const app = electronApp()
  const candidates: string[] = []
  if (app?.isPackaged && typeof process.resourcesPath === 'string') candidates.push(join(process.resourcesPath, 'packs'))
  if (app) candidates.push(join(app.getAppPath(), 'resources', 'packs'))
  try {
    const here = dirname(fileURLToPath(import.meta.url))
    candidates.push(resolve(here, '../../../resources/packs'), resolve(here, '../../resources/packs'))
  } catch {
    /* ignore */
  }
  candidates.push(resolve(process.cwd(), 'resources', 'packs'))
  return candidates.find((c) => existsSync(c)) ?? candidates[0]
}

// ---- small file helpers shared by the study modules ------------------------------------------

let tmpCounter = 0

export function ensureDir(d: string): string {
  if (!existsSync(d)) mkdirSync(d, { recursive: true })
  return d
}

/** Write via temp file + rename so a crash never leaves a half-written file. */
export function writeJsonAtomic(file: string, value: unknown): void {
  ensureDir(dirname(file))
  const tmp = `${file}.${process.pid}.${++tmpCounter}.tmp`
  try {
    writeFileSync(tmp, JSON.stringify(value, null, 2))
    renameSync(tmp, file)
  } catch (e) {
    try {
      rmSync(tmp, { force: true })
    } catch {
      /* ignore */
    }
    throw e
  }
}

/** Reads JSON; returns the fallback when the file is missing or corrupt. */
export function readJsonSafe<T>(file: string, fallback: T): T {
  try {
    if (existsSync(file)) return JSON.parse(readFileSync(file, 'utf8')) as T
  } catch {
    /* corrupt -> fallback */
  }
  return fallback
}

/** Pack ids become folder and file names, so they must be plain slugs. */
export function assertSafeId(id: string): string {
  if (typeof id !== 'string' || !/^[a-z0-9][a-z0-9_-]{0,79}$/i.test(id)) throw new Error(`Invalid pack id: ${String(id).slice(0, 40)}`)
  return id
}

export const packsDir = (): string => join(dataDir(), 'packs')
export const progressFile = (id: string): string => join(dataDir(), 'progress', `${assertSafeId(id)}.json`)
export const interviewsFile = (id: string): string => join(dataDir(), 'interviews', `${assertSafeId(id)}.json`)
export const privateFile = (id: string): string => join(dataDir(), 'private', `${assertSafeId(id)}.json`)
export const verifiedFile = (id: string): string => join(dataDir(), 'verified', `${assertSafeId(id)}.json`)
/** Practice photos: one file per id. Private, never exported. */
export const mediaDir = (id: string): string => join(dataDir(), 'private', assertSafeId(id), 'media')
/** Practice log entries. A dot (not allowed in pack ids) keeps these from colliding with another pack's files. */
export const practiceLogFile = (id: string): string => join(dataDir(), 'private', `${assertSafeId(id)}.log.json`)
/** Instrument working state per item. */
export const scratchFile = (id: string): string => join(dataDir(), 'progress', `${assertSafeId(id)}.scratch.json`)
export const statsFile = (): string => join(dataDir(), 'stats.json')
