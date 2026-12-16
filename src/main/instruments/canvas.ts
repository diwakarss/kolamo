// Canvas instrument (main process): validation, the comparison grader for trace / reproduce / complete, and the
// judged path for free drawings. The geometry is in src/shared/canvas.ts (also used by the renderer and the mock).
import type { Stroke } from '../../shared/instruments'
import { INSTRUMENT_INFO } from '../../shared/instruments'
import type { InstrumentItem } from '../../shared/pack'
import { MAX_POINTS_PER_STROKE, MAX_STROKES, MAX_TOTAL_POINTS, SYMMETRY_LABELS, compactStrokes, dotReport, gradeCanvasStrokes, symmetryScore, validateCanvasConfig } from '../../shared/canvas'
import { SELF_CHECK_MESSAGE, judgeWithRubric, referenceMd } from './judge'
import type { GradeCore, GradeCtx, MainInstrument } from './registry'

const isRec = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

/** The PNG the learner's drawing was rendered to: at most about 400 KB of binary. */
export const MAX_PNG_CHARS = 560_000

/** Parse and bound a canvas submission. Throws for anything malformed. */
export function parseCanvasSubmission(submission: unknown): { strokes: Stroke[]; pngDataUrl?: string } {
  if (!isRec(submission) || !Array.isArray(submission.strokes)) throw new Error('A canvas answer needs a list of strokes')
  if (submission.strokes.length > MAX_STROKES) throw new Error(`A canvas answer has at most ${MAX_STROKES} strokes`)
  let total = 0
  const strokes: Stroke[] = submission.strokes.map((s, i) => {
    if (!isRec(s) || !Array.isArray(s.points)) throw new Error(`Stroke ${i + 1} has no points`)
    if (s.points.length < 1 || s.points.length > MAX_POINTS_PER_STROKE) throw new Error(`Stroke ${i + 1} must have 1 to ${MAX_POINTS_PER_STROKE} points`)
    total += s.points.length
    const points = s.points.map((p) => {
      if (!Array.isArray(p) || typeof p[0] !== 'number' || typeof p[1] !== 'number' || !Number.isFinite(p[0]) || !Number.isFinite(p[1]) || Math.abs(p[0]) > 1000 || Math.abs(p[1]) > 1000) throw new Error(`Stroke ${i + 1} has a point that is not a pair of numbers`)
      return [p[0], p[1]] as [number, number]
    })
    const out: Stroke = { points }
    if (s.closed === true) out.closed = true
    if (s.curve === true) out.curve = true
    return out
  })
  if (total > MAX_TOTAL_POINTS) throw new Error('A canvas answer has too many points')
  let pngDataUrl: string | undefined
  if (submission.pngDataUrl !== undefined && submission.pngDataUrl !== null) {
    if (typeof submission.pngDataUrl !== 'string' || !/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(submission.pngDataUrl) || submission.pngDataUrl.length > MAX_PNG_CHARS) throw new Error('The picture of the drawing must be a PNG under 400 KB')
    pngDataUrl = submission.pngDataUrl
  }
  return { strokes, pngDataUrl }
}

const pct = (n: number): string => `${Math.round(n * 100)}%`

async function grade(item: InstrumentItem, submission: unknown, ctx: GradeCtx): Promise<GradeCore> {
  const v = validateCanvasConfig(item.config, item.id)
  const cfg = v.ok
  if (!cfg) throw new Error('This canvas item has an invalid configuration')
  const sub = parseCanvasSubmission(submission)
  const sym = cfg.symmetry && cfg.symmetry !== 'none' ? cfg.symmetry : null

  if (cfg.task === 'free') {
    const all = [...(cfg.given ?? []), ...sub.strokes]
    if (typeof ctx.selfScore === 'number') {
      const g = await judgeWithRubric(item, '', ctx)
      return { ...g, detail: { task: 'free', strokes: compactStrokes(sub.strokes) } }
    }
    if (sub.strokes.length === 0) return { score: 0, gradedBy: 'auto', pass: false, feedbackMd: 'Nothing was drawn.', detail: { task: 'free', strokes: [] } }
    if (!sub.pngDataUrl) return { score: 0, gradedBy: 'self', feedbackMd: SELF_CHECK_MESSAGE, error: 'The picture of the drawing is missing, so the AI cannot look at it' }
    const rep = dotReport(cfg.grid, all)
    const parts = [`The learner drew ${sub.strokes.length} stroke${sub.strokes.length === 1 ? '' : 's'} (the picture is attached).`]
    if (rep.total > 0) parts.push(`On the dot grid, ${rep.enclosed.length} of ${rep.total} dots are enclosed by a loop and ${rep.visited.length} are passed through.`)
    if (sym) parts.push(`Measured symmetry (${SYMMETRY_LABELS[sym].toLowerCase()}): ${pct(symmetryScore(cfg.grid, all, sym))}.`)
    const base64 = sub.pngDataUrl.slice(sub.pngDataUrl.indexOf(',') + 1)
    const g = await judgeWithRubric(item, parts.join(' '), ctx, [{ mediaType: 'image/png', base64 }])
    return { ...g, detail: { task: 'free', strokes: compactStrokes(sub.strokes) } }
  }

  const g = gradeCanvasStrokes(cfg, sub.strokes)
  const ref = referenceMd(item)
  return { score: g.score, pass: g.pass, gradedBy: 'auto', feedbackMd: ref ? `${g.feedbackMd}\n\n${ref}` : g.feedbackMd, detail: g.detail }
}

export const canvas: MainInstrument = {
  id: 'canvas',
  info: INSTRUMENT_INFO.canvas,
  promptGuide: `Instrument "canvas": the learner draws on a grid of dots (or a blank area). Coordinates are grid units; the first dot of the first row is near (0,0), x grows to the right and y grows downwards. Rows are centred on the widest row, so rows [1,3,5,3,1] are a diamond whose dots are x 0..4, y 0..4.
config: { "grid": { "kind": "square" | "offset" | "none", "rows": [dots per row, top to bottom; 1 to 15 rows of 1 to 15 dots] }, "task": "trace" | "reproduce" | "complete" | "free", "snap": "dots" | "between" | "free", "reference"?: Stroke[], "given"?: Stroke[], "steps"?: Stroke[][], "symmetry"?: "mirror-v" | "mirror-h" | "rot-2" | "rot-4", "passScore"?: 0.3..1 (default 0.9 for "dots", 0.8 for "between", 0.7 for "free"), "assist"?: boolean }
Stroke = { "points": [[x, y], ...], "closed"?: true, "curve"?: true }  (curve = a smooth line through the points, closed = joins back to the first point)
- trace: the learner draws over a faint copy of "reference". reproduce: the same without the copy (they have seen it in the lesson). complete: "given" strokes are drawn and locked; the learner adds the rest so that given + new = "reference". free: no reference; the work is judged against the item's "rubric" (required for free tasks) from a picture.
- trace, reproduce and complete are scored against "reference" by two measures, how much of the pattern the learner drew and how much of the drawing is on the pattern; the score is the lower of the two (pass at passScore); "snap": "dots" lets the learner join dots only, "between" also allows midpoints and half steps, "free" is a freehand pen.
- "steps" is an optional ordered list of the strokes in drawing order, used for lesson playback and the "show next stroke" hint; it should add up to "reference".
- "symmetry" adds a separate symmetry measure to the feedback (it does not change the score).
IMPORTANT, accuracy: only author a reference that you can specify exactly and simply: straight segments between dots listed by coordinate (every point must be a dot, or a half-unit point when snap is "between"). Do NOT invent curved or traditional patterns (Kolam, rangoli, calligraphy, circuit symbols): invented curves are unreliable and teach wrong shapes. For anything else create a "free" task with a clear rubric (the points a good drawing shows) and add a practice-log item so the learner compares with a real example; say in the lesson that a person who knows the tradition should add the exact patterns using the pack editor's "Draw the reference" tool.
Example item (a diamond joined between the edge dots of a 3 x 3 grid):
{"type":"instrument","instrument":"canvas","title":"Join the edge dots into a diamond","difficulty":"basic","tags":["dots"],"promptMd":"Join the four dots at the middle of each side to make a diamond.","config":{"grid":{"kind":"square","rows":[3,3,3]},"task":"trace","snap":"dots","reference":[{"points":[[1,0],[2,1],[1,2],[0,1]],"closed":true}],"steps":[[{"points":[[1,0],[2,1]]}],[{"points":[[2,1],[1,2]]}],[{"points":[[1,2],[0,1]]}],[{"points":[[0,1],[1,0]]}]],"symmetry":"rot-4"}}
Example of a free item (needs a rubric):
{"type":"instrument","instrument":"canvas","title":"Sketch a series circuit","difficulty":"basic","tags":["circuits"],"promptMd":"Sketch a battery, a switch and a lamp in one loop.","config":{"grid":{"kind":"none","rows":[9,9,9,9,9,9]},"task":"free","snap":"free"},"rubric":[{"point":"The three parts are drawn in a single closed loop","weight":2},{"point":"The battery and lamp are labelled or recognisable","weight":1}]}`,
  validateConfig: validateCanvasConfig,
  grade
}
