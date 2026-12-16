// Canvas instrument: the pure geometry (src/shared/canvas.ts), config validation, and the grader with the real services.
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import type { CanvasConfig, CanvasGrid, Stroke } from '../src/shared/instruments'
import type { GradeOutcome, InstrumentItem } from '../src/shared/pack'
import {
  compareStrokes, cursorPoints, diamondRows, dotReport, enclosedDots, defaultPassScore, gradeCanvasStrokes, gridDots, gridExtent, iou, matchRuns, passScoreOf, TOLERANCE_UNITS, nextHintStep, onSnapPoints, rasterize,
  selfTestCanvas, smoothPolyline, snapPoint, stepCursor, strokeLength, strokePolyline, symmetryCopies, symmetryScore, thinPoints, transformPoint, truncatePolyline,
  validateCanvasConfig, visitedDots, type Pt
} from '../src/shared/canvas'
import { configureStore } from '../src/main/services/store'
import { configureStudyPaths } from '../src/main/study/paths'
import { setLlmForTests, type Llm } from '../src/main/study/llm'
import { answer } from '../src/main/study/grading'
import { createEmptyPack, loadPack, saveItem } from '../src/main/study/packStore'
import { getInstrument } from '../src/main/instruments'
import { canvas } from '../src/main/instruments/canvas'
import { FAKE_INSTRUMENT_ITEMS } from '../src/main/study/fakeLlm'

const sq3: CanvasGrid = { kind: 'square', rows: [3, 3, 3] }
const dia5: CanvasGrid = { kind: 'square', rows: [1, 3, 5, 3, 1] }
const seg = (...pts: Pt[]): Stroke => ({ points: pts })
const closed = (...pts: Pt[]): Stroke => ({ points: pts, closed: true })

/** Deterministic wobble: a dense copy of the strokes with a slowly drifting offset (std about `sd` grid units). */
function wobble(strokes: Stroke[], sd: number, seed = 1, shift: Pt = [0, 0]): Stroke[] {
  let s = seed
  const rnd = (): number => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296
  const gauss = (): number => {
    let u = 0
    for (let i = 0; i < 6; i++) u += rnd()
    return (u - 3) / Math.sqrt(0.5)
  }
  return strokes.map((st) => {
    const poly = strokePolyline(st)
    const dense: Pt[] = []
    for (let i = 1; i < poly.length; i++) {
      const n = Math.max(1, Math.ceil(Math.hypot(poly[i][0] - poly[i - 1][0], poly[i][1] - poly[i - 1][1]) / 0.05))
      for (let k = 0; k < n; k++) dense.push([poly[i - 1][0] + ((poly[i][0] - poly[i - 1][0]) * k) / n, poly[i - 1][1] + ((poly[i][1] - poly[i - 1][1]) * k) / n])
    }
    let ox = 0
    let oy = 0
    return { points: dense.map((p) => { ox = ox * 0.95 + gauss() * sd * 0.3; oy = oy * 0.95 + gauss() * sd * 0.3; return [p[0] + ox + shift[0], p[1] + oy + shift[1]] as Pt }), curve: true }
  })
}

describe('canvas geometry: dot layouts', () => {
  it('square grids put dots on integer positions', () => {
    const d = gridDots(sq3)
    expect(d).toHaveLength(9)
    expect(d[0]).toMatchObject({ x: 0, y: 0 })
    expect(d[8]).toMatchObject({ x: 2, y: 2 })
    expect(gridExtent(sq3)).toEqual({ w: 2, h: 2 })
  })
  it('centres rows of different length: the 1-3-5-3-1 diamond', () => {
    const d = gridDots(dia5)
    expect(d).toHaveLength(13)
    expect(d.filter((p) => p.row === 0).map((p) => p.x)).toEqual([2])
    expect(d.filter((p) => p.row === 1).map((p) => p.x)).toEqual([1, 2, 3])
    expect(d.filter((p) => p.row === 2).map((p) => p.x)).toEqual([0, 1, 2, 3, 4])
    expect(gridExtent(dia5)).toEqual({ w: 4, h: 4 })
  })
  it('offset grids shift alternate rows by half a unit', () => {
    const d = gridDots({ kind: 'offset', rows: [3, 2, 3, 2] })
    expect(d.filter((p) => p.row === 1).map((p) => p.x)).toEqual([0.5, 1.5])
    expect(d.filter((p) => p.row === 0).map((p) => p.x)).toEqual([0, 1, 2])
  })
  it('a grid with no dots has none but still has an area', () => {
    expect(gridDots({ kind: 'none', rows: [9, 9, 9] })).toEqual([])
    expect(gridExtent({ kind: 'none', rows: [] })).toEqual({ w: 8, h: 8 })
  })
  it('builds diamonds', () => {
    expect(diamondRows(3)).toEqual([1, 3, 5, 3, 1])
    expect(diamondRows(1)).toEqual([1])
  })
})

describe('canvas geometry: snapping', () => {
  it('snaps to the nearest dot within the radius, else nothing', () => {
    expect(snapPoint(sq3, 'dots', [0.3, 0.1])).toEqual([0, 0])
    expect(snapPoint(sq3, 'dots', [1.6, 1.2])).toEqual([2, 1])
    expect(snapPoint(sq3, 'dots', [0.5, 0.5], 0.4)).toBeNull()
  })
  it('snaps to midpoints and half steps in "between" mode', () => {
    expect(snapPoint(sq3, 'between', [0.46, 0.02])).toEqual([0.5, 0])
    expect(snapPoint(sq3, 'between', [1.1, 0.9])).toEqual([1, 1])
    expect(snapPoint(sq3, 'between', [-0.4, -0.1])).toEqual([-0.5, 0])
    expect(snapPoint(sq3, 'between', [5, 5])).toBeNull()
  })
  it('free snapping returns the point (kept inside the area)', () => {
    expect(snapPoint(sq3, 'free', [0.37, 1.21])).toEqual([0.37, 1.21])
    expect(snapPoint(sq3, 'free', [50, 1])![0]).toBeLessThanOrEqual(3)
  })
  it('knows which points a snap can reach', () => {
    expect(onSnapPoints(sq3, 'dots', [1, 1])).toBe(true)
    expect(onSnapPoints(sq3, 'dots', [0.5, 0])).toBe(false)
    expect(onSnapPoints(sq3, 'between', [0.5, 0])).toBe(true)
    expect(onSnapPoints(sq3, 'between', [0.25, 0])).toBe(false)
    expect(onSnapPoints(sq3, 'dots', [9, 9])).toBe(false)
  })
  it('moves a keyboard cursor between dots, including across gaps in a diamond', () => {
    const pts = cursorPoints(dia5, 'dots')
    expect(stepCursor(pts, [2, 0], 0, 1)).toEqual([2, 1])
    expect(stepCursor(pts, [2, 1], 1, 0)).toEqual([3, 1])
    expect(stepCursor(pts, [3, 1], 1, 0)).toEqual([4, 2]) // the nearest dot to the right is on the diagonal
    expect(stepCursor(pts, [2, 0], 0, -1)).toEqual([2, 0])
  })
})

describe('canvas geometry: smoothing, thinning, truncation', () => {
  it('a smoothed curve passes through its points', () => {
    const poly = smoothPolyline([[0, 0], [1, 1], [2, 0]])
    expect(poly[0]).toEqual([0, 0])
    expect(poly[poly.length - 1][0]).toBeCloseTo(2)
    expect(poly.some((p) => Math.abs(p[0] - 1) < 1e-9 && Math.abs(p[1] - 1) < 1e-9)).toBe(true)
    expect(poly.length).toBeGreaterThan(3)
  })
  it('closed curves return to the start', () => {
    const poly = strokePolyline({ points: [[0, -1], [1, 0], [0, 1], [-1, 0]], closed: true, curve: true })
    expect(poly[poly.length - 1][0]).toBeCloseTo(0)
    expect(poly[poly.length - 1][1]).toBeCloseTo(-1)
  })
  it('thins close points but keeps the ends', () => {
    const pts: Pt[] = Array.from({ length: 100 }, (_, i) => [i * 0.005, 0])
    const t = thinPoints(pts, 0.04)
    expect(t.length).toBeLessThan(20)
    expect(t[0]).toEqual(pts[0])
    expect(t[t.length - 1]).toEqual(pts[99])
  })
  it('truncates a polyline by length', () => {
    const t = truncatePolyline([[0, 0], [2, 0], [2, 2]], 0.5)
    expect(t[t.length - 1]).toEqual([2, 0])
    expect(strokeLength({ points: t })).toBeCloseTo(2)
  })
})

describe('canvas geometry: rasterising and overlap', () => {
  const ref: Stroke[] = [closed([0, 0], [2, 0], [2, 2], [0, 2]), closed([1, 0], [2, 1], [1, 2], [0, 1])]
  it('rasterises a line to a thin band of cells and iou of a drawing with itself is 1', () => {
    const a = rasterize([seg([0, 0], [2, 0])], sq3)
    expect(a.data.reduce((n, v) => n + v, 0)).toBeGreaterThan(30)
    expect(iou(a, a)).toBe(1)
    expect(iou(a, rasterize([], sq3))).toBe(0)
  })
  it('known shapes: identical 1, disjoint 0, half about 0.5', () => {
    expect(compareStrokes(sq3, ref, ref).score).toBe(1)
    expect(compareStrokes(sq3, [seg([0, 0], [2, 0])], [seg([0, 2], [2, 2])]).score).toBe(0)
    const two = [seg([0, 0], [2, 0]), seg([0, 2], [2, 2])]
    const half = compareStrokes(sq3, two, [two[0]])
    expect(half.score).toBeGreaterThan(0.4)
    expect(half.score).toBeLessThan(0.6)
    expect(half.recall).toBeGreaterThan(0.45)
    expect(half.precision).toBeGreaterThan(0.95)
  })
  it('an empty drawing or reference scores 0', () => {
    expect(compareStrokes(sq3, ref, []).score).toBe(0)
    expect(compareStrokes(sq3, ref, []).empty).toBe(true)
    expect(compareStrokes(sq3, [], ref).score).toBe(0)
  })
  it('a wrong pattern scores low', () => {
    const wrong = [seg([0, 0], [2, 2]), seg([2, 0], [0, 2])]
    expect(compareStrokes(sq3, ref, wrong).score).toBeLessThan(0.55)
  })
  it('a wobbly copy still scores high', () => {
    for (const seed of [1, 2, 3, 4, 5]) expect(compareStrokes(sq3, ref, wobble(ref, 0.05, seed), { allowShift: true }).score).toBeGreaterThan(0.8)
  })
  it('a drawing offset by less than half a unit is not punished when the pen is free', () => {
    const moved = wobble(ref, 0.02, 7, [0.3, -0.2])
    const free = compareStrokes(sq3, ref, moved, { allowShift: true })
    const fixed = compareStrokes(sq3, ref, moved, { allowShift: false })
    expect(free.score).toBeGreaterThan(0.85)
    expect(fixed.score).toBeLessThan(free.score - 0.2)
    expect(free.shift[0]).toBeCloseTo(-0.3, 0)
    expect(free.shift[1]).toBeCloseTo(0.2, 0)
    // more than half a unit off is out of reach
    expect(compareStrokes(sq3, [seg([0, 0], [2, 0])], wobble([seg([0, 0], [2, 0])], 0.02, 7, [0, 0.9]), { allowShift: true }).score).toBeLessThan(0.3)
  })
  it('says which part is missing and which is extra', () => {
    const rows: CanvasGrid = { kind: 'square', rows: [5, 5, 5, 5, 5] }
    const full = [seg([0, 0], [4, 0]), seg([0, 4], [4, 4]), seg([0, 0], [0, 4]), seg([4, 0], [4, 4])]
    const noLowerLeft = [full[0], full[3], seg([0, 0], [0, 1.5]), seg([2, 4], [4, 4])]
    const c = compareStrokes(rows, full, noLowerLeft)
    expect(c.hints.join(' ')).toMatch(/lower-left part of the pattern is missing/)
    const extra = compareStrokes(rows, [full[0]], [full[0], seg([0, 4], [4, 4])])
    expect(extra.hints.join(' ')).toMatch(/extra drawing in the lower/)
  })
})

describe('canvas scoring: one set of per-point matches tells the whole story', () => {
  const ref: Stroke[] = [closed([0, 0], [2, 0], [2, 2], [0, 2]), closed([1, 0], [2, 1], [1, 2], [0, 1])]
  const share = (runs: { points: Pt[]; hit: boolean }[], hit: boolean): number => {
    let on = 0
    let all = 0
    for (const r of runs) for (let i = 1; i < r.points.length; i++) { const l = Math.hypot(r.points[i][0] - r.points[i - 1][0], r.points[i][1] - r.points[i - 1][1]); all += l; if (r.hit === hit) on += l }
    return on / all
  }
  it('the coloured runs give the same recall and precision as the score (within the sampling step)', () => {
    for (const [snap, seed] of [['free', 3], ['free', 9], ['between', 4]] as const) {
      const drawn = wobble(ref, 0.09, seed, [0.12, -0.08])
      const c = compareStrokes(sq3, ref, drawn, { snap })
      const m = matchRuns(sq3, ref, drawn, { tolerance: c.tolerance, shift: c.shift })
      expect(share(m.pattern, true)).toBeCloseTo(c.recall, 1)
      expect(share(m.drawn, true)).toBeCloseTo(c.precision, 1)
      expect(c.score).toBeCloseTo(Math.min(c.recall, c.precision), 10)
    }
  })
  it('a mostly matching drawing cannot show a low score: partial drawings say what is missing and keep precision high', () => {
    const half = [ref[0]]
    const c = compareStrokes(sq3, ref, half, { snap: 'dots' })
    expect(c.precision).toBeGreaterThan(0.95)
    expect(c.recall).toBeGreaterThan(0.4)
    expect(c.recall).toBeLessThan(0.8)
    expect(c.score).toBeCloseTo(c.recall, 10)
    const m = matchRuns(sq3, ref, half, { tolerance: c.tolerance })
    expect(share(m.drawn, true)).toBeGreaterThan(0.95) // all of what was drawn is green ...
    expect(share(m.pattern, false)).toBeGreaterThan(0.2) // ... and the pattern shows what is still missing
  })
  it('scribbling over the pattern is not a pass: precision pulls the score down', () => {
    const scribble = [...ref, seg([0, 0], [2, 2]), seg([2, 0], [0, 2]), seg([0, 1], [2, 1]), seg([1, 0], [1, 2])]
    const c = compareStrokes(sq3, ref, scribble, { snap: 'dots' })
    expect(c.recall).toBeGreaterThan(0.95)
    expect(c.precision).toBeLessThan(0.8)
    expect(c.score).toBeLessThan(0.8)
  })
  it('default pass marks: dot-snapped tasks are stricter than a free pen', () => {
    expect(defaultPassScore('dots')).toBe(0.9)
    expect(defaultPassScore('between')).toBe(0.8)
    expect(defaultPassScore('free')).toBe(0.75)
    expect(defaultPassScore(undefined)).toBe(0.9)
    expect(passScoreOf({ snap: 'free' })).toBe(0.75)
    expect(passScoreOf({ snap: 'free', passScore: 0.5 })).toBe(0.5)
    expect(TOLERANCE_UNITS.dots).toBeLessThan(TOLERANCE_UNITS.free)
  })
  it('simulated freehand mouse input: careful and ordinary hands pass a free-pen trace, wild ones are mostly refused, wrong patterns never pass', () => {
    const cfg: CanvasConfig = { grid: sq3, task: 'trace', snap: 'free', reference: ref }
    const rate = (sd: number, off: number): number => {
      let pass = 0
      for (let seed = 1; seed <= 30; seed++) if (gradeCanvasStrokes(cfg, wobble(ref, sd, seed, [off * Math.cos(seed), off * Math.sin(seed)])).pass) pass++
      return pass / 30
    }
    expect(rate(0.08, 0.1)).toBeGreaterThanOrEqual(0.95)
    expect(rate(0.2, 0.2)).toBeGreaterThanOrEqual(0.8)
    expect(rate(0.9, 0.3)).toBeLessThan(0.6)
    expect(gradeCanvasStrokes(cfg, [seg([0, 0], [2, 2]), seg([2, 0], [0, 2])]).pass).toBe(false)
    expect(gradeCanvasStrokes(cfg, [ref[1]]).pass).toBe(false)
  })
})

describe('canvas geometry: symmetry', () => {
  it('transforms points about the grid centre', () => {
    expect(transformPoint(sq3, 'mirror-v', [0, 0])).toEqual([2, 0])
    expect(transformPoint(sq3, 'mirror-h', [0, 0])).toEqual([0, 2])
    expect(transformPoint(sq3, 'rot-2', [0, 0])).toEqual([2, 2])
    expect(transformPoint(sq3, 'rot-4', [0, 0])).toEqual([2, 0])
    expect(symmetryCopies(sq3, 'rot-4', [seg([0, 0], [1, 0])])).toHaveLength(3)
    expect(symmetryCopies(sq3, 'mirror-v', [seg([0, 0], [1, 0])])).toHaveLength(1)
  })
  it('scores symmetric drawings near 1 and asymmetric ones low', () => {
    const arm = seg([0, 0], [1, 0], [1, 1])
    const pinwheel = [arm, ...symmetryCopies(sq3, 'rot-4', [arm]).flat()]
    expect(symmetryScore(sq3, pinwheel, 'rot-4')).toBeGreaterThan(0.98)
    expect(symmetryScore(sq3, pinwheel, 'rot-2')).toBeGreaterThan(0.98)
    expect(symmetryScore(sq3, [arm], 'rot-4')).toBeLessThan(0.4)
    const tent = [seg([0, 2], [1, 0], [2, 2])]
    expect(symmetryScore(sq3, tent, 'mirror-v')).toBeGreaterThan(0.98)
    expect(symmetryScore(sq3, tent, 'mirror-h')).toBeLessThan(0.5)
    expect(symmetryScore(sq3, [seg([0, 0], [1, 2])], 'mirror-v')).toBeLessThan(0.5)
    expect(symmetryScore(sq3, [], 'mirror-v')).toBe(0)
    expect(symmetryScore(sq3, tent, 'none')).toBe(0)
  })
})

describe('canvas geometry: enclosure and visits', () => {
  const g: CanvasGrid = { kind: 'square', rows: [1, 3, 1] } // a plus of five dots
  const ring: Stroke = { points: [[1, -0.5], [2.5, 1], [1, 2.5], [-0.5, 1]], closed: true, curve: true }
  it('finds the dots a closed curve encloses', () => {
    expect(enclosedDots(g, [ring])).toHaveLength(5)
    const small: Stroke = { points: [[1, 0.5], [1.5, 1], [1, 1.5], [0.5, 1]], closed: true, curve: true }
    expect(enclosedDots(g, [small])).toHaveLength(1)
    expect(enclosedDots(g, [seg([0, 1], [2, 1])])).toHaveLength(0)
  })
  it('treats a stroke whose ends meet as a loop', () => {
    const almost: Stroke = { points: [[1, -0.5], [2.5, 1], [1, 2.5], [-0.5, 1], [1, -0.45]], curve: true }
    expect(enclosedDots(g, [almost]).length).toBe(5)
  })
  it('finds the dots a line passes through, and reports untouched ones', () => {
    expect(visitedDots(g, [seg([0, 1], [2, 1])])).toHaveLength(3)
    const rep = dotReport(g, [seg([0, 1], [2, 1])])
    expect(rep.total).toBe(5)
    expect(rep.untouched).toHaveLength(2)
  })
  it('hints at dots that are not enclosed', () => {
    const left: Stroke = { points: [[-0.5, 1], [0.5, 0.5], [1.0, 1.0], [0.5, 1.5]], closed: true }
    const c = compareStrokes(g, [ring], [left])
    expect(c.hints.join(' ')).toMatch(/dots are not enclosed|dot is not enclosed/)
  })
})

describe('canvas: validateCanvasConfig', () => {
  const ok = (over: Record<string, unknown> = {}): unknown => ({ grid: sq3, task: 'trace', snap: 'dots', reference: [seg([0, 0], [2, 0])], ...over })
  it('accepts a valid config and fills defaults', () => {
    const r = validateCanvasConfig({ grid: sq3, task: 'trace', reference: [seg([0, 0], [1, 1])] }, 'x')
    expect(r.ok?.snap).toBe('dots')
    expect(r.issues.filter((i) => i.severity === 'error')).toEqual([])
    expect(validateCanvasConfig({ grid: { kind: 'none' }, task: 'free' }, 'x').ok?.snap).toBe('free')
  })
  it('rejects bad grids', () => {
    expect(validateCanvasConfig(ok({ grid: { kind: 'square', rows: [] } }), 'x').ok).toBeNull()
    expect(validateCanvasConfig(ok({ grid: { kind: 'square', rows: [16] } }), 'x').ok).toBeNull()
    expect(validateCanvasConfig(ok({ grid: { kind: 'square', rows: Array(16).fill(3) } }), 'x').ok).toBeNull()
    expect(validateCanvasConfig(ok({ grid: { kind: 'square', rows: [2.5] } }), 'x').ok).toBeNull()
    expect(validateCanvasConfig(ok({ grid: { kind: 'hex', rows: [3] } }), 'x').ok).toBeNull()
    expect(validateCanvasConfig(ok({ grid: { kind: 'square', rows: ['3', '3', '3'] } }), 'x').ok?.grid.rows).toEqual([3, 3, 3])
    expect(validateCanvasConfig(ok({ grid: { kind: 'square', rows: Array(15).fill(15) } }), 'x').ok).not.toBeNull()
  })
  it('requires a reference for trace, reproduce and complete, and given for complete', () => {
    for (const task of ['trace', 'reproduce', 'complete']) expect(validateCanvasConfig({ grid: sq3, task, snap: 'dots', given: [seg([0, 0], [1, 0])] }, 'x').ok, task).toBeNull()
    expect(validateCanvasConfig(ok({ task: 'complete' }), 'x').ok).toBeNull()
    expect(validateCanvasConfig(ok({ task: 'complete', given: [seg([0, 0], [1, 0])] }), 'x').ok).not.toBeNull()
    expect(validateCanvasConfig({ grid: sq3, task: 'free', snap: 'free' }, 'x').ok).not.toBeNull()
    expect(validateCanvasConfig(ok({ task: 'dance' }), 'x').ok).toBeNull()
  })
  it('keeps strokes within bounds (with tolerance)', () => {
    expect(validateCanvasConfig(ok({ reference: [seg([0, 0], [3, 0])] }), 'x').ok).not.toBeNull() // 1 unit outside is fine
    expect(validateCanvasConfig(ok({ reference: [seg([0, 0], [9, 0])] }), 'x').ok).toBeNull()
    expect(validateCanvasConfig(ok({ reference: [{ points: [[0, 'a']] }] }), 'x').ok).toBeNull()
    expect(validateCanvasConfig(ok({ reference: [{ points: [] }] }), 'x').ok).toBeNull()
    expect(validateCanvasConfig(ok({ reference: 'no' }), 'x').ok).toBeNull()
  })
  it('warns about points a learner cannot reach and steps that do not match', () => {
    const r = validateCanvasConfig(ok({ reference: [seg([0, 0], [1.5, 0])] }), 'x')
    expect(r.ok).not.toBeNull()
    expect(r.issues.some((i) => /cannot draw it exactly/.test(i.message))).toBe(true)
    const s = validateCanvasConfig(ok({ steps: [[seg([0, 2], [2, 2])]] }), 'x')
    expect(s.issues.some((i) => /steps do not add up/.test(i.message))).toBe(true)
  })
  it('checks symmetry, snap, passScore and keeps assist', () => {
    expect(validateCanvasConfig(ok({ symmetry: 'spiral' }), 'x').ok).toBeNull()
    expect(validateCanvasConfig(ok({ snap: 'magnet' }), 'x').ok).toBeNull()
    expect(validateCanvasConfig(ok({ passScore: 0.1 }), 'x').ok?.passScore).toBe(0.3)
    expect(validateCanvasConfig(ok({ symmetry: 'mirror-v', assist: true }), 'x').ok).toMatchObject({ symmetry: 'mirror-v', assist: true })
    expect(validateCanvasConfig(ok({ symmetry: 'rot-4', grid: { kind: 'square', rows: [3, 3] } }), 'x').issues.some((i) => /as wide as it is tall/.test(i.message))).toBe(true)
    expect(validateCanvasConfig(null, 'x').ok).toBeNull()
  })
  it('warns when the given part already passes', () => {
    const r = validateCanvasConfig(ok({ task: 'complete', given: [seg([0, 0], [2, 0])] }), 'x')
    expect(r.issues.some((i) => /already reach the pass mark/.test(i.message))).toBe(true)
  })
})

describe('canvas: self-test and hints', () => {
  const cfg: CanvasConfig = { grid: sq3, task: 'reproduce', snap: 'dots', reference: [closed([0, 0], [2, 0], [2, 2], [0, 2])], symmetry: 'rot-4' }
  it('a reference scores 100% against itself and fails an empty drawing', () => {
    const t = selfTestCanvas(cfg)
    expect(t.ok).toBe(true)
    expect(t.selfScore).toBe(1)
    expect(t.emptyScore).toBe(0)
    expect(t.symmetry).toBeGreaterThan(0.98)
  })
  it('complete tasks fail when the given part alone is enough', () => {
    expect(selfTestCanvas({ ...cfg, task: 'complete', given: [seg([0, 0], [2, 0])] }).ok).toBe(true)
    expect(selfTestCanvas({ ...cfg, task: 'complete', given: cfg.reference }).ok).toBe(false)
  })
  it('finds the next stroke to show', () => {
    const c: CanvasConfig = { ...cfg, steps: [[seg([0, 0], [2, 0])], [seg([2, 0], [2, 2])]], reference: [seg([0, 0], [2, 0]), seg([2, 0], [2, 2])] }
    expect(nextHintStep(c, [])).toMatchObject({ index: 0, total: 2 })
    expect(nextHintStep(c, [seg([0, 0], [2, 0])])).toMatchObject({ index: 1 })
    expect(nextHintStep(c, c.reference!)).toBeNull()
  })
})

// ───────────────────────── the grader, with the real services ─────────────────────────

let dir: string
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'canvas-'))
  configureStudyPaths({ dataDir: dir, builtinDir: mkdtempSync(join(tmpdir(), 'canvas-builtin-')) })
  configureStore({ dir })
  setLlmForTests(null)
})

const REF: Stroke[] = [closed([0, 0], [2, 0], [2, 2], [0, 2]), closed([1, 0], [2, 1], [1, 2], [0, 1])]
const mk = (id: string, config: CanvasConfig, over: Partial<InstrumentItem> = {}): InstrumentItem => ({
  id, moduleId: 'getting-started', difficulty: 'basic', tags: [], title: `Canvas ${id}`, type: 'instrument', instrument: 'canvas', promptMd: 'Draw it.', config, ...over
})
async function setup(item: InstrumentItem): Promise<{ packId: string }> {
  const s = await createEmptyPack('Drawing', 'skill')
  await loadPack(s.manifest.id)
  await saveItem(s.manifest.id, item)
  return { packId: s.manifest.id }
}
const run = async (packId: string, itemId: string, submission: unknown, selfScore?: number): Promise<GradeOutcome> => answer(packId, itemId, { type: 'instrument', instrument: 'canvas', submission, ...(selfScore !== undefined ? { selfScore } : {}) })
const pngOf = 'data:image/png;base64,iVBORw0KGgo='

describe('canvas grader (trace, reproduce, complete)', () => {
  const cfg: CanvasConfig = { grid: sq3, task: 'trace', snap: 'free', reference: REF, symmetry: 'rot-4' }
  it('is registered with an honest catalog entry', () => {
    expect(getInstrument('canvas')).toBe(canvas)
    expect(canvas.info.goodFor.join(' ')).toMatch(/when the exact reference/)
  })
  it('an identical drawing scores about 1 and passes', async () => {
    const { packId } = await setup(mk('c1', cfg))
    const o = await run(packId, 'c1', { strokes: REF })
    expect(o.score).toBeGreaterThan(0.99)
    expect(o.pass).toBe(true)
    expect(o.gradedBy).toBe('auto')
    expect(o.feedbackMd).toMatch(/you drew 100% of the pattern/)
    expect(o.feedbackMd).toMatch(/Symmetry \(quarter-turn/)
    expect((o.detail as { symmetry: { score: number } }).symmetry.score).toBeGreaterThan(0.98)
  })
  it('an empty drawing scores 0 and fails', async () => {
    const { packId } = await setup(mk('c1', cfg))
    const o = await run(packId, 'c1', { strokes: [] })
    expect(o.score).toBe(0)
    expect(o.pass).toBe(false)
  })
  it('half the pattern fails with a specific hint', async () => {
    const lines: CanvasConfig = { grid: sq3, task: 'reproduce', snap: 'dots', reference: [seg([0, 0], [2, 0]), seg([0, 2], [2, 2])] }
    const { packId } = await setup(mk('c2', lines))
    const o = await run(packId, 'c2', { strokes: [seg([0, 0], [2, 0])] })
    expect(o.score).toBeGreaterThan(0.4)
    expect(o.score).toBeLessThan(0.6)
    expect(o.pass).toBe(false)
    expect(o.feedbackMd).toMatch(/lower-left part|lower-right part/)
  })
  it('a slightly wobbly trace passes, a wrong pattern fails', async () => {
    const { packId } = await setup(mk('c1', cfg))
    expect((await run(packId, 'c1', { strokes: wobble(REF, 0.05, 3) })).pass).toBe(true)
    const wrong = await run(packId, 'c1', { strokes: [seg([0, 0], [2, 2]), seg([2, 0], [0, 2])] })
    expect(wrong.pass).toBe(false)
  })
  it('honours passScore', async () => {
    const half = [REF[0]]
    const strict = await setup(mk('c3', { ...cfg, passScore: 1 }))
    expect((await run(strict.packId, 'c3', { strokes: half })).pass).toBe(false)
    const lenient = await setup(mk('c5', { ...cfg, passScore: 0.3 }))
    const o = await run(lenient.packId, 'c5', { strokes: half })
    expect(o.score).toBeLessThan(0.9)
    expect(o.pass).toBe(true) // the config's pass mark, not the default
    expect((o.detail as { passScore: number }).passScore).toBe(0.3)
  })
  it('complete tasks add the locked given strokes to the drawing', async () => {
    const c: CanvasConfig = { grid: sq3, task: 'complete', snap: 'dots', reference: REF, given: [REF[0]] }
    const { packId } = await setup(mk('c4', c))
    expect((await run(packId, 'c4', { strokes: [REF[1]] })).pass).toBe(true)
    expect((await run(packId, 'c4', { strokes: [] })).pass).toBe(false)
  })
  it('rejects malformed submissions', async () => {
    const { packId } = await setup(mk('c1', cfg))
    await expect(run(packId, 'c1', { strokes: 'no' })).rejects.toThrow(/list of strokes/)
    await expect(run(packId, 'c1', { strokes: [{ points: [[0, 'x']] }] })).rejects.toThrow(/pair of numbers/)
    await expect(run(packId, 'c1', { strokes: [{ points: [] }] })).rejects.toThrow(/1 to/)
    await expect(run(packId, 'c1', { strokes: Array(201).fill(seg([0, 0], [1, 1])) })).rejects.toThrow(/at most/)
    await expect(run(packId, 'c1', { strokes: REF, pngDataUrl: 'javascript:alert(1)' })).rejects.toThrow(/PNG/)
    await expect(run(packId, 'c1', null)).rejects.toThrow()
  })
  it('the shared grader is deterministic', () => {
    expect(gradeCanvasStrokes(cfg, wobble(REF, 0.04, 9)).score).toBe(gradeCanvasStrokes(cfg, wobble(REF, 0.04, 9)).score)
  })
})

describe('canvas grader (free drawings)', () => {
  const free: CanvasConfig = { grid: { kind: 'none', rows: [9, 9, 9, 9, 9, 9] }, task: 'free', snap: 'free' }
  const rubric = [{ point: 'Shows a closed loop', weight: 2 }, { point: 'Is labelled', weight: 1 }]
  const strokes = [{ points: [[1, 1], [4, 1], [4, 4], [1, 4], [1, 1]], curve: true }]
  const judge = (reply: string, images = true): Llm & { sawImages: number } => {
    const llm = {
      sawImages: 0,
      available: async () => true,
      complete: async () => reply,
      ...(images ? { supportsImages: async () => true, completeWithImages: async (_s: string, _u: string, imgs: unknown[]) => { llm.sawImages = imgs.length; return reply } } : {})
    }
    return llm as Llm & { sawImages: number }
  }
  const verdicts = JSON.stringify({ points: [{ point: 'Shows a closed loop', verdict: 'covered', note: 'yes' }, { point: 'Is labelled', verdict: 'missed', note: 'no' }], feedback: 'Good loop.' })

  it('sends the picture to a vision-capable engine and uses the rubric verdicts', async () => {
    const llm = judge(verdicts)
    setLlmForTests(llm)
    const { packId } = await setup(mk('f1', free, { rubric }))
    const o = await run(packId, 'f1', { strokes, pngDataUrl: pngOf })
    expect(llm.sawImages).toBe(1)
    expect(o.gradedBy).toBe('ai')
    expect(o.score).toBeCloseTo(2 / 3, 2)
    expect(o.points).toHaveLength(2)
  })
  it('without an AI engine it asks for a self-check and records nothing', async () => {
    const { packId } = await setup(mk('f1', free, { rubric }))
    const o = await run(packId, 'f1', { strokes, pngDataUrl: pngOf })
    expect(o.error).toBeTruthy()
    const again = await run(packId, 'f1', { strokes, pngDataUrl: pngOf }, 0.8)
    expect(again.gradedBy).toBe('self')
    expect(again.score).toBeCloseTo(0.8)
  })
  it('an engine that cannot see images falls back to the self-check', async () => {
    setLlmForTests(judge(verdicts, false))
    const { packId } = await setup(mk('f1', free, { rubric }))
    const o = await run(packId, 'f1', { strokes, pngDataUrl: pngOf })
    expect(o.error).toMatch(/images/)
  })
  it('nothing drawn scores 0; a missing picture asks for a self-check', async () => {
    const { packId } = await setup(mk('f1', free, { rubric }))
    expect((await run(packId, 'f1', { strokes: [] })).score).toBe(0)
    expect((await run(packId, 'f1', { strokes })).error).toMatch(/picture/)
  })
})

describe('canvas prompt guide and fake engine', () => {
  const exampleLines = canvas.promptGuide.split('\n').filter((l) => l.startsWith('{"type":"instrument"'))
  it('every example item validates', () => {
    expect(exampleLines).toHaveLength(2)
    for (const l of exampleLines) {
      const it = JSON.parse(l) as { config: unknown }
      const v = canvas.validateConfig(it.config, 'example')
      expect(v.ok, JSON.stringify(v.issues)).not.toBeNull()
    }
  })
  it('the guide tells the model to keep references simple', () => {
    expect(canvas.promptGuide).toMatch(/Do NOT invent curved or traditional patterns/)
    expect(canvas.promptGuide).toMatch(/practice-log/)
  })
  it('the fake engine entry is a valid config', () => {
    expect(canvas.validateConfig(FAKE_INSTRUMENT_ITEMS.canvas(1).config, 'fake').ok).not.toBeNull()
  })
})

describe('canvas: the editor asks before saving an item that fails its own self-test', () => {
  it('authoringCheck is empty for a sound item and lists problems when the reference cannot pass itself or the given part already passes', async () => {
    const { canvas: rc } = await import('../src/renderer/src/instruments/canvas')
    const sound: CanvasConfig = { grid: sq3, task: 'trace', snap: 'dots', reference: REF }
    expect(await rc.authoringCheck!(sound)).toEqual([])
    const giving: CanvasConfig = { grid: sq3, task: 'complete', snap: 'dots', reference: REF, given: REF }
    const problems = await rc.authoringCheck!(giving)
    expect(problems.join(' ')).toMatch(/already scores|passes/)
    expect(await rc.authoringCheck!({ grid: sq3, task: 'trace', snap: 'dots', reference: [] })).toEqual([]) // an invalid config is the validator's job
  })
})
