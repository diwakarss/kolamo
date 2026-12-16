// Instrument support storage: practice photos, the practice log and per-item scratch state.
// Photos and the log are PRIVATE: they live under private/ and are never part of an export.
import { randomBytes } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { PracticeEntry } from '../../shared/pack'
import { SCRATCH_MAX_BYTES, jsonSize } from '../../shared/instruments'
import { assertSafeId, ensureDir, mediaDir, practiceLogFile, readJsonSafe, scratchFile, writeJsonAtomic } from './paths'
import { packExists } from './packStore'

export const PHOTO_MAX_BYTES = 8 * 1024 * 1024
const TYPES: Record<string, { ext: string; magic: (b: Buffer) => boolean }> = {
  'image/png': { ext: 'png', magic: (b) => b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 },
  'image/jpeg': { ext: 'jpg', magic: (b) => b.length > 4 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  'image/webp': { ext: 'webp', magic: (b) => b.length > 12 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP' }
}
const EXT_TYPE: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' }
const PHOTO_ID = /^[a-f0-9]{24}$/
const LOG_MAX = 2000
const ITEM_ID = /^[a-z0-9][a-z0-9_.:-]{0,119}$/i

function requirePack(packId: string): void {
  assertSafeId(packId)
  if (!packExists(packId)) throw new Error(`Pack not found: ${packId}`)
}

// ───────────────────────── photos ─────────────────────────

/** Stores a data URL (png, jpeg or webp, at most 8 MB) and returns its id. The bytes must match the declared type. */
export async function savePracticePhoto(packId: string, dataUrl: string): Promise<{ id: string }> {
  requirePack(packId)
  const m = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(typeof dataUrl === 'string' ? dataUrl : '')
  if (!m) throw new Error('Photos must be PNG, JPEG or WebP images.')
  const type = TYPES[m[1]]
  if (m[2].length > Math.ceil((PHOTO_MAX_BYTES * 4) / 3) + 8) throw new Error('That photo is larger than 8 MB.')
  const bytes = Buffer.from(m[2], 'base64')
  if (bytes.length > PHOTO_MAX_BYTES) throw new Error('That photo is larger than 8 MB.')
  if (!type.magic(bytes)) throw new Error(`That file is not really a ${m[1].slice(6).toUpperCase()} image.`)
  const id = randomBytes(12).toString('hex')
  const dir = ensureDir(mediaDir(packId))
  writeFileSync(join(dir, `${id}.${type.ext}`), bytes)
  return { id }
}

/** The photo as a data URL, or null when the id is unknown. */
export async function getPracticePhoto(packId: string, id: string): Promise<string | null> {
  assertSafeId(packId)
  if (typeof id !== 'string' || !PHOTO_ID.test(id)) return null
  const dir = mediaDir(packId)
  if (!existsSync(dir)) return null
  const file = readdirSync(dir).find((f) => f.startsWith(`${id}.`))
  if (!file) return null
  const type = EXT_TYPE[file.slice(id.length + 1)]
  if (!type) return null
  const path = join(dir, file)
  if (statSync(path).size > PHOTO_MAX_BYTES) return null
  return `data:${type};base64,${readFileSync(path).toString('base64')}`
}

/** Loads a stored photo as { mediaType, base64 } for the AI judge. */
export async function loadPhotoForJudge(packId: string, id: string): Promise<{ mediaType: string; base64: string } | null> {
  const url = await getPracticePhoto(packId, id)
  const m = url ? /^data:([^;]+);base64,(.+)$/.exec(url) : null
  return m ? { mediaType: m[1], base64: m[2] } : null
}

// ───────────────────────── practice log ─────────────────────────

export async function listPracticeLog(packId: string): Promise<PracticeEntry[]> {
  assertSafeId(packId)
  const list = readJsonSafe<unknown>(practiceLogFile(packId), [])
  const entries = Array.isArray(list) ? (list as PracticeEntry[]) : []
  return [...entries].sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0))
}

/** For the practice-log instrument's grader: records one entry (what was made and how it was judged). */
export function appendPracticeEntry(packId: string, entry: Omit<PracticeEntry, 'id' | 'at'> & { at?: string }): PracticeEntry {
  assertSafeId(packId)
  const file = practiceLogFile(packId)
  const list = readJsonSafe<unknown>(file, [])
  const entries = Array.isArray(list) ? (list as PracticeEntry[]) : []
  const full: PracticeEntry = {
    id: randomBytes(8).toString('hex'),
    at: entry.at ?? new Date().toISOString(),
    itemId: entry.itemId,
    photoIds: entry.photoIds.filter((p) => PHOTO_ID.test(p)),
    notes: String(entry.notes ?? '').slice(0, 20_000),
    score: typeof entry.score === 'number' ? entry.score : null,
    feedbackMd: String(entry.feedbackMd ?? '')
  }
  entries.push(full)
  writeJsonAtomic(file, entries.slice(-LOG_MAX))
  return full
}

/** Deletes one log entry and the photos only that entry used (a photo another entry still shows is kept). Returns the photos removed. */
export async function deletePracticeEntry(packId: string, entryId: string): Promise<{ removedPhotos: number }> {
  requirePack(packId)
  const file = practiceLogFile(packId)
  const list = readJsonSafe<unknown>(file, [])
  const entries = Array.isArray(list) ? (list as PracticeEntry[]) : []
  const target = entries.find((e) => e.id === entryId)
  if (!target) throw new Error('That practice log entry no longer exists.')
  const rest = entries.filter((e) => e.id !== entryId)
  const stillUsed = new Set(rest.flatMap((e) => e.photoIds))
  const dir = mediaDir(packId)
  let removedPhotos = 0
  if (existsSync(dir)) {
    for (const pid of target.photoIds) {
      if (stillUsed.has(pid) || !PHOTO_ID.test(pid)) continue
      for (const f of readdirSync(dir).filter((x) => x.startsWith(`${pid}.`))) {
        rmSync(join(dir, f), { force: true })
        removedPhotos++
      }
    }
  }
  writeJsonAtomic(file, rest)
  return { removedPhotos }
}

// ───────────────────────── scratch state ─────────────────────────

export async function saveItemScratch(packId: string, itemId: string, state: unknown): Promise<void> {
  requirePack(packId)
  if (!ITEM_ID.test(itemId)) throw new Error('Invalid item id')
  const file = scratchFile(packId)
  const all = readJsonSafe<Record<string, unknown>>(file, {})
  const map = all && typeof all === 'object' && !Array.isArray(all) ? all : {}
  if (state === null || state === undefined) delete map[itemId]
  else {
    const size = jsonSize(state)
    if (size === null) throw new Error('Working state must be plain JSON.')
    if (size > SCRATCH_MAX_BYTES) throw new Error(`Working state is ${Math.round(size / 1024)} KB; the limit is ${SCRATCH_MAX_BYTES / 1024} KB.`)
    map[itemId] = state
  }
  writeJsonAtomic(file, map)
}

export async function getItemScratch(packId: string, itemId: string): Promise<unknown | null> {
  assertSafeId(packId)
  const all = readJsonSafe<Record<string, unknown>>(scratchFile(packId), {})
  return all && typeof all === 'object' && ITEM_ID.test(itemId) && Object.prototype.hasOwnProperty.call(all, itemId) ? all[itemId] : null
}
