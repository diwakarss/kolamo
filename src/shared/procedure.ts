// Pure code of the procedure instrument (recipes and other stepwise physical tasks), shared by the main-process grader,
// the renderer and the browser mock. No imports from main or renderer.
import type { ProcedureConfig, ProcedureSubmission } from './instruments'
import type { RubricPoint, ValidationIssue } from './pack'

export type Ingredient = NonNullable<ProcedureConfig['ingredients']>[number]
export type Step = ProcedureConfig['steps'][number]

const isRec = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const err = (where: string, message: string): ValidationIssue => ({ severity: 'error', where, message })
const warn = (where: string, message: string): ValidationIssue => ({ severity: 'warning', where, message })
const toNum = (v: unknown): number | null => {
  if (typeof v === 'number' && Number.isFinite(v)) return v
  if (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v))) return Number(v)
  return null
}

export const TIMER_MIN_SECONDS = 1
export const TIMER_MAX_SECONDS = 24 * 3600
export const COMPLETION_WEIGHT = 0.4
export const RUBRIC_WEIGHT = 0.6

// ───────────────────────── units and scaling ─────────────────────────

export type UnitKind = 'mass' | 'volume' | 'spoon' | 'count' | 'other'

const MASS = new Set(['g', 'gram', 'grams', 'kg', 'kilogram', 'kilograms', 'oz', 'lb'])
const VOLUME = new Set(['ml', 'millilitre', 'millilitres', 'milliliter', 'milliliters', 'l', 'litre', 'litres', 'liter', 'liters'])
const SPOON = new Set(['tsp', 'teaspoon', 'teaspoons', 'tbsp', 'tablespoon', 'tablespoons', 'cup', 'cups'])
const COUNT = new Set(['', 'pc', 'pcs', 'piece', 'pieces', 'whole', 'egg', 'eggs', 'clove', 'cloves', 'slice', 'slices', 'item', 'items', 'x'])

export function unitKind(unit: string): UnitKind {
  const u = String(unit ?? '').trim().toLowerCase()
  if (MASS.has(u)) return 'mass'
  if (VOLUME.has(u)) return 'volume'
  if (SPOON.has(u)) return 'spoon'
  if (COUNT.has(u)) return 'count'
  return 'other'
}

const toGrams = (qty: number, unit: string): number | null => {
  const u = unit.trim().toLowerCase()
  if (u === 'g' || u === 'gram' || u === 'grams') return qty
  if (u === 'kg' || u === 'kilogram' || u === 'kilograms') return qty * 1000
  return null
}

/** Display text for a unit ("grams" -> "g"). Unknown units are shown as given. */
export function unitLabel(unit: string): string {
  const u = String(unit ?? '').trim()
  const k = u.toLowerCase()
  if (k === 'gram' || k === 'grams') return 'g'
  if (k === 'kilogram' || k === 'kilograms') return 'kg'
  if (k === 'millilitre' || k === 'millilitres' || k === 'milliliter' || k === 'milliliters') return 'ml'
  if (k === 'litre' || k === 'litres' || k === 'liter' || k === 'liters') return 'l'
  if (k === 'teaspoon' || k === 'teaspoons') return 'tsp'
  if (k === 'tablespoon' || k === 'tablespoons') return 'tbsp'
  if (k === 'cups') return 'cup'
  if (k === 'x' || k === 'whole') return ''
  return u
}

const FRACTIONS: Record<number, string> = { 0.25: '¼', 0.5: '½', 0.75: '¾' }

/** 1.5 -> "1½", 0.25 -> "¼", 2 -> "2". For quarters only; other numbers use formatPlain. */
export function formatQuarters(n: number): string {
  const whole = Math.floor(n + 1e-9)
  const frac = Math.round((n - whole) * 4) / 4
  if (frac === 1) return String(whole + 1)
  const f = FRACTIONS[frac]
  if (!f) return String(whole)
  return whole === 0 ? f : `${whole}${f}`
}

const formatPlain = (n: number): string => {
  if (!Number.isFinite(n)) return String(n)
  const r = Math.round(n * 100) / 100
  return new Intl.NumberFormat('en', { maximumFractionDigits: 2 }).format(r)
}

export interface ScaledQty {
  /** The rounded quantity. */
  value: number
  /** The exact scaled quantity before rounding. */
  exact: number
  unit: string
  /** "350 g", "1½ tsp". */
  text: string
  /** Set when rounding changed the amount noticeably (counts that are not whole, a spoon rounded to a quarter). */
  note?: string
}

/**
 * Scales a quantity and rounds it the way a cook would: grams to 1 g, millilitres to 1 ml up to 50 and to 5 ml above,
 * spoons and cups to quarters, counts to whole with a note when the scaled amount was not whole.
 */
export function scaleQuantity(qty: number, unit: string, scale: number): ScaledQty {
  const exact = qty * scale
  const kind = unitKind(unit)
  const u = unit.trim().toLowerCase()
  const label = unitLabel(unit)
  let value = exact
  let note: string | undefined
  if (kind === 'mass') {
    if (u === 'kg' || u === 'kilogram' || u === 'kilograms') value = Math.round(exact * 1000) / 1000 // to 1 g
    else if (u === 'g' || u === 'gram' || u === 'grams') value = Math.round(exact)
    else value = Math.round(exact * 10) / 10
  } else if (kind === 'volume') {
    if (u === 'ml' || u === 'millilitre' || u === 'millilitres' || u === 'milliliter' || u === 'milliliters') value = exact > 50 ? Math.round(exact / 5) * 5 : Math.round(exact)
    else value = Math.round(exact * 100) / 100
  } else if (kind === 'spoon') {
    value = Math.max(0.25, Math.round(exact * 4) / 4)
    if (exact < 0.125) note = 'A tiny amount: a pinch is closer than a measured quarter.'
  } else if (kind === 'count') {
    value = Math.round(exact)
    if (Math.abs(exact - Math.round(exact)) > 1e-6) {
      note = `Scaled amount is ${formatPlain(exact)}; use ${value === 0 ? 'a small part of one' : value}${value === 0 ? '' : ' (rounded)'}.`
      if (value === 0) value = 1
    }
  } else {
    value = Math.round(exact * 100) / 100
  }
  const num = kind === 'spoon' ? formatQuarters(value) : formatPlain(value)
  const text = label && kind !== 'count' ? `${num} ${label}` : label ? `${num} ${label}` : num
  return { value, exact, unit: label, text, ...(note ? { note } : {}) }
}

/** Scale factor for a custom target yield ("make 1200 g"), or null when the recipe has no yield or the target is not positive. */
export function scaleForYield(cfg: Pick<ProcedureConfig, 'yield'>, target: number): number | null {
  const base = cfg.yield?.amount
  if (!base || !(base > 0) || !(target > 0) || !Number.isFinite(target)) return null
  return target / base
}

export const SCALE_PRESETS = [0.5, 1, 2] as const
export const SCALE_MIN = 0.1
export const SCALE_MAX = 20
export const clampScale = (n: number): number => (Number.isFinite(n) ? Math.min(SCALE_MAX, Math.max(SCALE_MIN, n)) : 1)

export const scaleLabel = (s: number): string => (s === 0.5 ? '½×' : `${formatPlain(s)}×`)

/** The yield text for a scale: "2 loaves" -> amount scaled and rounded. */
export function scaledYield(cfg: Pick<ProcedureConfig, 'yield'>, scale: number): string | null {
  if (!cfg.yield) return null
  const q = scaleQuantity(cfg.yield.amount, cfg.yield.unit, scale)
  return q.text
}

// ───────────────────────── baker's percentages ─────────────────────────

export interface BakersRow { index: number; name: string; pct: number | null; given: boolean }
export interface BakersTable { rows: BakersRow[]; baseGrams: number | null; hydration: number | null; totalPct: number | null }

const WATERY = /\b(water|milk|buttermilk|beer|juice|whey)\b/i
const GREASY = /\b(oil|butter(?!milk)|egg)\b/i

/** True when the ingredient counts as water for hydration (water, milk, ... but not oil, butter, eggs). */
export const isHydrating = (name: string): boolean => WATERY.test(name) && !GREASY.test(name)

const gramsOf = (i: Ingredient): number | null => {
  const k = unitKind(i.unit)
  if (k === 'mass') return toGrams(i.qty, i.unit)
  if (k === 'volume') return unitLabel(i.unit) === 'l' ? i.qty * 1000 : i.qty // 1 ml of a water-like liquid ~ 1 g
  return null
}

/**
 * Baker's percentages: every ingredient as a percentage of the base (flour) weight, flour = 100%.
 * Needs at least one ingredient marked `base: true`; several bases (white and rye flour) are summed.
 * A given `bakersPct` wins over a computed one. Ingredients without a weight or volume (eggs, a pinch) get null.
 * Hydration = total water-like liquid / base. Liquids in ml are counted as grams (1 ml ~ 1 g).
 */
export function bakersPercentages(ingredients: readonly Ingredient[] | undefined): BakersTable | null {
  const list = ingredients ?? []
  const bases = list.filter((i) => i.base)
  if (!bases.length) {
    // all given by the author: still show them, no computation
    if (list.some((i) => typeof i.bakersPct === 'number')) {
      const rows = list.map((i, index) => ({ index, name: i.name, pct: typeof i.bakersPct === 'number' ? i.bakersPct : null, given: typeof i.bakersPct === 'number' }))
      return { rows, baseGrams: null, hydration: hydrationFromPct(list, rows), totalPct: null }
    }
    return null
  }
  let baseGrams = 0
  for (const b of bases) {
    const g = gramsOf(b)
    if (g === null) return null
    baseGrams += g
  }
  if (!(baseGrams > 0)) return null
  const rows: BakersRow[] = list.map((i, index) => {
    if (typeof i.bakersPct === 'number') return { index, name: i.name, pct: i.bakersPct, given: true }
    const g = gramsOf(i)
    return { index, name: i.name, pct: g === null ? null : (g / baseGrams) * 100, given: false }
  })
  let water = 0
  list.forEach((i, k) => {
    if (!isHydrating(i.name)) return
    const g = gramsOf(i)
    if (g !== null) water += g
    else if (rows[k].pct !== null) water += (rows[k].pct as number / 100) * baseGrams
  })
  const hydration = list.some((i) => isHydrating(i.name)) ? (water / baseGrams) * 100 : null
  const totalPct = rows.reduce((a, r) => a + (r.pct ?? 0), 0)
  return { rows, baseGrams, hydration, totalPct }
}

function hydrationFromPct(list: readonly Ingredient[], rows: BakersRow[]): number | null {
  let any = false
  let sum = 0
  list.forEach((i, k) => {
    if (isHydrating(i.name) && rows[k].pct !== null) {
      any = true
      sum += rows[k].pct as number
    }
  })
  return any ? sum : null
}

/** "70%" / "1.2%" / "2%": whole numbers stay whole, others get one decimal (two below 1%). */
export function formatPct(p: number): string {
  if (!Number.isFinite(p)) return ''
  const r = Math.abs(p) < 1 ? Math.round(p * 100) / 100 : Math.round(p * 10) / 10
  return `${new Intl.NumberFormat('en', { maximumFractionDigits: 2 }).format(r)}%`
}

/** Flour weight for a target total dough weight and a formula in percentages (the KAF method: target / sum of percentages). */
export function flourForTotal(totalGrams: number, percentages: readonly number[]): number {
  const sum = percentages.reduce((a, b) => a + b, 0)
  return sum > 0 ? totalGrams / (sum / 100) : 0
}

// ───────────────────────── durations ─────────────────────────

/** 45 -> "45 s", 150 -> "2 min 30 s", 3600 -> "1 h", 3900 -> "1 h 5 min". */
export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(Number.isFinite(seconds) ? seconds : 0))
  if (s < 60) return `${s} s`
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  if (h > 0) return m > 0 ? `${h} h ${m} min` : `${h} h`
  return sec > 0 ? `${m} min ${sec} s` : `${m} min`
}

/** Clock text for a running timer: 90 -> "1:30", 3725 -> "1:02:05". */
export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  const two = (n: number): string => String(n).padStart(2, '0')
  return h > 0 ? `${h}:${two(m)}:${two(sec)}` : `${m}:${two(sec)}`
}

/** Sum of every step timer. */
export const totalTimedSeconds = (steps: readonly Step[]): number => steps.reduce((a, s) => a + (s.timerSeconds ?? 0), 0)

/** Hands-on time: timers of steps that are not marked passive (rising, baking are passive). Steps without a timer add nothing. */
export const totalActiveSeconds = (steps: readonly Step[]): number => steps.reduce((a, s) => a + (s.passive ? 0 : s.timerSeconds ?? 0), 0)

// ───────────────────────── timers that survive closing the app ─────────────────────────

/**
 * A timer is stored as plain JSON. While running it keeps the wall-clock instant it ends (`endsAt`, ms since epoch);
 * while paused it keeps `remainingMs`. So reopening the app later gives the right time left.
 */
export interface TimerState { durationMs: number; remainingMs: number; endsAt: number | null; finished?: boolean }

export const newTimer = (seconds: number): TimerState => ({ durationMs: seconds * 1000, remainingMs: seconds * 1000, endsAt: null })
export const timerRemainingMs = (t: TimerState, now: number): number => (t.endsAt === null ? t.remainingMs : Math.max(0, t.endsAt - now))
export const timerRunning = (t: TimerState, now: number): boolean => t.endsAt !== null && t.endsAt > now
export const timerDone = (t: TimerState, now: number): boolean => t.endsAt !== null && t.endsAt <= now
export function startTimer(t: TimerState, now: number): TimerState {
  if (t.endsAt !== null) return t
  const left = t.remainingMs > 0 ? t.remainingMs : t.durationMs
  return { durationMs: t.durationMs, remainingMs: left, endsAt: now + left }
}
export function pauseTimer(t: TimerState, now: number): TimerState {
  if (t.endsAt === null) return t
  return { durationMs: t.durationMs, remainingMs: Math.max(0, t.endsAt - now), endsAt: null }
}
export const resetTimer = (t: TimerState): TimerState => ({ durationMs: t.durationMs, remainingMs: t.durationMs, endsAt: null })
export function sanitizeTimer(v: unknown, fallbackSeconds: number): TimerState {
  if (!isRec(v)) return newTimer(fallbackSeconds)
  const d = toNum(v.durationMs)
  const r = toNum(v.remainingMs)
  const e = v.endsAt === null || v.endsAt === undefined ? null : toNum(v.endsAt)
  if (d === null || d <= 0 || r === null) return newTimer(fallbackSeconds)
  return { durationMs: d, remainingMs: Math.max(0, Math.min(d, r)), endsAt: e, ...(v.finished === true ? { finished: true } : {}) }
}

// ───────────────────────── validation ─────────────────────────

/** Validate and normalise a procedure config. Never throws. */
export function validateProcedureConfig(config: unknown, where: string): { ok: ProcedureConfig | null; issues: ValidationIssue[] } {
  const issues: ValidationIssue[] = []
  if (!isRec(config)) return { ok: null, issues: [err(where, 'procedure config must be an object with a title and steps')] }
  const title = typeof config.title === 'string' ? config.title.trim() : ''
  if (!title) issues.push(err(`${where}.title`, 'The procedure needs a title.'))
  const rawSteps = Array.isArray(config.steps) ? config.steps : []
  if (!rawSteps.length) issues.push(err(`${where}.steps`, 'The procedure needs at least one step.'))
  const steps: Step[] = []
  rawSteps.forEach((s, i) => {
    const w = `${where}.steps[${i}]`
    const o = isRec(s) ? s : typeof s === 'string' ? { text: s } : null
    const text = o && typeof o.text === 'string' ? o.text.trim() : ''
    if (!text) {
      issues.push(err(w, 'This step has no text.'))
      return
    }
    const st: Step = { text }
    if (o && o.timerSeconds !== undefined && o.timerSeconds !== null && o.timerSeconds !== '') {
      const t = toNum(o.timerSeconds)
      if (t === null || t < TIMER_MIN_SECONDS || t > TIMER_MAX_SECONDS) issues.push(err(`${w}.timerSeconds`, `A timer must be between ${TIMER_MIN_SECONDS} second and 24 hours.`))
      else st.timerSeconds = Math.round(t)
    }
    if (o && typeof o.checkpoint === 'string' && o.checkpoint.trim()) st.checkpoint = o.checkpoint.trim()
    if (o && o.passive === true) st.passive = true
    steps.push(st)
  })
  const ingredients: Ingredient[] = []
  const rawIng = config.ingredients === undefined || config.ingredients === null ? [] : config.ingredients
  if (!Array.isArray(rawIng)) issues.push(err(`${where}.ingredients`, 'ingredients must be a list.'))
  else
    rawIng.forEach((x, i) => {
      const w = `${where}.ingredients[${i}]`
      if (!isRec(x)) {
        issues.push(err(w, 'This ingredient is not an object.'))
        return
      }
      const name = typeof x.name === 'string' ? x.name.trim() : ''
      const qty = toNum(x.qty)
      if (!name) issues.push(err(w, 'This ingredient has no name.'))
      else if (qty === null || !(qty > 0)) issues.push(err(`${w}.qty`, `"${name}" needs a quantity greater than zero.`))
      else {
        const ing: Ingredient = { name, qty, unit: typeof x.unit === 'string' ? x.unit.trim() : '' }
        const pct = toNum(x.bakersPct)
        if (pct !== null) {
          if (pct < 0) issues.push(err(`${w}.bakersPct`, 'A baker\'s percentage cannot be negative.'))
          else ing.bakersPct = pct
        }
        if (x.base === true) ing.base = true
        if (typeof x.note === 'string' && x.note.trim()) ing.note = x.note.trim()
        ingredients.push(ing)
      }
    })
  let yld: ProcedureConfig['yield']
  if (config.yield !== undefined && config.yield !== null) {
    if (!isRec(config.yield)) issues.push(err(`${where}.yield`, 'yield must be { amount, unit }.'))
    else {
      const a = toNum(config.yield.amount)
      const u = typeof config.yield.unit === 'string' ? config.yield.unit.trim() : ''
      if (a === null || !(a > 0) || a > 100000) issues.push(err(`${where}.yield`, 'The yield amount must be a sensible positive number.'))
      else yld = { amount: a, unit: u }
    }
  }
  const scalable = config.scalable === undefined ? undefined : config.scalable === true || config.scalable === 'true'
  if (scalable && !ingredients.length) issues.push(warn(`${where}.scalable`, 'Scaling does nothing without ingredients.'))
  if (ingredients.filter((i) => i.base).length && bakersPercentages(ingredients) === null) issues.push(warn(`${where}.ingredients`, 'The base ingredient needs a weight (g or kg) for baker\'s percentages.'))
  if (issues.some((i) => i.severity === 'error')) return { ok: null, issues }
  const ok: ProcedureConfig = { title, steps, ...(ingredients.length ? { ingredients } : {}), ...(yld ? { yield: yld } : {}), ...(scalable !== undefined ? { scalable } : {}) }
  return { ok, issues }
}

// ───────────────────────── submission and grading ─────────────────────────

/** Cleans a submission from the renderer (untrusted). Throws for a malformed one. */
export function parseProcedureSubmission(raw: unknown, stepCount: number): ProcedureSubmission {
  if (!isRec(raw)) throw new Error('A procedure run needs { scale, completedSteps, notes, durationSeconds }')
  const scale = toNum(raw.scale) ?? 1
  if (!(scale > 0) || scale > 1000) throw new Error('The scale must be a positive number')
  if (!Array.isArray(raw.completedSteps)) throw new Error('completedSteps must be a list of step numbers')
  const done = new Set<number>()
  for (const n of raw.completedSteps) {
    const k = toNum(n)
    if (k === null || !Number.isInteger(k) || k < 0 || k >= stepCount) throw new Error(`Step ${String(n)} does not exist in this procedure`)
    done.add(k)
  }
  const notes = typeof raw.notes === 'string' ? raw.notes.slice(0, 20_000) : ''
  const dur = toNum(raw.durationSeconds) ?? 0
  return { scale, completedSteps: [...done].sort((a, b) => a - b), notes, durationSeconds: Math.max(0, Math.min(30 * 24 * 3600, Math.round(dur))) }
}

export interface ProcedureDetail {
  title: string
  scale: number
  durationSeconds: number
  completed: number
  total: number
  skipped: { index: number; text: string }[]
  notes: string
  completionScore: number
  rubricScore: number | null
  /** The ingredient list at the scale used, for the Result summary. */
  scaled?: { name: string; text: string }[]
}

/** Blend: 0.4 completion + 0.6 rubric self-score; without a rubric score, completion only. */
export function blendProcedureScore(completion: number, rubricScore: number | null | undefined): number {
  const c = Math.max(0, Math.min(1, completion))
  if (typeof rubricScore !== 'number' || !Number.isFinite(rubricScore)) return c
  return Math.max(0, Math.min(1, COMPLETION_WEIGHT * c + RUBRIC_WEIGHT * Math.max(0, Math.min(1, rubricScore))))
}

export function gradeProcedure(cfg: ProcedureConfig, sub: ProcedureSubmission, rubric: RubricPoint[] | undefined, selfScore: number | undefined): { score: number; feedbackMd: string; detail: ProcedureDetail } {
  const total = cfg.steps.length
  const doneSet = new Set(sub.completedSteps)
  const skipped = cfg.steps.map((s, index) => ({ index, text: s.text })).filter((s) => !doneSet.has(s.index))
  const completion = total ? doneSet.size / total : 1
  const useRubric = !!rubric?.length && typeof selfScore === 'number'
  const rubricScore = useRubric ? Math.max(0, Math.min(1, selfScore as number)) : null
  const score = blendProcedureScore(completion, rubricScore)
  const lines: string[] = []
  lines.push(`**${doneSet.size} of ${total} steps done**${sub.scale !== 1 ? ` at ${scaleLabel(sub.scale)}` : ''}${sub.durationSeconds > 0 ? ` in ${formatDuration(sub.durationSeconds)}` : ''}.`)
  if (rubricScore !== null) lines.push(`Your self-check scored **${Math.round(rubricScore * 100)}%**. The result blends completion (${Math.round(COMPLETION_WEIGHT * 100)}%) and your self-check (${Math.round(RUBRIC_WEIGHT * 100)}%).`)
  else if (rubric?.length) lines.push('No self-check was given, so the score is completion only.')
  if (skipped.length) lines.push(`**Skipped**\n\n${skipped.map((s) => `- Step ${s.index + 1}: ${s.text}`).join('\n')}`)
  else lines.push('Every step was ticked off.')
  if (sub.notes.trim()) lines.push(`**Your notes**\n\n${sub.notes.trim()}`)
  const scaled = cfg.ingredients?.map((i) => ({ name: i.name, text: scaleQuantity(i.qty, i.unit, sub.scale).text }))
  return {
    score,
    feedbackMd: lines.join('\n\n'),
    detail: { title: cfg.title, scale: sub.scale, durationSeconds: sub.durationSeconds, completed: doneSet.size, total, skipped, notes: sub.notes, completionScore: completion, rubricScore, ...(scaled ? { scaled } : {}) }
  }
}

/** What the scratch state of an unfinished run holds (saved with saveItemScratch). */
export interface ProcedureScratch {
  v: 1
  scale: number
  /** false while the learner is still reading the recipe (before "Start cooking"). */
  started: boolean
  current: number
  completed: number[]
  notes: string
  /** Seconds the run has been open (counted while the app is open, so a night away does not count). */
  activeSeconds: number
  timers: Record<string, TimerState>
}

export const emptyScratch = (): ProcedureScratch => ({ v: 1, scale: 1, started: false, current: 0, completed: [], notes: '', activeSeconds: 0, timers: {} })

export function sanitizeScratch(v: unknown, cfg: ProcedureConfig): ProcedureScratch | null {
  if (!isRec(v) || v.v !== 1) return null
  const n = cfg.steps.length
  const scale = clampScale(toNum(v.scale) ?? 1)
  const completed = Array.isArray(v.completed) ? [...new Set(v.completed.map(toNum).filter((x): x is number => x !== null && Number.isInteger(x) && x >= 0 && x < n))] : []
  const current = Math.max(0, Math.min(n, Math.round(toNum(v.current) ?? 0)))
  const timers: Record<string, TimerState> = {}
  if (isRec(v.timers)) {
    for (const [k, t] of Object.entries(v.timers)) {
      const i = Number(k)
      const secs = Number.isInteger(i) ? cfg.steps[i]?.timerSeconds : undefined
      if (secs) timers[k] = sanitizeTimer(t, secs)
    }
  }
  return { v: 1, scale, started: v.started === true, current, completed, notes: typeof v.notes === 'string' ? v.notes.slice(0, 20_000) : '', activeSeconds: Math.max(0, toNum(v.activeSeconds) ?? 0), timers }
}

export const PROCEDURE_PROMPT_EXAMPLE = {
  type: 'instrument',
  instrument: 'procedure',
  title: 'Plain yoghurt flatbreads',
  difficulty: 'basic',
  tags: ['cooking'],
  promptMd: 'Make four flatbreads from the recipe below. Scale it if you are cooking for more people, tick off each step as you go, and note anything you would change.',
  config: {
    title: 'Plain yoghurt flatbreads',
    yield: { amount: 4, unit: 'flatbreads' },
    scalable: true,
    ingredients: [
      { name: 'Plain flour', qty: 250, unit: 'g', base: true },
      { name: 'Plain yoghurt', qty: 150, unit: 'g' },
      { name: 'Baking powder', qty: 1, unit: 'tsp' },
      { name: 'Salt', qty: 3, unit: 'g' },
      { name: 'Oil for the pan', qty: 1, unit: 'tbsp' }
    ],
    steps: [
      { text: 'Stir the flour, baking powder and salt together in a bowl.' },
      { text: 'Add the yoghurt and mix, then knead briefly until it forms a soft dough.', checkpoint: 'The dough is soft and no longer sticks to your hands; add a little flour if it does.' },
      { text: 'Cover the dough and let it rest.', timerSeconds: 900, passive: true },
      { text: 'Divide into four, roll each piece thin, and cook in a dry or lightly oiled hot pan until browned in places, turning once.', checkpoint: 'Bubbles form on the top and the underside has brown spots. Take care with the hot pan.' }
    ]
  },
  rubric: [
    { point: 'The flatbreads are cooked through with brown spots and no raw dough in the middle', weight: 2 },
    { point: 'The dough was rested before rolling', weight: 1 }
  ]
}
