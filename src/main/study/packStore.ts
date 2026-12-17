// OWNER: CORE. Packs on disk, builtin loading, import/export, manual editing.
// All mutations are synchronous read-modify-write cycles, which makes them atomic inside the single main process
// (this is the per-pack write lock: no two updates of one pack can interleave).
import { existsSync, readdirSync, rmSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import type {
  CheatEntry, CustomInstrument, InstrumentId, InstrumentUse, Pack, PackGoal, PackItem, PackLesson, PackManifest, PackModule, PackPage, PackSummary, PackTabDef, ItemType, ValidationIssue
} from '../../shared/pack'
import { isCustomInstrumentId, isInstrumentId } from '../../shared/instruments'
import { cleanTabs } from '../../shared/tabs'
import { capHistory, versionOf } from '../../shared/customTools'
import { PACK_SCHEMA_VERSION } from '../../shared/pack'
import {
  assertSafeId, builtinPacksDir, dataDir, ensureDir, interviewsFile, mediaDir, packsDir, practiceLogFile, privateFile, progressFile, readJsonSafe,
  scratchFile, verifiedFile, writeJsonAtomic
} from './paths'
import { buildLegacySqlPack, LEGACY_PACK_ID } from './legacySqlPack'
import { instrumentUsage, slugify, validateCheatsheet, validateCustomInstrument, validateItems, validateLessons, validatePackData, validatePages } from './validate'
import { loadProgress, summarize } from './progress'

export const READONLY_MESSAGE = 'Built-in packs are read-only. Duplicate the pack to edit it.'

// ───────────────────────── reading ─────────────────────────

function readPackDir(dir: string): Pack | null {
  const manifest = readJsonSafe<PackManifest | null>(join(dir, 'pack.json'), null)
  if (!manifest || typeof manifest !== 'object' || typeof manifest.id !== 'string') return null
  const arr = <T>(f: string): T[] => {
    const v = readJsonSafe<unknown>(join(dir, f), [])
    return Array.isArray(v) ? (v as T[]) : []
  }
  if (!Array.isArray(manifest.modules)) manifest.modules = []
  if (!Array.isArray(manifest.capabilities)) manifest.capabilities = []
  // Packs written before instruments existed have neither field: load them with defaults.
  if (!Array.isArray(manifest.instruments)) manifest.instruments = []
  const pages = arr<PackPage>('pages.json')
  return {
    manifest,
    lessons: arr<PackLesson>('lessons.json'),
    items: arr<PackItem>('items.json'),
    cheatsheet: arr<CheatEntry>('cheatsheet.json'),
    customInstruments: arr<CustomInstrument>('widgets.json'),
    ...(pages.length ? { pages } : {})
  }
}

function builtinFolderIds(): string[] {
  try {
    const root = builtinPacksDir()
    return readdirSync(root).filter((n) => existsSync(join(root, n, 'pack.json')) && statSync(join(root, n)).isDirectory())
  } catch {
    return []
  }
}

function overlay(packId: string): Record<string, boolean> {
  const v = readJsonSafe<Record<string, unknown>>(verifiedFile(packId), {})
  const out: Record<string, boolean> = {}
  for (const [k, val] of Object.entries(v)) if (typeof val === 'boolean') out[k] = val
  return out
}

function loadBuiltin(packId: string): Pack | null {
  let pack: Pack | null = null
  if (packId === LEGACY_PACK_ID) pack = buildLegacySqlPack()
  else if (builtinFolderIds().includes(packId)) pack = readPackDir(join(builtinPacksDir(), packId))
  if (!pack) return null
  pack.manifest.origin = 'builtin'
  const ov = overlay(packId)
  for (const l of pack.lessons) if (l.id in ov) l.verified = ov[l.id]
  return pack
}

function loadUser(packId: string): Pack | null {
  const dir = join(packsDir(), packId)
  return existsSync(dir) ? readPackDir(dir) : null
}

export function isBuiltin(packId: string): boolean {
  return packId === LEGACY_PACK_ID || builtinFolderIds().includes(packId)
}

export function packExists(packId: string): boolean {
  try {
    assertSafeId(packId)
  } catch {
    return false
  }
  return isBuiltin(packId) || existsSync(join(packsDir(), packId, 'pack.json'))
}

/** Throws Error('Pack not found: <id>') when missing. */
export function loadPack(packId: string): Pack {
  assertSafeId(packId)
  const pack = loadBuiltin(packId) ?? loadUser(packId)
  if (!pack) throw new Error(`Pack not found: ${packId}`)
  return pack
}

function userPackIds(): string[] {
  try {
    return readdirSync(packsDir()).filter((n) => existsSync(join(packsDir(), n, 'pack.json')))
  } catch {
    return []
  }
}

export function uniquePackId(title: string): string {
  const base = slugify(title) || 'pack'
  const taken = new Set<string>([LEGACY_PACK_ID, ...builtinFolderIds(), ...userPackIds()])
  let id = base
  for (let n = 2; taken.has(id); n++) id = `${base}-${n}`
  return id
}

// ───────────────────────── writing ─────────────────────────

/**
 * Makes sure every instrument the pack's items (and custom instruments) use is listed in manifest.instruments.
 * Returns the ids it added. The sql instrument is implied by the capability and never listed.
 */
export function ensureInstrumentsListed(pack: Pack): InstrumentId[] {
  if (!Array.isArray(pack.manifest.instruments)) pack.manifest.instruments = []
  const listed = new Set<string>(pack.manifest.instruments.map((u) => u.id))
  const added: InstrumentId[] = []
  for (const [id, n] of instrumentUsage(pack)) {
    if (listed.has(id) || id === 'sql' || !isInstrumentId(id)) continue
    pack.manifest.instruments.push({ id, purpose: `Used by ${n} practice item${n === 1 ? '' : 's'} (added automatically)` })
    listed.add(id)
    added.push(id)
  }
  for (const c of pack.customInstruments ?? []) {
    if (listed.has(c.id)) continue
    pack.manifest.instruments.push({ id: c.id, purpose: c.title })
    listed.add(c.id)
    added.push(c.id)
  }
  return added
}

/** Create or replace a non-builtin pack on disk atomically. Bumps manifest.updatedAt and version. */
export function writePack(pack: Pack): Pack {
  const id = assertSafeId(pack.manifest.id)
  if (isBuiltin(id)) throw new Error(READONLY_MESSAGE)
  const next: Pack = structuredClone(pack)
  if (!Array.isArray(next.customInstruments)) next.customInstruments = []
  ensureInstrumentsListed(next)
  next.manifest.schema = PACK_SCHEMA_VERSION
  next.manifest.updatedAt = new Date().toISOString()
  next.manifest.version = (Number.isFinite(next.manifest.version) ? next.manifest.version : 0) + 1
  const dir = join(packsDir(), id)
  ensureDir(dir)
  // content first, manifest last: a crash mid-write never leaves a manifest that points at missing content
  writeJsonAtomic(join(dir, 'lessons.json'), next.lessons)
  writeJsonAtomic(join(dir, 'items.json'), next.items)
  writeJsonAtomic(join(dir, 'cheatsheet.json'), next.cheatsheet)
  if (next.customInstruments.length > 0 || existsSync(join(dir, 'widgets.json'))) writeJsonAtomic(join(dir, 'widgets.json'), next.customInstruments)
  if (next.pages?.length || existsSync(join(dir, 'pages.json'))) writeJsonAtomic(join(dir, 'pages.json'), next.pages ?? [])
  writeJsonAtomic(join(dir, 'pack.json'), next.manifest)
  return next
}

/** Mutate a non-builtin pack under the per-pack lock and write it. Rejects for builtin packs. */
export function updatePack(packId: string, fn: (pack: Pack) => void): Pack {
  assertSafeId(packId)
  if (isBuiltin(packId)) throw new Error(READONLY_MESSAGE)
  const pack = loadUser(packId)
  if (!pack) throw new Error(`Pack not found: ${packId}`)
  fn(pack)
  pack.manifest.id = packId // an update can never move a pack
  return writePack(pack)
}

// ───────────────────────── summaries ─────────────────────────

export function summarizePack(pack: Pack): PackSummary {
  const byType: Record<ItemType, number> = { recall: 0, mcq: 0, explain: 0, diagnose: 0, sequence: 0, sql: 0, instrument: 0 }
  for (const it of pack.items) if (it.type in byType) byType[it.type]++
  let progress
  try {
    progress = summarize(pack, loadProgress(pack.manifest.id))
  } catch {
    progress = summarize(pack, { packId: pack.manifest.id, lessonsRead: [], items: {}, lastStudiedAt: null })
  }
  return { manifest: pack.manifest, counts: { lessons: pack.lessons.length, items: pack.items.length, byType }, progress }
}

// ───────────────────────── StudyApi: library ─────────────────────────

export async function listPacks(): Promise<PackSummary[]> {
  const ids = [...new Set([LEGACY_PACK_ID, ...builtinFolderIds(), ...userPackIds()])]
  const out: PackSummary[] = []
  for (const id of ids) {
    try {
      out.push(summarizePack(loadPack(id)))
    } catch (e) {
      console.error(`[study] skipping unreadable pack ${id}:`, e)
    }
  }
  return out.sort((a, b) => {
    const la = a.progress.lastStudiedAt ?? ''
    const lb = b.progress.lastStudiedAt ?? ''
    if (la !== lb) return la < lb ? 1 : -1
    return a.manifest.title.localeCompare(b.manifest.title)
  })
}

export async function getPack(packId: string): Promise<Pack> {
  return loadPack(packId)
}

export async function deletePack(packId: string): Promise<PackSummary[]> {
  assertSafeId(packId)
  if (isBuiltin(packId)) throw new Error('Built-in packs cannot be deleted.')
  if (!packExists(packId)) throw new Error(`Pack not found: ${packId}`)
  rmSync(join(packsDir(), packId), { recursive: true, force: true })
  for (const f of [progressFile(packId), interviewsFile(packId), privateFile(packId), verifiedFile(packId), practiceLogFile(packId), scratchFile(packId)]) rmSync(f, { force: true })
  rmSync(join(mediaDir(packId), '..'), { recursive: true, force: true }) // private/<packId>/ (photos)
  return listPacks()
}

export async function duplicatePack(packId: string, newTitle: string): Promise<PackSummary> {
  const src = loadPack(packId)
  const title = (newTitle ?? '').trim() || `${src.manifest.title} (copy)`
  const now = new Date().toISOString()
  const copy = structuredClone(src)
  copy.manifest = { ...copy.manifest, id: uniquePackId(title), title, origin: 'manual', createdAt: now, updatedAt: now, version: 0 }
  return summarizePack(writePack(copy))
}

export async function validatePack(packId: string): Promise<ValidationIssue[]> {
  return validatePackData(loadPack(packId))
}

// ───────────────────────── export / import ─────────────────────────

/** One `.studypack.json` file. Contains only the Pack: never progress, notes or stories. */
export function serializePack(pack: Pack): string {
  const out: Record<string, unknown> = { manifest: pack.manifest, lessons: pack.lessons, items: pack.items, cheatsheet: pack.cheatsheet }
  if (pack.customInstruments?.length) out.customInstruments = pack.customInstruments
  if (pack.pages?.length) out.pages = pack.pages
  return JSON.stringify(out, null, 2)
}

/**
 * Parse and normalise an imported file. Entries that cannot be repaired are dropped and reported; the returned pack
 * is consistent. Throws only when the text is not a pack at all. Ids are NOT made unique here (importPack does that).
 */
export function parseImportedPack(text: string): { pack: Pack; issues: ValidationIssue[] } {
  let raw: unknown
  try {
    raw = JSON.parse(text.replace(/^﻿/, ''))
  } catch {
    throw new Error('This file is not valid JSON, so it cannot be a study pack.')
  }
  const r = raw as Partial<Pack> | null
  if (!r || typeof r !== 'object' || !r.manifest || typeof r.manifest !== 'object') throw new Error('This file is not a study pack (no manifest).')
  const issues: ValidationIssue[] = []
  const m = r.manifest as Partial<PackManifest>
  const title = typeof m.title === 'string' ? m.title.trim() : ''
  if (!title) issues.push({ severity: 'error', where: 'manifest', message: 'title is missing' })
  if (typeof m.schema === 'number' && m.schema > PACK_SCHEMA_VERSION) {
    issues.push({ severity: 'error', where: 'manifest', message: `pack schema ${m.schema} is newer than this app understands` })
  }
  const taken = new Set<string>()
  const modules: PackModule[] = []
  const rawMods = Array.isArray(m.modules) ? m.modules : []
  rawMods.forEach((mod, i) => {
    const mt = typeof mod?.title === 'string' ? mod.title.trim() : ''
    if (!mt) return void issues.push({ severity: 'error', where: `manifest.modules[${i}]`, message: 'module dropped: title is missing' })
    let id = slugify(typeof mod.id === 'string' ? mod.id : mt) || `module-${i + 1}`
    for (let n = 2; taken.has(id); n++) id = `${slugify(mt) || 'module'}-${n}`
    taken.add(id)
    modules.push({ id, title: mt, summary: typeof mod.summary === 'string' ? mod.summary : '', order: typeof mod.order === 'number' ? mod.order : i + 1 })
  })
  modules.sort((a, b) => a.order - b.order)
  modules.forEach((x, i) => (x.order = i + 1))
  if (modules.length === 0) issues.push({ severity: 'error', where: 'manifest', message: 'pack has no usable modules' })
  const capabilities = (Array.isArray(m.capabilities) ? m.capabilities : []).filter((c) => c === 'sql') as PackManifest['capabilities']
  const moduleIds = modules.map((x) => x.id)

  // custom instruments first: items that use one are dropped when it is invalid
  const customInstruments: CustomInstrument[] = []
  const seenCustom = new Set<string>()
  const rawCustom = (r as { customInstruments?: unknown }).customInstruments
  if (Array.isArray(rawCustom)) {
    rawCustom.forEach((raw, i) => {
      const v = validateCustomInstrument(raw, `customInstruments[${i}]`)
      issues.push(...v.issues)
      if (v.ok && !seenCustom.has(v.ok.id)) {
        seenCustom.add(v.ok.id)
        customInstruments.push(v.ok)
      }
    })
  }
  const instruments: InstrumentUse[] = []
  if (Array.isArray(m.instruments)) {
    for (const u of m.instruments as unknown[]) {
      const id = (u as { id?: unknown } | null)?.id
      if (!isInstrumentId(id) || instruments.some((x) => x.id === id) || (isCustomInstrumentId(id) && !seenCustom.has(id))) continue
      instruments.push({ id, purpose: typeof (u as { purpose?: unknown }).purpose === 'string' ? (u as { purpose: string }).purpose : '' })
    }
  }

  const l = validateLessons(r.lessons ?? [], moduleIds, 'lessons')
  const lessonIds = l.ok.map((x) => x.id)
  const it = validateItems(r.items ?? [], moduleIds, lessonIds, 'items', { allowSql: capabilities.includes('sql'), customIds: seenCustom })
  const c = validateCheatsheet(r.cheatsheet ?? [], 'cheatsheet')
  const pg = validatePages((r as { pages?: unknown }).pages ?? [], 'pages')
  const tabs = cleanTabs(m.tabs, pg.ok.map((p) => p.id))
  issues.push(...l.issues, ...it.issues, ...c.issues, ...pg.issues)

  const now = new Date().toISOString()
  const pack: Pack = {
    manifest: {
      schema: PACK_SCHEMA_VERSION,
      id: slugify(typeof m.id === 'string' ? m.id : title) || 'imported-pack',
      title: title || 'Imported pack',
      subtitle: typeof m.subtitle === 'string' ? m.subtitle : '',
      description: typeof m.description === 'string' ? m.description : '',
      goal: ['interview', 'skill', 'exam', 'general'].includes(m.goal as string) ? (m.goal as PackGoal) : 'general',
      origin: 'imported',
      capabilities,
      instruments,
      accent: typeof m.accent === 'string' && m.accent ? m.accent : '#6366f1',
      icon: typeof m.icon === 'string' && m.icon ? m.icon : 'BookOpen',
      createdAt: typeof m.createdAt === 'string' ? m.createdAt : now,
      updatedAt: typeof m.updatedAt === 'string' ? m.updatedAt : now,
      version: typeof m.version === 'number' ? m.version : 1,
      ...(m.brief ? { brief: m.brief } : {}),
      modules,
      ...(tabs ? { tabs } : {})
    },
    lessons: l.ok,
    items: it.ok,
    cheatsheet: c.ok,
    customInstruments,
    ...(pg.ok.length ? { pages: pg.ok } : {})
  }
  for (const id of ensureInstrumentsListed(pack)) issues.push({ severity: 'warning', where: 'manifest.instruments', message: `The pack uses the "${id}" instrument without listing it; it was added.` })
  issues.push(...validatePackData(pack).filter((i) => i.severity === 'warning'))
  return { pack, issues }
}

/** An import is rejected only when the pack would be unusable. */
function importBlockers(pack: Pack, issues: ValidationIssue[]): string[] {
  const out = issues.filter((i) => i.severity === 'error' && i.where === 'manifest').map((i) => i.message)
  if (pack.manifest.modules.length === 0) out.push('the pack has no modules')
  else if (pack.lessons.length === 0 && pack.items.length === 0 && !pack.pages?.length) out.push('the pack has no lessons or practice items')
  return [...new Set(out)]
}

/** Import already-read text: validates, assigns origin 'imported' and a unique id, writes it. */
export function importPackText(text: string): { summary: PackSummary; issues: ValidationIssue[] } {
  const { pack, issues } = parseImportedPack(text)
  const blockers = importBlockers(pack, issues)
  if (blockers.length) throw new Error(`This pack cannot be imported: ${blockers.join('; ')}.`)
  const now = new Date().toISOString()
  pack.manifest.id = uniquePackId(pack.manifest.id || pack.manifest.title)
  pack.manifest.origin = 'imported'
  pack.manifest.createdAt = now
  pack.manifest.version = 0
  return { summary: summarizePack(writePack(pack)), issues }
}

import { importRisk, type ImportRisk } from './importRisk'

/** The largest file the import dialog will open. The built-in packs are under 1 MB; a pack with many tools and history is a few MB. */
export const IMPORT_MAX_BYTES = 50 * 1024 * 1024

type ElectronMod = typeof import('electron')
function electron(): ElectronMod {
  return createRequire(import.meta.url)('electron') as ElectronMod
}

export async function exportPack(packId: string): Promise<{ path: string } | { cancelled: true }> {
  const pack = loadPack(packId)
  const { dialog, BrowserWindow } = electron()
  const win = BrowserWindow.getFocusedWindow() ?? undefined
  const opts = {
    title: 'Export pack',
    defaultPath: `${pack.manifest.id}.studypack.json`,
    filters: [{ name: 'Study pack', extensions: ['studypack.json', 'json'] }]
  }
  const res = win ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts)
  if (res.canceled || !res.filePath) return { cancelled: true }
  writeFileSync(res.filePath, serializePack(pack))
  return { path: res.filePath }
}

export async function importPack(): Promise<PackSummary | { cancelled: true }> {
  const { dialog, BrowserWindow } = electron()
  const win = BrowserWindow.getFocusedWindow() ?? undefined
  const opts = {
    title: 'Import pack',
    properties: ['openFile' as const],
    filters: [{ name: 'Study pack', extensions: ['studypack.json', 'json'] }]
  }
  const res = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
  if (res.canceled || !res.filePaths[0]) return { cancelled: true }
  if (statSync(res.filePaths[0]).size > IMPORT_MAX_BYTES) throw new Error(`This file is larger than ${IMPORT_MAX_BYTES / 1024 / 1024} MB, which is far more than any study pack needs, so it was not opened.`)
  const text = readFileSync(res.filePaths[0], 'utf8')
  // A pack with custom tools or code exercises carries programs: say so, and let the learner back out, before anything is written.
  let risk: ImportRisk | null = null
  try { risk = importRisk(parseImportedPack(text).pack) } catch { risk = null } // a broken file gets its proper error from importPackText
  if (risk) {
    const box = {
      type: 'warning' as const,
      title: 'Import pack',
      message: risk.message,
      detail: risk.detail,
      buttons: ['Import it', 'Cancel'],
      defaultId: 1,
      cancelId: 1,
      noLink: true
    }
    const answer = win ? await dialog.showMessageBox(win, box) : await dialog.showMessageBox(box)
    if (answer.response !== 0) return { cancelled: true }
  }
  return importPackText(text).summary
}

// ───────────────────────── StudyApi: manual editing ─────────────────────────

export type ManifestPatch = Partial<Pick<PackManifest, 'title' | 'subtitle' | 'description' | 'accent' | 'icon' | 'goal' | 'modules' | 'instruments'>>

function editable(packId: string, fn: (pack: Pack) => void): Pack {
  if (isBuiltin(packId)) throw new Error(READONLY_MESSAGE)
  return updatePack(packId, fn)
}

function failOn(issues: ValidationIssue[]): void {
  const errors = issues.filter((i) => i.severity === 'error')
  if (errors.length) throw new Error(errors.map((e) => e.message).join('; '))
}

export async function saveManifest(packId: string, patch: ManifestPatch): Promise<Pack> {
  return editable(packId, (pack) => {
    const m = pack.manifest
    if (patch.title !== undefined) {
      if (!patch.title.trim()) throw new Error('The pack title cannot be empty.')
      m.title = patch.title.trim()
    }
    if (patch.subtitle !== undefined) m.subtitle = patch.subtitle
    if (patch.description !== undefined) m.description = patch.description
    if (patch.accent !== undefined) m.accent = patch.accent
    if (patch.icon !== undefined) m.icon = patch.icon
    if (patch.goal !== undefined) {
      if (!['interview', 'skill', 'exam', 'general'].includes(patch.goal)) throw new Error(`Unknown goal: ${patch.goal}`)
      m.goal = patch.goal
    }
    if (patch.instruments !== undefined) {
      if (!Array.isArray(patch.instruments)) throw new Error('instruments must be a list')
      const seenIds = new Set<string>()
      const next: InstrumentUse[] = []
      for (const u of patch.instruments) {
        if (!u || !isInstrumentId(u.id)) throw new Error(`Unknown instrument: ${String((u as { id?: unknown } | null)?.id)}`)
        if (seenIds.has(u.id)) continue
        if (isCustomInstrumentId(u.id) && !pack.customInstruments.some((c) => c.id === u.id)) throw new Error(`The pack has no custom instrument ${u.id}.`)
        seenIds.add(u.id)
        next.push({ id: u.id, purpose: typeof u.purpose === 'string' ? u.purpose.trim() : '' })
      }
      const usage = instrumentUsage(pack)
      for (const old of m.instruments) {
        if (seenIds.has(old.id)) continue
        const n = usage.get(old.id) ?? 0
        if (n > 0) {
          const names = pack.items.filter((it) => it.type === 'instrument' && it.instrument === old.id).slice(0, 3).map((it) => `"${it.title}"`).join(', ')
          throw new Error(`The ${old.id} instrument is still used by ${n} item${n === 1 ? '' : 's'} (${names}${n > 3 ? ', ...' : ''}). Delete or change those items first.`)
        }
      }
      m.instruments = next
    }
    if (patch.modules !== undefined) {
      const seen = new Set<string>()
      const mods: PackModule[] = patch.modules.map((x, i) => {
        const title = (x.title ?? '').trim()
        if (!title) throw new Error(`Module ${i + 1} needs a title.`)
        let id = slugify(x.id || title) || `module-${i + 1}`
        for (let n = 2; seen.has(id); n++) id = `${slugify(x.id || title)}-${n}`
        seen.add(id)
        return { id, title, summary: x.summary ?? '', order: typeof x.order === 'number' ? x.order : i + 1 }
      })
      mods.sort((a, b) => a.order - b.order)
      mods.forEach((x, i) => (x.order = i + 1))
      for (const old of m.modules) {
        if (seen.has(old.id)) continue
        if (pack.lessons.some((l) => l.moduleId === old.id) || pack.items.some((it) => it.moduleId === old.id)) {
          throw new Error(`Module "${old.title}" still has lessons or items. Move or delete them before removing the module.`)
        }
      }
      m.modules = mods
    }
  })
}

const moduleIdsOf = (p: Pack): string[] => p.manifest.modules.map((x) => x.id)

export async function saveLesson(packId: string, lesson: PackLesson): Promise<Pack> {
  return editable(packId, (pack) => {
    const existing = pack.lessons.findIndex((l) => l.id === lesson.id)
    const taken = pack.lessons.filter((_, i) => i !== existing).map((l) => l.id)
    const withOrder: PackLesson =
      lesson.order === undefined || lesson.order === null
        ? { ...lesson, order: Math.max(0, ...pack.lessons.filter((l) => l.moduleId === lesson.moduleId).map((l) => l.order)) + 1 }
        : lesson
    const { ok, issues } = validateLessons([withOrder], moduleIdsOf(pack), 'lesson', { takenIds: taken })
    failOn(issues)
    const clean = ok[0]
    if (!clean) throw new Error('The lesson is not valid.')
    if (lesson.id && clean.id !== lesson.id) throw new Error(`Lesson id "${lesson.id}" is not a valid or unused slug (try "${clean.id}").`)
    if (existing >= 0) pack.lessons[existing] = clean
    else pack.lessons.push(clean)
  })
}

export async function deleteLesson(packId: string, lessonId: string): Promise<Pack> {
  return editable(packId, (pack) => {
    pack.lessons = pack.lessons.filter((l) => l.id !== lessonId)
    for (const it of pack.items) if (it.lessonId === lessonId) delete it.lessonId
  })
}

export async function saveItem(packId: string, item: PackItem): Promise<Pack> {
  return editable(packId, (pack) => {
    const existing = pack.items.findIndex((x) => x.id === item.id)
    const taken = pack.items.filter((_, i) => i !== existing).map((x) => x.id)
    const hasSql = pack.manifest.capabilities.includes('sql')
    const { ok, issues } = validateItems([item], moduleIdsOf(pack), pack.lessons.map((l) => l.id), 'item', { takenIds: taken, allowSql: hasSql, customIds: pack.customInstruments.map((c) => c.id) })
    failOn(issues)
    const clean = ok[0]
    if (!clean) throw new Error('The item is not valid.')
    if (item.id && clean.id !== item.id) throw new Error(`Item id "${item.id}" is not a valid or unused slug (try "${clean.id}").`)
    if (existing >= 0) pack.items[existing] = clean
    else pack.items.push(clean)
  })
}

export async function deleteItem(packId: string, itemId: string): Promise<Pack> {
  return editable(packId, (pack) => {
    pack.items = pack.items.filter((x) => x.id !== itemId)
  })
}

export async function saveCheatsheet(packId: string, entries: CheatEntry[]): Promise<Pack> {
  return editable(packId, (pack) => {
    const { ok, issues } = validateCheatsheet(entries, 'cheatsheet')
    failOn(issues)
    pack.cheatsheet = ok
  })
}

export async function saveTabs(packId: string, tabs: PackTabDef[], pages: PackPage[]): Promise<Pack> {
  return editable(packId, (pack) => {
    const { ok, issues } = validatePages(pages, 'pages')
    failOn(issues)
    if (ok.length) pack.pages = ok
    else delete pack.pages
    const clean = cleanTabs(tabs, ok.map((p) => p.id))
    if (clean) pack.manifest.tabs = clean
    else delete pack.manifest.tabs
  })
}

const GOAL_ACCENT: Record<PackGoal, string> = { interview: '#0ea5a4', skill: '#6366f1', exam: '#f59e0b', general: '#64748b' }

export async function createEmptyPack(title: string, goal: PackGoal): Promise<PackSummary> {
  const t = (title ?? '').trim()
  if (!t) throw new Error('Give the pack a title.')
  const now = new Date().toISOString()
  const pack: Pack = {
    manifest: {
      schema: PACK_SCHEMA_VERSION,
      id: uniquePackId(t),
      title: t,
      subtitle: '',
      description: '',
      goal: GOAL_ACCENT[goal] ? goal : 'general',
      origin: 'manual',
      capabilities: [],
      instruments: [],
      accent: GOAL_ACCENT[goal] ?? GOAL_ACCENT.general,
      icon: 'BookOpen',
      createdAt: now,
      updatedAt: now,
      version: 0,
      modules: [{ id: 'getting-started', title: 'Getting started', summary: '', order: 1 }]
    },
    lessons: [],
    items: [],
    cheatsheet: [],
    customInstruments: []
  }
  return summarizePack(writePack(pack))
}

// ───────────────────────── custom instruments ─────────────────────────

export async function saveCustomInstrument(packId: string, inst: CustomInstrument, opts: { note?: string } = {}): Promise<Pack> {
  return editable(packId, (pack) => {
    const v = validateCustomInstrument(inst, 'customInstrument')
    failOn(v.issues)
    if (!v.ok) throw new Error('The custom instrument is not valid.')
    const next = v.ok
    const i = pack.customInstruments.findIndex((c) => c.id === next.id)
    if (i >= 0) {
      // history belongs to the store: callers cannot set it. A change of document or contract pushes the old version.
      const prev = pack.customInstruments[i]
      const changed = prev.html !== next.html || prev.configGuide !== next.configGuide || JSON.stringify(prev.exampleConfigs) !== JSON.stringify(next.exampleConfigs) || prev.grading !== next.grading
      const hist = changed ? capHistory([versionOf(prev, opts.note), ...(prev.history ?? [])]) : (prev.history ?? [])
      delete next.history
      if (hist.length) next.history = hist
      pack.customInstruments[i] = next
    } else {
      delete next.history
      pack.customInstruments.push(next)
    }
  })
}

export async function deleteCustomInstrument(packId: string, id: string, deleteItems = false): Promise<Pack> {
  return editable(packId, (pack) => {
    if (!pack.customInstruments.some((c) => c.id === id)) throw new Error(`Custom instrument not found: ${id}`)
    const users = pack.items.filter((it) => it.type === 'instrument' && it.instrument === id)
    if (users.length && !deleteItems) {
      const names = users.slice(0, 5).map((it) => `"${it.title}"`).join(', ')
      throw new Error(`Cannot delete this tool: ${users.length} item${users.length === 1 ? '' : 's'} use it (${names}${users.length > 5 ? ', ...' : ''}). Delete or change those items first.`)
    }
    if (users.length) pack.items = pack.items.filter((it) => !(it.type === 'instrument' && it.instrument === id))
    pack.customInstruments = pack.customInstruments.filter((c) => c.id !== id)
    pack.manifest.instruments = pack.manifest.instruments.filter((u) => u.id !== id)
  })
}

/** Restores the newest previous version. The version being replaced is dropped (a revert walks back through the history). */
export async function revertCustomInstrument(packId: string, id: string): Promise<Pack> {
  return editable(packId, (pack) => {
    const i = pack.customInstruments.findIndex((c) => c.id === id)
    if (i < 0) throw new Error(`Custom instrument not found: ${id}`)
    const cur = pack.customInstruments[i]
    const [prev, ...rest] = cur.history ?? []
    if (!prev) throw new Error('This tool has no previous version to go back to.')
    const next: CustomInstrument = { id: cur.id, title: prev.title, description: prev.description, html: prev.html, grading: prev.grading, origin: cur.origin, ...(cur.spec ? { spec: cur.spec } : {}) }
    if (prev.configGuide) next.configGuide = prev.configGuide
    if (prev.exampleConfigs) next.exampleConfigs = prev.exampleConfigs
    if (prev.verified) next.verified = prev.verified
    if (rest.length) next.history = rest
    pack.customInstruments[i] = next
  })
}

/** Verified flag. For builtin packs it is stored as an overlay in userData and applied on load. */
export async function setLessonVerified(packId: string, lessonId: string, verified: boolean): Promise<Pack> {
  assertSafeId(packId)
  const pack = loadPack(packId)
  if (!pack.lessons.some((l) => l.id === lessonId)) throw new Error(`Lesson not found: ${lessonId}`)
  if (isBuiltin(packId)) {
    ensureDir(join(dataDir(), 'verified'))
    writeJsonAtomic(verifiedFile(packId), { ...overlay(packId), [lessonId]: verified })
    return loadPack(packId)
  }
  return updatePack(packId, (p) => {
    const l = p.lessons.find((x) => x.id === lessonId)
    if (l) l.verified = verified
  })
}
