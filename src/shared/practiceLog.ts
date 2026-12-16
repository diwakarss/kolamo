// Pure code of the practice-log instrument, shared by main, renderer and the browser mock.
import type { PracticeLogConfig } from './instruments'
import type { PointVerdict, PracticeEntry, RubricPoint, ValidationIssue } from './pack'

const isRec = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

export const MAX_PHOTOS_PER_ENTRY = 6
export const MAX_PHOTOS_TO_JUDGE = 3
export const PHOTO_MAX_EDGE = 1600
export const PHOTO_JPEG_QUALITY = 0.85
export const PHOTO_ID_RE = /^[a-f0-9]{24}$/

export const PRIVACY_NOTE = 'Photos stay on this computer and are never included when you export the pack. If an AI engine grades this, the photos are sent to that engine.'

export function validatePracticeLogConfig(config: unknown, where: string): { ok: PracticeLogConfig | null; issues: ValidationIssue[] } {
  const issues: ValidationIssue[] = []
  if (config === undefined || config === null) return { ok: { photo: 'optional' }, issues }
  if (!isRec(config)) return { ok: null, issues: [{ severity: 'error', where, message: 'practice-log config must be an object like { "photo": "required" }' }] }
  let photo: PracticeLogConfig['photo'] = 'optional'
  if (config.photo !== undefined) {
    if (config.photo === 'required' || config.photo === 'optional' || config.photo === 'none') photo = config.photo
    else issues.push({ severity: 'error', where: `${where}.photo`, message: 'photo must be "required", "optional" or "none".' })
  }
  const g = config.guidanceMd
  if (g !== undefined && g !== null && typeof g !== 'string') issues.push({ severity: 'error', where: `${where}.guidanceMd`, message: 'guidanceMd must be text.' })
  if (issues.some((i) => i.severity === 'error')) return { ok: null, issues }
  const guidanceMd = typeof g === 'string' && g.trim() ? g.trim() : undefined
  return { ok: { photo, ...(guidanceMd ? { guidanceMd } : {}) }, issues }
}

/** Size after fitting the longest side to `max` (never enlarges). */
export function fitWithin(width: number, height: number, max = PHOTO_MAX_EDGE): { width: number; height: number } {
  const w = Math.max(1, Math.round(width))
  const h = Math.max(1, Math.round(height))
  const longest = Math.max(w, h)
  if (longest <= max) return { width: w, height: h }
  const k = max / longest
  return { width: Math.max(1, Math.round(w * k)), height: Math.max(1, Math.round(h * k)) }
}

const CANNOT_TELL = /\b(cannot|can't|can not|unable to|not possible to|hard to|difficult to)\s+(tell|see|judge|assess|determine|confirm|verify)|\bnot (clearly )?(visible|shown|pictured)|\bdoes(n't| not) (show|reveal|include)|\bno (photo|image|picture) of\b|\bout of frame\b|\bnot enough (of the|to)\b/i

/** True when a judge's note says the evidence did not show enough to decide. */
export const saysCannotTell = (note: string): boolean => CANNOT_TELL.test(String(note ?? ''))

/** A 'missed' verdict whose note says "cannot tell from the photo" is really 'partial': never a guess. */
export function softenUnseen(points: PointVerdict[]): { points: PointVerdict[]; unseen: number } {
  let unseen = 0
  const out = points.map((p) => {
    if (saysCannotTell(p.note)) {
      unseen++
      return p.verdict === 'covered' ? p : { ...p, verdict: 'partial' as const }
    }
    return p
  })
  return { points: out, unseen }
}

/** Per-point verdicts for a self-assessment, from the learner's marks (in rubric order). */
export function selfVerdicts(rubric: RubricPoint[], marks: unknown): PointVerdict[] | undefined {
  if (!Array.isArray(marks) || marks.length !== rubric.length) return undefined
  const ok = marks.every((m) => m === 'covered' || m === 'partial' || m === 'missed')
  if (!ok) return undefined
  return rubric.map((r, i) => ({ point: r.point, verdict: marks[i] as PointVerdict['verdict'], note: '' }))
}

/** The text sent to the judge: notes and a line about the photos. */
export function judgeSummary(notes: string, photoCount: number, photoMode: PracticeLogConfig['photo']): string {
  const parts: string[] = []
  parts.push(notes.trim() ? `Learner's notes:\n${notes.trim()}` : "The learner wrote no notes.")
  if (photoMode !== 'none') parts.push(photoCount > 0 ? `${photoCount} photo${photoCount === 1 ? ' is' : 's are'} attached.` : 'No photo was attached.')
  return parts.join('\n\n')
}

// ───────────────────────── the log view ─────────────────────────

/** Score trend: slope of a straight line through the scored entries (oldest first), in score points per entry. Null with fewer than 2. */
export function scoreTrend(entries: readonly Pick<PracticeEntry, 'score' | 'at'>[]): { slope: number; direction: 'up' | 'down' | 'flat' } | null {
  const scored = entries.filter((e) => typeof e.score === 'number').sort((a, b) => (a.at < b.at ? -1 : 1)) as { score: number }[]
  const n = scored.length
  if (n < 2) return null
  const xs = scored.map((_, i) => i)
  const mx = (n - 1) / 2
  const my = scored.reduce((a, e) => a + e.score, 0) / n
  const num = xs.reduce((a, x, i) => a + (x - mx) * (scored[i].score - my), 0)
  const den = xs.reduce((a, x) => a + (x - mx) ** 2, 0)
  const slope = den === 0 ? 0 : num / den
  return { slope, direction: slope > 0.02 ? 'up' : slope < -0.02 ? 'down' : 'flat' }
}

/** Groups entries (newest first) by calendar month for the timeline. */
export function groupByMonth<T extends { at: string }>(entries: readonly T[]): { key: string; label: string; entries: T[] }[] {
  const out: { key: string; label: string; entries: T[] }[] = []
  for (const e of entries) {
    const d = new Date(e.at)
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
    let g = out.find((x) => x.key === key)
    if (!g) {
      g = { key, label: d.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }), entries: [] }
      out.push(g)
    }
    g.entries.push(e)
  }
  return out
}

export const PRACTICE_LOG_PROMPT_EXAMPLE = {
  type: 'instrument',
  instrument: 'practice-log',
  title: 'Photograph the crumb of your loaf',
  difficulty: 'basic',
  tags: ['baking'],
  promptMd: 'Cut your cooled loaf in half and photograph the cut face in good light. Add a note about how it looked and tasted.',
  config: { photo: 'required', guidanceMd: 'Photograph the cut face straight on, in daylight, with the crust edge in the frame. Add one line on what you would change next time.' },
  rubric: [
    { point: 'The cut face shows an open, fairly even crumb with no large raw or gummy patches', weight: 2 },
    { point: 'The crust is evenly browned', weight: 1 },
    { point: 'The note names one thing to change next time', weight: 1 }
  ],
  modelAnswerMd: 'A good lean loaf has a springy, evenly holed crumb and a golden crust. A dense, tight crumb suggests under-proofing; large tunnels suggest poor shaping.'
}
