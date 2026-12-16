// Pure code of the numeric instrument, shared by the main-process grader, the renderer (live checks, embed, editor)
// and the browser mock. No imports from main or renderer.
import type { ValidationIssue } from './pack'
import type { NumericConfig } from './instruments'

const isRec = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const err = (where: string, message: string): ValidationIssue => ({ severity: 'error', where, message })
const warn = (where: string, message: string): ValidationIssue => ({ severity: 'warning', where, message })
const toNum = (v: unknown): number | null => {
  if (typeof v === 'number' && Number.isFinite(v)) return v
  if (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v))) return Number(v)
  return null
}

/** Default when a pack gives no tolerance: 1% of the answer. */
export const DEFAULT_REL_TOLERANCE = 0.01

/**
 * Tolerant parser for typed numbers: "1,250.5", "1 250,5", "65 %", "-3", "−3", "1.2e3", "3/4", "$12".
 * Returns null when the text is not a single number. A trailing percent sign or a leading currency symbol is ignored;
 * other words make the input invalid (so "12 kg" must be typed as 12; the unit is shown next to the box).
 */
export function parseLooseNumber(text: string): number | null {
  let t = String(text ?? '').trim().replace(/−/g, '-').replace(/[  ]/g, ' ')
  if (!t) return null
  t = t.replace(/^[$€£¥₹]\s*/, '').replace(/\s*%$/, '').trim()
  if (/^-?\d+\s*\/\s*\d+$/.test(t)) {
    const [a, b] = t.split('/').map((x) => Number(x.trim()))
    return b === 0 ? null : a / b
  }
  t = t.replace(/\s+/g, '')
  if (!/^[+-]?[\d.,]+(?:e[+-]?\d+)?$/i.test(t)) return null
  const lastDot = t.lastIndexOf('.')
  const lastComma = t.lastIndexOf(',')
  let norm = t
  if (lastDot >= 0 && lastComma >= 0) {
    // the later separator is the decimal point
    norm = lastDot > lastComma ? t.replace(/,/g, '') : t.replace(/\./g, '').replace(',', '.')
  } else if (lastComma >= 0) {
    const parts = t.split(',')
    const thousands = parts.length > 2 || (parts.length === 2 && /^\d{3}$/.test(parts[1]) && /^[+-]?\d{1,3}$/.test(parts[0]))
    norm = thousands ? t.replace(/,/g, '') : t.replace(',', '.')
  } else if (lastDot >= 0 && t.split('.').length > 2) {
    norm = t.replace(/\./g, '') // 1.250.000
  }
  const n = Number(norm)
  return Number.isFinite(n) ? n : null
}

export interface NumericCheck { ok: boolean; diff: number; allowed: number; relDiff: number | null }

/** Within tolerance when |value - answer| <= max(abs, rel * |answer|). With no tolerance, the value must equal the answer. */
export function checkNumeric(config: Pick<NumericConfig, 'answer' | 'tolerance'>, value: number): NumericCheck {
  const a = config.answer
  const tol = config.tolerance ?? {}
  const diff = Math.abs(value - a)
  const abs = typeof tol.abs === 'number' && tol.abs >= 0 ? tol.abs : 0
  const rel = typeof tol.rel === 'number' && tol.rel >= 0 ? tol.rel * Math.abs(a) : 0
  const allowed = Math.max(abs, rel)
  const eps = 1e-9 * Math.max(1, Math.abs(a))
  return { ok: Number.isFinite(value) && diff <= allowed + eps, diff, allowed, relDiff: a !== 0 ? diff / Math.abs(a) : null }
}

/** "1,250", "0.0003", "1.5e9": human text for a number. */
export function formatNumber(n: number): string {
  if (!Number.isFinite(n)) return String(n)
  const abs = Math.abs(n)
  if (abs !== 0 && (abs >= 1e9 || abs < 1e-4)) return n.toExponential(3).replace(/\.?0+e/, 'e')
  return new Intl.NumberFormat('en', { maximumFractionDigits: 6 }).format(n)
}

export function validateNumericConfig(config: unknown, where: string): { ok: NumericConfig | null; issues: ValidationIssue[] } {
  const issues: ValidationIssue[] = []
  if (!isRec(config)) return { ok: null, issues: [err(where, 'numeric config must be an object with an answer')] }
  const answer = toNum(config.answer)
  if (answer === null) return { ok: null, issues: [err(where, 'numeric config needs "answer": a finite number')] }
  const tolerance: NumericConfig['tolerance'] = {}
  if (config.tolerance === undefined || config.tolerance === null) {
    tolerance.rel = DEFAULT_REL_TOLERANCE
    issues.push(warn(where, `no tolerance given; ${DEFAULT_REL_TOLERANCE * 100}% of the answer is allowed`))
  } else if (!isRec(config.tolerance)) {
    return { ok: null, issues: [err(where, 'tolerance must be an object like { "abs": 0.5 } or { "rel": 0.02 }')] }
  } else {
    for (const k of ['abs', 'rel'] as const) {
      const raw = config.tolerance[k]
      if (raw === undefined || raw === null) continue
      const n = toNum(raw)
      if (n === null || n < 0) return { ok: null, issues: [err(where, `tolerance.${k} must be a number of at least 0`)] }
      tolerance[k] = n
    }
    if (tolerance.abs === undefined && tolerance.rel === undefined) issues.push(warn(where, 'tolerance has neither abs nor rel: the answer must match exactly'))
    if (tolerance.rel !== undefined && tolerance.rel > 1) issues.push(warn(where, `tolerance.rel ${tolerance.rel} is more than 100% of the answer; did you mean ${tolerance.rel / 100}?`))
    if (answer === 0 && tolerance.abs === undefined && (tolerance.rel ?? 0) > 0) issues.push(warn(where, 'the answer is 0, so a relative tolerance allows nothing; give tolerance.abs'))
  }
  const ok: NumericConfig = { answer, tolerance }
  if (config.unit !== undefined && config.unit !== null) {
    if (typeof config.unit !== 'string') return { ok: null, issues: [err(where, 'unit must be text such as "g" or "%"')] }
    if (config.unit.trim()) ok.unit = config.unit.trim()
  }
  if (config.workedSolutionMd !== undefined && config.workedSolutionMd !== null) {
    if (typeof config.workedSolutionMd !== 'string') return { ok: null, issues: [err(where, 'workedSolutionMd must be text')] }
    if (config.workedSolutionMd.trim()) ok.workedSolutionMd = config.workedSolutionMd.trim()
  } else issues.push(warn(where, 'no workedSolutionMd: add the working so a wrong answer teaches something'))
  return { ok, issues }
}

export const withUnit = (n: number, unit?: string): string => `${formatNumber(n)}${unit ? (unit === '%' ? '' : ' ') + unit : ''}`

/** A hint for the usual slips: a wrong power of ten, a flipped sign, or just a little out. */
export function slipHint(answer: number, value: number): string {
  if (answer !== 0 && value !== 0) {
    if (Math.abs(value + answer) <= 1e-9 * Math.abs(answer)) return 'The sign is the wrong way round.'
    const ratio = Math.abs(value / answer)
    for (const p of [10, 100, 1000]) {
      if (Math.abs(ratio / p - 1) < 0.02) return `That is about ${p} times too large; check the powers of ten or the unit.`
      if (Math.abs(ratio * p - 1) < 0.02) return `That is about ${p} times too small; check the powers of ten or the unit.`
    }
    if (Math.abs(value - answer) / Math.abs(answer) < 0.1) return 'Close: check rounding in the middle of your working.'
  }
  return ''
}

export interface NumericDetail { expected: number; value: number; unit: string | null; diff: number; allowed: number; ok: boolean }

/** The whole numeric grade: score, feedback (with the worked solution) and the detail the Result view shows. */
export function gradeNumeric(cfg: NumericConfig, value: number): { score: number; feedbackMd: string; detail: NumericDetail } {
  const r = checkNumeric(cfg, value)
  const lines: string[] = []
  if (r.ok) {
    lines.push(`**Correct.** The answer is ${withUnit(cfg.answer, cfg.unit)}${value !== cfg.answer ? ` (you gave ${withUnit(value, cfg.unit)}, within ±${formatNumber(r.allowed)})` : ''}.`)
  } else {
    const hint = slipHint(cfg.answer, value)
    lines.push(`**Not quite.** You gave ${withUnit(value, cfg.unit)}; the answer is ${withUnit(cfg.answer, cfg.unit)}${r.allowed > 0 ? ` (anything within ±${formatNumber(r.allowed)} counts)` : ''}.${hint ? ' ' + hint : ''}`)
  }
  if (cfg.workedSolutionMd) lines.push(`**Worked solution**\n\n${cfg.workedSolutionMd}`)
  return { score: r.ok ? 1 : 0, feedbackMd: lines.join('\n\n'), detail: { expected: cfg.answer, value, unit: cfg.unit ?? null, diff: r.diff, allowed: r.allowed, ok: r.ok } }
}
