import { describe, it, expect, beforeEach } from 'vitest'
import { mkdtempSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { configureStudyPaths } from '../src/main/study/paths'
import { configureStore, markExercise, markLesson } from '../src/main/services/store'
import { computeStats, dueItems, getProgress, loadProgress, logStudyTime, markLessonRead, recordOutcome, resetProgress, schedule, stats, summarize } from '../src/main/study/progress'
import { createEmptyPack, saveItem, saveLesson } from '../src/main/study/packStore'
import { saveSettings } from '../src/main/study/settings'
import { lesson, recall } from './fixtures/core/factory'
import type { DailyStats, ItemState } from '../src/shared/pack'

let dir: string
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'study-core-'))
  configureStudyPaths({ dataDir: dir })
  configureStore({ dir })
})

const NOW = new Date('2026-12-16T10:00:00.000Z')
const days = (n: number): number => n * 86_400_000
const state = (over: Partial<ItemState>): ItemState => ({ itemId: 'x', attempts: 1, lastScore: 1, bestScore: 1, lastAttemptAt: null, ease: 2.5, intervalDays: 0, dueAt: null, lapses: 0, ...over })

describe('schedule', () => {
  it('first review: good -> 1 day, easy -> 3 days, hard -> 1 day, again -> 10 minutes', () => {
    const good = schedule(undefined, 'x', 0.8, undefined, NOW)
    expect(good.intervalDays).toBe(1)
    expect(new Date(good.dueAt!).getTime() - NOW.getTime()).toBe(days(1))
    expect(good.attempts).toBe(1)
    const easy = schedule(undefined, 'x', 1, undefined, NOW)
    expect(easy.intervalDays).toBe(3)
    expect(easy.ease).toBe(2.65)
    const hard = schedule(undefined, 'x', 0.6, undefined, NOW)
    expect(hard.intervalDays).toBe(1)
    expect(hard.ease).toBe(2.35)
    const again = schedule(undefined, 'x', 0.2, undefined, NOW)
    expect(again.intervalDays).toBe(0)
    expect(again.lapses).toBe(1)
    expect(again.ease).toBe(2.3)
    expect(new Date(again.dueAt!).getTime() - NOW.getTime()).toBe(10 * 60_000)
  })
  it('later reviews follow the interval rules', () => {
    expect(schedule(state({ intervalDays: 1 }), 'x', 0.8, undefined, NOW).intervalDays).toBe(3)
    expect(schedule(state({ intervalDays: 10, ease: 2 }), 'x', 0.8, undefined, NOW).intervalDays).toBe(20)
    expect(schedule(state({ intervalDays: 10, ease: 2 }), 'x', 0.55, undefined, NOW).intervalDays).toBe(12)
    expect(schedule(state({ intervalDays: 10, ease: 2 }), 'x', 1, undefined, NOW).intervalDays).toBeCloseTo(10 * 2.15 * 1.3, 3)
    const lapsed = schedule(state({ intervalDays: 10, ease: 2.5, lapses: 2 }), 'x', 0, undefined, NOW)
    expect(lapsed.intervalDays).toBe(0)
    expect(lapsed.lapses).toBe(3)
  })
  it('ease never drops below 1.3', () => {
    let s: ItemState | undefined
    for (let i = 0; i < 12; i++) s = schedule(s, 'x', 0, undefined, NOW)
    expect(s!.ease).toBe(1.3)
    expect(schedule(state({ ease: 1.3 }), 'x', 0.6, undefined, NOW).ease).toBe(1.3)
  })
  it('score maps to a grade at the 0.9 / 0.7 / 0.5 boundaries and an explicit grade wins', () => {
    expect(schedule(undefined, 'x', 0.9, undefined, NOW).intervalDays).toBe(3)
    expect(schedule(undefined, 'x', 0.7, undefined, NOW).intervalDays).toBe(1)
    expect(schedule(undefined, 'x', 0.69, undefined, NOW).ease).toBe(2.35)
    expect(schedule(undefined, 'x', 0.5, undefined, NOW).ease).toBe(2.35)
    expect(schedule(undefined, 'x', 0.49, undefined, NOW).lapses).toBe(1)
    expect(schedule(undefined, 'x', 1, 'again', NOW).lapses).toBe(1)
  })
  it('tracks best and last score', () => {
    const a = schedule(undefined, 'x', 0.9, undefined, NOW)
    const b = schedule(a, 'x', 0.4, undefined, NOW)
    expect(b.bestScore).toBe(0.9)
    expect(b.lastScore).toBe(0.4)
    expect(b.attempts).toBe(2)
  })
})

describe('summarize and readiness', () => {
  it('computes mastery, readiness, per-module numbers and dueNow', async () => {
    const { manifest } = await createEmptyPack('Readiness', 'skill')
    const id = manifest.id
    await saveLesson(id, lesson('l1', 'getting-started'))
    await saveLesson(id, lesson('l2', 'getting-started'))
    for (const n of ['i1', 'i2', 'i3', 'i4']) await saveItem(id, recall(n, 'getting-started'))
    await markLessonRead(id, 'l1', true)
    recordOutcome(id, 'i1', 1, { now: new Date(NOW.getTime() - days(3)) }) // easy, due in 3 days from then = now
    recordOutcome(id, 'i2', 0.5, { now: NOW }) // hard, best 0.5
    const { loadPack } = await import('../src/main/study/packStore')
    const s = summarize(loadPack(id), loadProgress(id), new Date(NOW.getTime() + 1000))
    expect(s.lessonsRead).toBe(1)
    expect(s.lessonsTotal).toBe(2)
    expect(s.itemsSeen).toBe(2)
    expect(s.itemsTotal).toBe(4)
    expect(s.mastery).toBeCloseTo((1 + 0.5) / 4, 6)
    expect(s.readiness).toBeCloseTo(0.3 * 0.5 + 0.7 * 0.375, 6)
    expect(s.dueNow).toBe(1)
    expect(s.modules).toHaveLength(1)
    expect(s.modules[0]).toMatchObject({ moduleId: 'getting-started', lessonsRead: 1, lessonsTotal: 2, itemsSeen: 2, itemsTotal: 4 })
    expect(s.modules[0].mastery).toBeCloseTo(0.375, 6)
  })
  it('a pack with only lessons is judged on reading, one with only items on mastery', () => {
    const mod = { manifest: { modules: [] } as never, cheatsheet: [] }
    const l = (id: string) => ({ id }) as never
    const it = (id: string) => ({ id, moduleId: 'm' }) as never
    const pr = (read: string[], items: Record<string, number>) => ({ packId: 'x', lessonsRead: read, lastStudiedAt: null, items: Object.fromEntries(Object.entries(items).map(([k, v]) => [k, { attempts: 1, bestScore: v }])) as never })
    expect(summarize({ ...mod, lessons: [l('a'), l('b')], items: [] }, pr(['a', 'b'], {})).readiness).toBe(1)
    expect(summarize({ ...mod, lessons: [l('a'), l('b')], items: [] }, pr(['a'], {})).readiness).toBeCloseTo(0.5, 6)
    expect(summarize({ ...mod, lessons: [], items: [it('i'), it('j')] }, pr([], { i: 1, j: 0.5 })).readiness).toBeCloseTo(0.75, 6)
    expect(summarize({ ...mod, lessons: [l('a')], items: [it('i')] }, pr(['a'], { i: 1 })).readiness).toBeCloseTo(1, 6)
  })
  it('an unstudied pack has zero readiness', () => {
    expect(summarize({ manifest: { modules: [] } as never, lessons: [], items: [], cheatsheet: [] }, { packId: 'x', lessonsRead: [], items: {}, lastStudiedAt: null }).readiness).toBe(0)
  })
})

describe('dueItems', () => {
  it('lists most overdue first, then unseen in pack order, and respects the limit', async () => {
    const { manifest } = await createEmptyPack('Due', 'skill')
    const id = manifest.id
    for (const n of ['a', 'b', 'c', 'd', 'e']) await saveItem(id, recall(n, 'getting-started'))
    const past = (d: number): Date => new Date(Date.now() - days(d))
    recordOutcome(id, 'b', 0, { now: past(1) }) // due 10 minutes after yesterday: overdue by ~1 day
    recordOutcome(id, 'd', 0, { now: past(5) }) // more overdue
    recordOutcome(id, 'e', 1, { now: new Date() }) // not due for 3 days: excluded
    expect(await dueItems(id, 10)).toEqual(['d', 'b', 'a', 'c'])
    expect(await dueItems(id, 3)).toEqual(['d', 'b', 'a'])
    expect(await dueItems(id, 0)).toEqual([])
  })
})

describe('stats', () => {
  const day = (date: string, minutes = 0, itemsAnswered = 0): DailyStats => ({ date, minutes, itemsAnswered, lessonsRead: 0 })
  const noon = new Date(2026, 11, 16, 12, 0, 0) // local noon, 16 Dec 2026

  it('counts consecutive active days ending today', () => {
    const s = computeStats([day('2026-12-16', 5), day('2026-12-15', 0, 3), day('2026-12-14', 1)], 30, noon)
    expect(s.streakDays).toBe(3)
    expect(s.last30).toHaveLength(30)
    expect(s.last30[29].date).toBe('2026-12-16')
    expect(s.last30[0].date).toBe('2026-11-17')
  })
  it('keeps the streak alive when today has no activity yet', () => {
    expect(computeStats([day('2026-12-15', 2), day('2026-12-14', 2)], 30, noon).streakDays).toBe(2)
  })
  it('a gap breaks the streak', () => {
    expect(computeStats([day('2026-12-16', 2), day('2026-12-14', 2)], 30, noon).streakDays).toBe(1)
    expect(computeStats([day('2026-12-13', 2)], 30, noon).streakDays).toBe(0)
    expect(computeStats([], 30, noon).streakDays).toBe(0)
  })
  it('a day with zero minutes and zero answers is not active', () => {
    expect(computeStats([day('2026-12-16', 0, 0), day('2026-12-15', 4)], 30, noon).streakDays).toBe(1)
  })
  it('uses the local calendar date, not UTC', () => {
    const lateEvening = new Date(2026, 11, 16, 23, 30, 0)
    const earlyMorning = new Date(2026, 11, 16, 0, 20, 0)
    expect(computeStats([day('2026-12-16', 1)], 30, lateEvening).today.date).toBe('2026-12-16')
    expect(computeStats([day('2026-12-16', 1)], 30, earlyMorning).today.minutes).toBe(1)
  })
  it('logStudyTime accumulates fractional minutes; recordOutcome counts answers; goal comes from settings', async () => {
    const { manifest } = await createEmptyPack('Time', 'skill')
    await saveItem(manifest.id, recall('q', 'getting-started'))
    await saveSettings({ dailyGoalMinutes: 45 })
    await logStudyTime(manifest.id, 20)
    const s = await logStudyTime(manifest.id, 40)
    expect(s.today.minutes).toBeCloseTo(1, 3)
    expect(s.dailyGoalMinutes).toBe(45)
    recordOutcome(manifest.id, 'q', 1)
    const after = await stats()
    expect(after.today.itemsAnswered).toBe(1)
    expect(after.streakDays).toBe(1)
    expect(after.last30).toHaveLength(30)
  })
})

describe('progress state', () => {
  it('markLessonRead toggles, resetProgress clears', async () => {
    const { manifest } = await createEmptyPack('Reads', 'skill')
    await saveLesson(manifest.id, lesson('l1', 'getting-started'))
    expect((await markLessonRead(manifest.id, 'l1', true)).lessonsRead).toBe(1)
    expect((await getProgress(manifest.id)).lessonsRead).toEqual(['l1'])
    expect((await markLessonRead(manifest.id, 'l1', false)).lessonsRead).toBe(0)
    await markLessonRead(manifest.id, 'l1', true)
    expect((await resetProgress(manifest.id)).lessonsRead).toBe(0)
    await expect(markLessonRead(manifest.id, 'nope', true)).rejects.toThrow(/not found/i)
  })
})

describe('legacy progress migration', () => {
  it('imports completed exercises and lessons read once, then leaves the file alone', async () => {
    markExercise('ex-select-01')
    markExercise('not-a-real-exercise')
    markLesson('found-server-instance')
    const p = loadProgress('sql-server')
    expect(Object.keys(p.items)).toEqual(['ex-select-01'])
    expect(p.items['ex-select-01']).toMatchObject({ attempts: 1, lastScore: 1, bestScore: 1, intervalDays: 1 })
    expect(p.lessonsRead).toEqual(['found-server-instance'])
    expect(existsSync(join(dir, 'progress', 'sql-server.json'))).toBe(true)
    markExercise('ex-select-02')
    expect(Object.keys(loadProgress('sql-server').items)).toEqual(['ex-select-01'])
    await resetProgress('sql-server')
    expect(Object.keys(loadProgress('sql-server').items)).toEqual([])
  })
  it('does nothing when the legacy store is empty', () => {
    expect(loadProgress('sql-server')).toEqual({ packId: 'sql-server', lessonsRead: [], items: {}, lastStudiedAt: null })
    expect(existsSync(join(dir, 'progress', 'sql-server.json'))).toBe(false)
  })
})
