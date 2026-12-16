// Procedure instrument: scaling and rounding, baker's percentages, timer maths, validation, grading blends, the practice log.
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import type { InstrumentItem } from '../src/shared/pack'
import type { ProcedureConfig } from '../src/shared/instruments'
import {
  bakersPercentages, blendProcedureScore, emptyScratch, flourForTotal, formatClock, formatDuration, formatPct, formatQuarters, newTimer, pauseTimer, resetTimer, sanitizeScratch,
  scaleForYield, scaleQuantity, startTimer, timerDone, timerRemainingMs, timerRunning, totalActiveSeconds, totalTimedSeconds, validateProcedureConfig, PROCEDURE_PROMPT_EXAMPLE
} from '../src/shared/procedure'
import { configureStore } from '../src/main/services/store'
import { configureStudyPaths } from '../src/main/study/paths'
import { setLlmForTests } from '../src/main/study/llm'
import { answer } from '../src/main/study/grading'
import { createEmptyPack, loadPack, saveItem } from '../src/main/study/packStore'
import { listPracticeLog } from '../src/main/study/practice'
import { validateItems } from '../src/main/study/validate'
import { getInstrument } from '../src/main/instruments'
import { FAKE_INSTRUMENT_ITEMS } from '../src/main/study/fakeLlm'

beforeEach(() => {
  const dir = mkdtempSync(join(tmpdir(), 'procedure-'))
  configureStudyPaths({ dataDir: dir, builtinDir: mkdtempSync(join(tmpdir(), 'procedure-builtin-')) })
  configureStore({ dir })
  setLlmForTests(null)
})

const cfg: ProcedureConfig = {
  title: 'Loaf', yield: { amount: 1, unit: 'loaf' }, scalable: true,
  ingredients: [
    { name: 'Bread flour', qty: 500, unit: 'g', base: true },
    { name: 'Water', qty: 350, unit: 'g' },
    { name: 'Salt', qty: 10, unit: 'g' },
    { name: 'Instant yeast', qty: 5, unit: 'g' }
  ],
  steps: [{ text: 'Mix' }, { text: 'Rest', timerSeconds: 600, passive: true }, { text: 'Knead', timerSeconds: 300 }, { text: 'Bake', timerSeconds: 1200, passive: true }]
}

const proc = (over: Partial<InstrumentItem> = {}): InstrumentItem => ({
  id: 'p1', moduleId: 'getting-started', difficulty: 'basic', tags: [], title: 'Run', type: 'instrument', instrument: 'procedure', promptMd: 'Cook it.', config: cfg, ...over
})

describe('scaling and rounding', () => {
  it('rounds grams to 1 g', () => {
    expect(scaleQuantity(350, 'g', 0.5).text).toBe('175 g')
    expect(scaleQuantity(333, 'g', 0.5).value).toBe(167)
    expect(scaleQuantity(10, 'g', 0.25).value).toBe(3)
    expect(scaleQuantity(1.2, 'kg', 2).text).toBe('2.4 kg')
  })
  it('rounds ml to 1 up to 50 and to 5 above', () => {
    expect(scaleQuantity(40, 'ml', 1.1).value).toBe(44)
    expect(scaleQuantity(48, 'ml', 1.04).value).toBe(50)
    expect(scaleQuantity(60, 'ml', 1.2).value).toBe(70) // 72 -> 70
    expect(scaleQuantity(333, 'ml', 1).value).toBe(335)
  })
  it('rounds spoons and cups to quarters and writes fractions', () => {
    expect(scaleQuantity(1, 'tsp', 1.5).text).toBe('1½ tsp')
    expect(scaleQuantity(1, 'tbsp', 0.25).text).toBe('¼ tbsp')
    expect(scaleQuantity(0.75, 'cup', 2).text).toBe('1½ cup')
    expect(scaleQuantity(1, 'tsp', 1.1).value).toBe(1)
    expect(scaleQuantity(1, 'tsp', 0.1).value).toBe(0.25)
    expect(formatQuarters(2.75)).toBe('2¾')
    expect(formatQuarters(0.99)).toBe('1')
  })
  it('rounds counts to whole numbers and says so when the amount was not whole', () => {
    const half = scaleQuantity(1, '', 0.5)
    expect(half.value).toBe(1) // 0.5 rounds to 1 (Math.round) and a note explains
    expect(half.note).toMatch(/0\.5/)
    const eggs = scaleQuantity(3, 'eggs', 1.5)
    expect(eggs.value).toBe(5) // 4.5 -> 5
    expect(eggs.note).toBeTruthy()
    expect(scaleQuantity(2, 'eggs', 2).note).toBeUndefined()
  })
  it('keeps unknown units and leaves exactly scaled numbers readable', () => {
    expect(scaleQuantity(1, 'pinch', 2).text).toBe('2 pinch')
    expect(scaleQuantity(1.5, 'bunch', 1.5).value).toBe(2.25)
  })
  it('works out a scale from a target yield', () => {
    expect(scaleForYield({ yield: { amount: 4, unit: 'rolls' } }, 6)).toBe(1.5)
    expect(scaleForYield({ yield: { amount: 4, unit: 'rolls' } }, 0)).toBeNull()
    expect(scaleForYield({}, 6)).toBeNull()
  })
})

describe("baker's percentages", () => {
  it('computes flour = 100% and each ingredient from the quantities', () => {
    const t = bakersPercentages(cfg.ingredients)
    expect(t?.baseGrams).toBe(500)
    expect(t?.rows.map((r) => r.pct)).toEqual([100, 70, 2, 1])
    expect(t?.hydration).toBe(70)
    expect(t?.totalPct).toBe(173)
  })
  it('sums several base flours and prefers a given percentage', () => {
    const t = bakersPercentages([
      { name: 'White flour', qty: 400, unit: 'g', base: true }, { name: 'Rye flour', qty: 100, unit: 'g', base: true },
      { name: 'Water', qty: 350, unit: 'g' }, { name: 'Salt', qty: 10, unit: 'g', bakersPct: 2.5 }
    ])
    expect(t?.baseGrams).toBe(500)
    expect(t?.rows.map((r) => r.pct)).toEqual([80, 20, 70, 2.5])
    expect(t?.rows[3].given).toBe(true)
  })
  it('counts milk but not butter, oil or eggs as hydration, and ml as grams', () => {
    const t = bakersPercentages([
      { name: 'Flour', qty: 1, unit: 'kg', base: true }, { name: 'Whole milk', qty: 400, unit: 'ml' }, { name: 'Water', qty: 200, unit: 'g' }, { name: 'Butter', qty: 50, unit: 'g' }, { name: 'Egg', qty: 1, unit: '' }
    ])
    expect(t?.baseGrams).toBe(1000)
    expect(t?.hydration).toBe(60)
    expect(t?.rows[4].pct).toBeNull()
  })
  it('has no table without a base, and no hydration without water', () => {
    expect(bakersPercentages([{ name: 'Flour', qty: 500, unit: 'g' }, { name: 'Water', qty: 350, unit: 'g' }])).toBeNull()
    expect(bakersPercentages(undefined)).toBeNull()
    expect(bakersPercentages([{ name: 'Flour', qty: 500, unit: 'g', base: true }, { name: 'Salt', qty: 10, unit: 'g' }])?.hydration).toBeNull()
    expect(bakersPercentages([{ name: 'Flour', qty: 2, unit: 'cup', base: true }])).toBeNull() // base without a weight
  })
  it('formats percentages and finds flour for a target weight (King Arthur method)', () => {
    expect(formatPct(70)).toBe('70%')
    expect(formatPct(0.5)).toBe('0.5%')
    expect(formatPct(1.2)).toBe('1.2%')
    expect(Math.round(flourForTotal(3000, [100, 82, 2, 0.5, 5]))).toBe(1583) // the 3 kg ciabatta example, 189.5%
    expect(Math.round(flourForTotal(1000, [100, 70, 2, 1]))).toBe(578)
  })
})

describe('durations and timers', () => {
  it('formats durations and clocks', () => {
    expect(formatDuration(45)).toBe('45 s')
    expect(formatDuration(150)).toBe('2 min 30 s')
    expect(formatDuration(3600)).toBe('1 h')
    expect(formatDuration(3900)).toBe('1 h 5 min')
    expect(formatClock(90)).toBe('1:30')
    expect(formatClock(3725)).toBe('1:02:05')
    expect(formatClock(0.2)).toBe('0:01')
  })
  it('totals timed and hands-on time', () => {
    expect(totalTimedSeconds(cfg.steps)).toBe(2100)
    expect(totalActiveSeconds(cfg.steps)).toBe(300)
  })
  it('keeps the right time left when the app is closed and reopened (wall clock)', () => {
    const t0 = 1_000_000
    let t = startTimer(newTimer(600), t0)
    expect(timerRunning(t, t0 + 1000)).toBe(true)
    expect(timerRemainingMs(t, t0 + 100_000)).toBe(500_000)
    const saved = JSON.parse(JSON.stringify(t)) // what saveItemScratch stores
    expect(timerRemainingMs(saved, t0 + 400_000)).toBe(200_000) // reopened 400 s later
    expect(timerDone(saved, t0 + 600_000)).toBe(true)
    expect(timerRemainingMs(saved, t0 + 9_000_000)).toBe(0)
    t = pauseTimer(t, t0 + 200_000)
    expect(t.endsAt).toBeNull()
    expect(t.remainingMs).toBe(400_000)
    expect(timerRemainingMs(t, t0 + 99_999_999)).toBe(400_000) // paused: time does not pass
    t = startTimer(t, t0 + 300_000)
    expect(timerRemainingMs(t, t0 + 400_000)).toBe(300_000)
    expect(resetTimer(t)).toEqual(newTimer(600))
    expect(startTimer(startTimer(newTimer(10), 5), 9).endsAt).toBe(10_005) // starting twice does not restart it
  })
  it('sanitises saved scratch state against the config', () => {
    expect(sanitizeScratch(null, cfg)).toBeNull()
    const s = sanitizeScratch({ v: 1, scale: 500, started: true, current: 99, completed: [0, 2, 2, 9, -1, 'x'], notes: 5, activeSeconds: -4, timers: { '1': { durationMs: 600000, remainingMs: 1, endsAt: 5 }, '0': { durationMs: 1, remainingMs: 1, endsAt: null }, '7': {} } }, cfg)
    expect(s).toMatchObject({ scale: 20, started: true, current: 4, completed: [0, 2], notes: '', activeSeconds: 0 })
    expect(Object.keys(s?.timers ?? {})).toEqual(['1']) // step 0 has no timer, step 7 does not exist
    expect(emptyScratch().started).toBe(false)
  })
})

describe('validateConfig', () => {
  it('accepts the prompt example and coerces numeric strings', () => {
    const ex = PROCEDURE_PROMPT_EXAMPLE.config
    expect(validateProcedureConfig(ex, 'c').ok).toBeTruthy()
    const v = validateProcedureConfig({ title: ' T ', steps: [{ text: 'a', timerSeconds: '90' }, 'plain text step'], ingredients: [{ name: 'x', qty: '2.5', unit: ' g ' }] }, 'c')
    expect(v.ok?.steps).toEqual([{ text: 'a', timerSeconds: 90 }, { text: 'plain text step' }])
    expect(v.ok?.ingredients?.[0]).toEqual({ name: 'x', qty: 2.5, unit: 'g' })
    expect(v.ok?.title).toBe('T')
  })
  it('rejects empty steps, missing title, non-positive quantities, bad timers and yields', () => {
    const bad = (c: unknown): string => JSON.stringify(validateProcedureConfig(c, 'c').issues)
    expect(validateProcedureConfig(null, 'c').ok).toBeNull()
    expect(bad({ title: 'x', steps: [] })).toMatch(/at least one step/)
    expect(bad({ steps: [{ text: 'a' }] })).toMatch(/title/)
    expect(bad({ title: 'x', steps: [{ text: '' }] })).toMatch(/no text/)
    expect(bad({ title: 'x', steps: [{ text: 'a' }], ingredients: [{ name: 'flour', qty: 0, unit: 'g' }] })).toMatch(/greater than zero/)
    expect(bad({ title: 'x', steps: [{ text: 'a' }], ingredients: [{ name: 'flour', qty: -3, unit: 'g' }] })).toMatch(/greater than zero/)
    expect(bad({ title: 'x', steps: [{ text: 'a', timerSeconds: 0 }] })).toMatch(/between 1 second and 24 hours/)
    expect(bad({ title: 'x', steps: [{ text: 'a', timerSeconds: 86401 }] })).toMatch(/24 hours/)
    expect(validateProcedureConfig({ title: 'x', steps: [{ text: 'a', timerSeconds: 1 }, { text: 'b', timerSeconds: 86400 }] }, 'c').ok).toBeTruthy()
    expect(bad({ title: 'x', steps: [{ text: 'a' }], yield: { amount: -1, unit: 'loaf' } })).toMatch(/yield/)
    expect(bad({ title: 'x', steps: [{ text: 'a' }], yield: { amount: 1e9, unit: 'loaf' } })).toMatch(/yield/)
  })
  it('warns when the base ingredient has no weight', () => {
    const v = validateProcedureConfig({ title: 'x', steps: [{ text: 'a' }], ingredients: [{ name: 'Flour', qty: 2, unit: 'cup', base: true }] }, 'c')
    expect(v.ok).toBeTruthy()
    expect(v.issues.some((i) => i.severity === 'warning')).toBe(true)
  })
  it('is registered, its example item passes validateItems, and Studio fake items validate', () => {
    expect(getInstrument('procedure')?.promptGuide).toContain('Example item')
    const guideExample = JSON.parse(getInstrument('procedure')!.promptGuide.split('Example item:\n')[1])
    const r = validateItems([{ ...guideExample, moduleId: 'module-1' }], ['module-1'], [], 'x', { instruments: ['procedure'] } as never)
    expect(r.issues.filter((i) => i.severity === 'error')).toEqual([])
    expect(r.ok).toHaveLength(1)
    const fake = FAKE_INSTRUMENT_ITEMS.procedure(1)
    expect(validateProcedureConfig(fake.config, 'c').ok).toBeTruthy()
  })
})

describe('grading', () => {
  const sub = (done: number[], extra: object = {}) => ({ scale: 1, completedSteps: done, notes: '', durationSeconds: 1800, ...extra })
  it('blends 0.4 completion with 0.6 rubric self-score', () => {
    expect(blendProcedureScore(1, 0)).toBeCloseTo(0.4)
    expect(blendProcedureScore(0.5, 1)).toBeCloseTo(0.8)
    expect(blendProcedureScore(0.5, undefined)).toBe(0.5)
    expect(blendProcedureScore(0, 1)).toBeCloseTo(0.6)
  })
  it('scores completion only without a rubric and records the run in the practice log', async () => {
    const p = await createEmptyPack('Kitchen', 'skill')
    const id = p.manifest.id
    await saveItem(id, proc())
    const o = await answer(id, 'p1', { type: 'instrument', instrument: 'procedure', submission: sub([0, 1, 2], { notes: 'Too salty' }) })
    expect(o.score).toBe(0.75)
    expect(o.gradedBy).toBe('self')
    expect(o.feedbackMd).toMatch(/3 of 4 steps/)
    expect(o.feedbackMd).toMatch(/Skipped[\s\S]*Step 4: Bake/)
    expect(o.feedbackMd).toMatch(/Too salty/)
    expect(o.detail).toMatchObject({ completed: 3, total: 4, skipped: [{ index: 3, text: 'Bake' }], rubricScore: null })
    const log = await listPracticeLog(id)
    expect(log).toHaveLength(1)
    expect(log[0]).toMatchObject({ itemId: 'p1', score: 0.75, photoIds: [] })
    expect(log[0].notes).toMatch(/Loaf: 3 of 4 steps/)
  })
  it('uses the learner rubric self-score when the item has a rubric', async () => {
    const p = await createEmptyPack('Kitchen', 'skill')
    const id = p.manifest.id
    await saveItem(id, proc({ rubric: [{ point: 'Golden crust', weight: 1 }] }))
    const o = await answer(id, 'p1', { type: 'instrument', instrument: 'procedure', submission: sub([0, 1, 2, 3]), selfScore: 0.5 })
    expect(o.score).toBeCloseTo(0.4 * 1 + 0.6 * 0.5)
    expect(o.detail).toMatchObject({ rubricScore: 0.5, completionScore: 1 })
    const none = await answer(id, 'p1', { type: 'instrument', instrument: 'procedure', submission: sub([0, 1]) })
    expect(none.score).toBe(0.5) // a rubric but no self-check: completion only
  })
  it('rejects malformed submissions and records nothing', async () => {
    const p = await createEmptyPack('Kitchen', 'skill')
    const id = p.manifest.id
    await saveItem(id, proc())
    for (const bad of [null, 'x', { scale: 1, completedSteps: 'a' }, { scale: 1, completedSteps: [9], notes: '', durationSeconds: 1 }, { scale: 0, completedSteps: [], notes: '', durationSeconds: 1 }, { scale: 1, completedSteps: [-1] }]) {
      await expect(answer(id, 'p1', { type: 'instrument', instrument: 'procedure', submission: bad })).rejects.toThrow()
    }
    expect(await listPracticeLog(id)).toHaveLength(0)
  })
  it('lists scaled ingredients in the detail', async () => {
    const p = await createEmptyPack('Kitchen', 'skill')
    await saveItem(p.manifest.id, proc())
    const o = await answer(p.manifest.id, 'p1', { type: 'instrument', instrument: 'procedure', submission: sub([0, 1, 2, 3], { scale: 0.5 }) })
    expect((o.detail as { scaled: { name: string; text: string }[] }).scaled[1]).toEqual({ name: 'Water', text: '175 g' })
    expect(o.feedbackMd).toMatch(/½×/)
    expect(loadPack(p.manifest.id).items).toHaveLength(1)
  })
})
