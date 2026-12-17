// OWNER: CORE. Progress, SM-2 style scheduling, due items, stats, study time, summaries.
import { existsSync } from 'node:fs'
import type {
  DailyStats, ItemState, ModuleReadiness, Pack, PackProgress, PackProgressSummary, ReviewGrade, StudyStats
} from '../../shared/pack'
import { progressFile, readJsonSafe, statsFile, writeJsonAtomic } from './paths'
import { loadPack } from './packStore'
import { buildLegacySqlPack, LEGACY_PACK_ID } from './legacySqlPack'
import { loadAppSettings } from './settings'
import { getProgress as getLegacyProgress } from '../services/store'

const DAY_MS = 86_400_000
const round2 = (n: number): number => Math.round(n * 100) / 100

export function emptySummary(): PackProgressSummary {
  return { lessonsRead: 0, lessonsTotal: 0, itemsSeen: 0, itemsTotal: 0, dueNow: 0, mastery: 0, readiness: 0, modules: [], lastStudiedAt: null }
}

/** Local calendar date as YYYY-MM-DD. */
export function localDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// ───────────────────────── scheduling ─────────────────────────

export function gradeFromScore(score: number): ReviewGrade {
  return score >= 0.9 ? 'easy' : score >= 0.7 ? 'good' : score >= 0.5 ? 'hard' : 'again'
}

/**
 * Pure scheduling function. again: lapses+1, ease-0.2 (floor 1.3), interval 0, due in 10 minutes.
 * hard: ease-0.15 (floor 1.3), interval max(1, prev*1.2). good: 1 day if prev 0, 3 if prev 1, else prev*ease.
 * easy: ease+0.15 (the new ease is used), interval 3 if prev 0 else prev*ease*1.3.
 */
export function schedule(prev: ItemState | undefined, itemId: string, score: number, grade: ReviewGrade | undefined, now: Date): ItemState {
  const s = Math.min(1, Math.max(0, Number.isFinite(score) ? score : 0))
  const g = grade ?? gradeFromScore(s)
  const prevInterval = prev?.intervalDays ?? 0
  let ease = prev?.ease ?? 2.5
  let lapses = prev?.lapses ?? 0
  let interval: number
  let dueAt: number
  switch (g) {
    case 'again':
      lapses += 1
      ease = Math.max(1.3, round2(ease - 0.2))
      interval = 0
      dueAt = now.getTime() + 10 * 60_000
      break
    case 'hard':
      ease = Math.max(1.3, round2(ease - 0.15))
      interval = Math.max(1, prevInterval * 1.2)
      dueAt = now.getTime() + interval * DAY_MS
      break
    case 'good':
      interval = prevInterval <= 0 ? 1 : prevInterval === 1 ? 3 : prevInterval * ease
      dueAt = now.getTime() + interval * DAY_MS
      break
    case 'easy':
      ease = round2(ease + 0.15)
      interval = prevInterval <= 0 ? 3 : prevInterval * ease * 1.3
      dueAt = now.getTime() + interval * DAY_MS
      break
  }
  return {
    itemId,
    attempts: (prev?.attempts ?? 0) + 1,
    lastScore: s,
    bestScore: Math.max(prev?.bestScore ?? 0, s),
    lastAttemptAt: now.toISOString(),
    ease,
    intervalDays: Math.round(interval * 10_000) / 10_000,
    dueAt: new Date(dueAt).toISOString(),
    lapses
  }
}

// ───────────────────────── persistence ─────────────────────────

function emptyProgress(packId: string): PackProgress {
  return { packId, lessonsRead: [], items: {}, lastStudiedAt: null }
}

function normaliseProgress(packId: string, raw: Partial<PackProgress>): PackProgress {
  const items: Record<string, ItemState> = {}
  if (raw.items && typeof raw.items === 'object') {
    for (const [id, st] of Object.entries(raw.items)) {
      if (!st || typeof st !== 'object') continue
      items[id] = {
        itemId: id,
        attempts: Number(st.attempts) || 0,
        lastScore: typeof st.lastScore === 'number' ? st.lastScore : null,
        bestScore: typeof st.bestScore === 'number' ? st.bestScore : null,
        lastAttemptAt: typeof st.lastAttemptAt === 'string' ? st.lastAttemptAt : null,
        ease: typeof st.ease === 'number' && st.ease >= 1.3 ? st.ease : 2.5,
        intervalDays: typeof st.intervalDays === 'number' && st.intervalDays >= 0 ? st.intervalDays : 0,
        dueAt: typeof st.dueAt === 'string' ? st.dueAt : null,
        lapses: Number(st.lapses) || 0
      }
    }
  }
  return {
    packId,
    lessonsRead: Array.isArray(raw.lessonsRead) ? [...new Set(raw.lessonsRead.filter((x): x is string => typeof x === 'string'))] : [],
    items,
    lastStudiedAt: typeof raw.lastStudiedAt === 'string' ? raw.lastStudiedAt : null
  }
}

/** One-time import of the legacy SQL playground progress into the sql-server pack. */
function migrateLegacy(now: Date): PackProgress | null {
  let legacy
  try {
    legacy = getLegacyProgress()
  } catch {
    return null
  }
  const done = Array.isArray(legacy?.completedExercises) ? legacy.completedExercises : []
  const read = Array.isArray(legacy?.lessonsRead) ? legacy.lessonsRead : []
  if (done.length === 0 && read.length === 0) return null
  const pack = buildLegacySqlPack()
  const itemIds = new Set(pack.items.map((i) => i.id))
  const lessonIds = new Set(pack.lessons.map((l) => l.id))
  const progress = emptyProgress(LEGACY_PACK_ID)
  for (const id of done) if (itemIds.has(id)) progress.items[id] = schedule(undefined, id, 1, 'good', now)
  progress.lessonsRead = [...new Set(read.filter((id) => lessonIds.has(id)))]
  writeJsonAtomic(progressFile(LEGACY_PACK_ID), progress)
  return progress
}

export function loadProgress(packId: string): PackProgress {
  const file = progressFile(packId)
  if (!existsSync(file)) {
    if (packId === LEGACY_PACK_ID) {
      const migrated = migrateLegacy(new Date())
      if (migrated) return migrated
    }
    return emptyProgress(packId)
  }
  return normaliseProgress(packId, readJsonSafe<Partial<PackProgress>>(file, {}))
}

function saveProgress(p: PackProgress): void {
  writeJsonAtomic(progressFile(p.packId), p)
}

// ───────────────────────── daily stats ─────────────────────────

function loadDays(): DailyStats[] {
  const raw = readJsonSafe<{ days?: unknown }>(statsFile(), {})
  if (!Array.isArray(raw.days)) return []
  return raw.days
    .filter((d): d is DailyStats => !!d && typeof d === 'object' && typeof (d as DailyStats).date === 'string')
    .map((d) => ({ date: d.date, minutes: Number(d.minutes) || 0, itemsAnswered: Number(d.itemsAnswered) || 0, lessonsRead: Number(d.lessonsRead) || 0 }))
}

function bumpToday(now: Date, delta: Partial<Omit<DailyStats, 'date'>>): void {
  const days = loadDays()
  const key = localDate(now)
  let day = days.find((d) => d.date === key)
  if (!day) {
    day = { date: key, minutes: 0, itemsAnswered: 0, lessonsRead: 0 }
    days.push(day)
  }
  day.minutes = Math.round((day.minutes + (delta.minutes ?? 0)) * 10_000) / 10_000
  day.itemsAnswered += delta.itemsAnswered ?? 0
  day.lessonsRead += delta.lessonsRead ?? 0
  days.sort((a, b) => (a.date < b.date ? -1 : 1))
  writeJsonAtomic(statsFile(), { days: days.slice(-400) })
}

const isActive = (d: DailyStats | undefined): boolean => !!d && (d.minutes > 0 || d.itemsAnswered > 0)

/** Pure: streak, today, the last 30 days (oldest first, zero filled) and the goal. Dates are the local calendar. */
export function computeStats(days: DailyStats[], dailyGoalMinutes: number, now: Date): StudyStats {
  const byDate = new Map(days.map((d) => [d.date, d]))
  const dayAt = (offset: number): string => localDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset))
  const get = (date: string): DailyStats => byDate.get(date) ?? { date, minutes: 0, itemsAnswered: 0, lessonsRead: 0 }
  const last30: DailyStats[] = []
  for (let i = 29; i >= 0; i--) last30.push({ ...get(dayAt(i)) })
  let offset = isActive(byDate.get(dayAt(0))) ? 0 : 1
  let streak = 0
  while (isActive(byDate.get(dayAt(offset)))) {
    streak++
    offset++
  }
  return { streakDays: streak, today: { ...get(dayAt(0)) }, last30, dailyGoalMinutes }
}

// ───────────────────────── summaries ─────────────────────────

export function summarize(pack: Pack, progress: PackProgress, now: Date = new Date()): PackProgressSummary {
  const lessonIds = new Set(pack.lessons.map((l) => l.id))
  const read = new Set(progress.lessonsRead.filter((id) => lessonIds.has(id)))
  const nowMs = now.getTime()
  const best = (id: string): number => progress.items[id]?.bestScore ?? 0
  let itemsSeen = 0
  let dueNow = 0
  let masterySum = 0
  for (const it of pack.items) {
    const st = progress.items[it.id]
    if (st && st.attempts > 0) itemsSeen++
    if (st && st.dueAt && new Date(st.dueAt).getTime() <= nowMs) dueNow++
    masterySum += best(it.id)
  }
  const mastery = pack.items.length ? masterySum / pack.items.length : 0
  const lessonFraction = pack.lessons.length ? read.size / pack.lessons.length : 0
  // Lessons and items: 0.3 reading, 0.7 mastery. A pack with only one of them is judged on that alone, so it can reach 100%.
  const readiness = pack.lessons.length && pack.items.length ? 0.3 * lessonFraction + 0.7 * mastery : pack.items.length ? mastery : lessonFraction
  const modules: ModuleReadiness[] = pack.manifest.modules.map((m) => {
    const ls = pack.lessons.filter((l) => l.moduleId === m.id)
    const its = pack.items.filter((i) => i.moduleId === m.id)
    return {
      moduleId: m.id,
      lessonsRead: ls.filter((l) => read.has(l.id)).length,
      lessonsTotal: ls.length,
      itemsSeen: its.filter((i) => (progress.items[i.id]?.attempts ?? 0) > 0).length,
      itemsTotal: its.length,
      mastery: its.length ? its.reduce((a, i) => a + best(i.id), 0) / its.length : 0
    }
  })
  return {
    lessonsRead: read.size,
    lessonsTotal: pack.lessons.length,
    itemsSeen,
    itemsTotal: pack.items.length,
    dueNow,
    mastery,
    readiness,
    modules,
    lastStudiedAt: progress.lastStudiedAt
  }
}

// ───────────────────────── recording ─────────────────────────

/** Record one graded answer: attempts, scores, schedule, lastStudiedAt and today's itemsAnswered. */
export function recordOutcome(packId: string, itemId: string, score: number, opts?: { grade?: ReviewGrade; now?: Date }): ItemState {
  const now = opts?.now ?? new Date()
  const p = loadProgress(packId)
  const state = schedule(p.items[itemId], itemId, score, opts?.grade, now)
  p.items[itemId] = state
  p.lastStudiedAt = now.toISOString()
  saveProgress(p)
  bumpToday(now, { itemsAnswered: 1 })
  return state
}

// ───────────────────────── StudyApi ─────────────────────────

export async function getProgress(packId: string): Promise<PackProgress> {
  return loadProgress(packId)
}

export async function markLessonRead(packId: string, lessonId: string, read: boolean): Promise<PackProgressSummary> {
  const pack = loadPack(packId)
  if (!pack.lessons.some((l) => l.id === lessonId)) throw new Error(`Lesson not found: ${lessonId}`)
  const p = loadProgress(packId)
  const has = p.lessonsRead.includes(lessonId)
  const now = new Date()
  if (read && !has) {
    p.lessonsRead.push(lessonId)
    p.lastStudiedAt = now.toISOString()
    saveProgress(p)
    bumpToday(now, { lessonsRead: 1 })
  } else if (!read && has) {
    p.lessonsRead = p.lessonsRead.filter((id) => id !== lessonId)
    saveProgress(p)
  }
  return summarize(pack, p, now)
}

export async function dueItems(packId: string, limit: number): Promise<string[]> {
  const pack = loadPack(packId)
  const p = loadProgress(packId)
  const now = Date.now()
  const overdue: { id: string; due: number }[] = []
  const unseen: string[] = []
  for (const it of pack.items) {
    const st = p.items[it.id]
    if (!st || !st.dueAt) unseen.push(it.id)
    else if (new Date(st.dueAt).getTime() <= now) overdue.push({ id: it.id, due: new Date(st.dueAt).getTime() })
  }
  overdue.sort((a, b) => a.due - b.due)
  return [...overdue.map((o) => o.id), ...unseen].slice(0, Math.max(0, Math.floor(limit)))
}

export async function resetProgress(packId: string): Promise<PackProgressSummary> {
  const pack = loadPack(packId)
  const fresh = emptyProgress(packId)
  saveProgress(fresh)
  return summarize(pack, fresh)
}

export async function stats(now: Date = new Date()): Promise<StudyStats> {
  return computeStats(loadDays(), loadAppSettings().dailyGoalMinutes, now)
}

export async function logStudyTime(packId: string, seconds: number, now: Date = new Date()): Promise<StudyStats> {
  loadPack(packId) // rejects for unknown packs
  const s = Number(seconds)
  if (Number.isFinite(s) && s > 0) {
    bumpToday(now, { minutes: Math.min(s, 3600 * 4) / 60 })
    const p = loadProgress(packId)
    p.lastStudiedAt = now.toISOString()
    saveProgress(p)
  }
  return stats(now)
}
