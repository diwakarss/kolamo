// Pure code of the canvas instrument, shared by the main-process grader, the renderer (drawing surface, playback,
// editor, result) and the browser mock. No DOM, no Electron. Coordinates are grid units; (0,0) is the first dot.
// Type imports only, so this file also runs under plain Node (scripts/build-kolam-pack.mjs).
import type { CanvasConfig, CanvasGrid, Stroke } from './instruments'
import type { ValidationIssue } from './pack'

export type Pt = [number, number]
export type SymmetryKind = 'none' | 'mirror-v' | 'mirror-h' | 'rot-2' | 'rot-4'
export type SnapMode = 'dots' | 'between' | 'free'
export type CanvasTask = 'trace' | 'reproduce' | 'complete' | 'free'

export const CELLS_PER_UNIT = 8
/** Empty space kept around the grid in the coverage raster, in units. Must exceed the translation tolerance. */
export const RASTER_MARGIN = 2
export const MAX_TRANSLATION_UNITS = 0.5
/** Tolerance: every stroke is grown by this many cells (1/8 unit each) before comparing. */
export const DILATION_CELLS = 1
export const DEFAULT_PASS_SCORE = 0.75
export const MAX_GRID_ROWS = 15
export const MAX_DOTS_PER_ROW = 15
export const MAX_STROKES = 200
export const MAX_POINTS_PER_STROKE = 2000
export const MAX_TOTAL_POINTS = 20000
/** Points may lie this far outside the dot grid (units) and still be valid. */
export const BOUNDS_MARGIN = 1.25
const DEFAULT_NONE_ROWS = 9

const isRec = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const err = (where: string, message: string): ValidationIssue => ({ severity: 'error', where, message })
const warn = (where: string, message: string): ValidationIssue => ({ severity: 'warning', where, message })
const finite = (v: unknown): number | null => {
  if (typeof v === 'number' && Number.isFinite(v)) return v
  if (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v))) return Number(v)
  return null
}
const round3 = (n: number): number => Math.round(n * 1000) / 1000

// ───────────────────────── grid geometry ─────────────────────────

export interface Dot { x: number; y: number; row: number; col: number }

/** Dots per row actually used: the grid's rows, or a 9 x 9 area for a grid with no dots. */
export function effectiveRows(grid: CanvasGrid | undefined): number[] {
  const rows = Array.isArray(grid?.rows) ? grid!.rows.map((n) => Math.round(Number(n))).filter((n) => Number.isFinite(n) && n >= 1) : []
  if (rows.length === 0) return Array.from({ length: DEFAULT_NONE_ROWS }, () => DEFAULT_NONE_ROWS)
  return rows
}

/** Width and height of the dot area in grid units (distance from the first to the last dot). */
export function gridExtent(grid: CanvasGrid | undefined): { w: number; h: number } {
  const rows = effectiveRows(grid)
  return { w: Math.max(...rows) - 1, h: rows.length - 1 }
}

export const gridCentre = (grid: CanvasGrid | undefined): Pt => {
  const e = gridExtent(grid)
  return [e.w / 2, e.h / 2]
}

/** Dot positions. Rows are centred on the widest row, so [1,3,5,3,1] is a diamond and [2,3,2,3] is staggered. 'none' has no dots. */
export function gridDots(grid: CanvasGrid | undefined): Dot[] {
  if (!grid || grid.kind === 'none') return []
  const rows = effectiveRows(grid)
  const widest = Math.max(...rows)
  const out: Dot[] = []
  rows.forEach((n, row) => {
    const off = (widest - n) / 2
    for (let col = 0; col < n; col++) out.push({ x: off + col, y: row, row, col })
  })
  return out
}

const dist = (a: Pt, b: Pt): number => Math.hypot(a[0] - b[0], a[1] - b[1])

/** Nearest dot to p and its distance, or null when there are no dots. */
export function nearestDot(dots: Dot[], p: Pt): { dot: Dot; d: number } | null {
  let best: { dot: Dot; d: number } | null = null
  for (const dot of dots) {
    const d = Math.hypot(dot.x - p[0], dot.y - p[1])
    if (!best || d < best.d) best = { dot, d }
  }
  return best
}

/** Allowed drawing area in units: the dot area plus BOUNDS_MARGIN on every side. */
export function drawBounds(grid: CanvasGrid | undefined, margin = BOUNDS_MARGIN): { minX: number; minY: number; maxX: number; maxY: number } {
  const e = gridExtent(grid)
  return { minX: -margin, minY: -margin, maxX: e.w + margin, maxY: e.h + margin }
}

const clampPt = (grid: CanvasGrid | undefined, p: Pt): Pt => {
  const b = drawBounds(grid, 1)
  return [Math.max(b.minX, Math.min(b.maxX, p[0])), Math.max(b.minY, Math.min(b.maxY, p[1]))]
}

/**
 * Snapping. 'dots': the nearest dot within `radius` (default 0.5), else null. 'between': the nearest point of the
 * half-unit lattice that lies within 0.75 of a dot (dots, midpoints between neighbours, half-steps outside the grid,
 * cell centres), else null. 'free' returns the point itself (kept inside the drawing area). With no dots, snapping is free.
 */
export function snapPoint(grid: CanvasGrid | undefined, snap: SnapMode, p: Pt, radius = 0.5): Pt | null {
  const dots = gridDots(grid)
  if (snap === 'free' || dots.length === 0) return clampPt(grid, p)
  if (snap === 'dots') {
    const n = nearestDot(dots, p)
    return n && n.d <= radius ? [n.dot.x, n.dot.y] : null
  }
  const ok = (q: Pt): boolean => (nearestDot(dots, q)?.d ?? 99) <= 0.75 + 1e-9
  const hx = Math.round(p[0] * 2) / 2
  const hy = Math.round(p[1] * 2) / 2
  let best: Pt | null = null
  let bestD = Infinity
  for (let dx = -0.5; dx <= 0.5; dx += 0.5) {
    for (let dy = -0.5; dy <= 0.5; dy += 0.5) {
      const q: Pt = [hx + dx, hy + dy]
      const d = dist(q, p)
      if (d < bestD && ok(q)) {
        best = q
        bestD = d
      }
    }
  }
  return best && bestD <= radius + 1e-9 ? best : null
}

/** True when p lies on a dot (snap 'dots'), on the half-unit lattice near dots (snap 'between'), or anywhere inside the bounds ('free'). */
export function onSnapPoints(grid: CanvasGrid | undefined, snap: SnapMode, p: Pt): boolean {
  const b = drawBounds(grid)
  if (p[0] < b.minX - 1e-9 || p[0] > b.maxX + 1e-9 || p[1] < b.minY - 1e-9 || p[1] > b.maxY + 1e-9) return false
  if (snap === 'free' || gridDots(grid).length === 0) return true
  const q = snapPoint(grid, snap, p, 0.001)
  return !!q && dist(q, p) < 0.001
}

// ───────────────────────── strokes: smoothing and thinning ─────────────────────────

const validPts = (s: Stroke | undefined): Pt[] => (Array.isArray(s?.points) ? (s!.points.filter((p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1])) as Pt[]) : [])

/** Catmull-Rom spline through the points (uniform, tension 0.5), returned as a polyline. Closed strokes wrap around and end at the start. */
export function smoothPolyline(points: Pt[], closed = false): Pt[] {
  const n = points.length
  if (n < 3) return closed && n === 2 ? [...points, points[0]] : points.slice()
  const at = (i: number): Pt => (closed ? points[((i % n) + n) % n] : points[Math.max(0, Math.min(n - 1, i))])
  const segs = closed ? n : n - 1
  const out: Pt[] = [points[0]]
  for (let i = 0; i < segs; i++) {
    const p0 = at(i - 1)
    const p1 = at(i)
    const p2 = at(i + 1)
    const p3 = at(i + 2)
    const steps = Math.max(1, Math.min(16, Math.ceil(dist(p1, p2) / 0.08)))
    for (let k = 1; k <= steps; k++) {
      const t = k / steps
      const t2 = t * t
      const t3 = t2 * t
      const f = (a: number, b: number, c: number, d: number): number => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3)
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])])
    }
  }
  return out
}

/** The polyline a stroke is drawn and rasterised as: smoothed when `curve`, straight segments otherwise; closed strokes return to the start. */
export function strokePolyline(s: Stroke): Pt[] {
  const pts = validPts(s)
  if (pts.length === 0) return []
  if (s.curve && pts.length > 2) return smoothPolyline(pts, !!s.closed)
  if (s.closed && pts.length > 1 && dist(pts[0], pts[pts.length - 1]) > 1e-9) return [...pts, pts[0]]
  return pts
}

/** Drop points closer than minDist to the previously kept point (the last point is always kept). */
export function thinPoints(points: Pt[], minDist = 0.04): Pt[] {
  if (points.length <= 2) return points.slice()
  const out: Pt[] = [points[0]]
  for (let i = 1; i < points.length - 1; i++) if (dist(points[i], out[out.length - 1]) >= minDist) out.push(points[i])
  const last = points[points.length - 1]
  if (dist(last, out[out.length - 1]) > 1e-9) out.push(last)
  return out
}

/** Light smoothing of captured freehand input (three-point average, ends fixed). */
export function relaxPoints(points: Pt[], passes = 1): Pt[] {
  let cur = points
  for (let k = 0; k < passes; k++) {
    if (cur.length < 3) return cur
    cur = cur.map((p, i) => (i === 0 || i === cur.length - 1 ? p : ([(cur[i - 1][0] + 2 * p[0] + cur[i + 1][0]) / 4, (cur[i - 1][1] + 2 * p[1] + cur[i + 1][1]) / 4] as Pt)))
  }
  return cur
}

/** SVG path data for a polyline, in grid units. */
export function pathData(poly: Pt[]): string {
  if (poly.length === 0) return ''
  if (poly.length === 1) return `M${round3(poly[0][0])} ${round3(poly[0][1])}h0.001`
  return poly.map((p, i) => `${i === 0 ? 'M' : 'L'}${round3(p[0])} ${round3(p[1])}`).join('')
}

export const strokePath = (s: Stroke): string => pathData(strokePolyline(s))

export function strokeLength(s: Stroke): number {
  const p = strokePolyline(s)
  let len = 0
  for (let i = 1; i < p.length; i++) len += dist(p[i - 1], p[i])
  return len
}

/** Round every coordinate (3 decimals) and thin captured strokes so a submission stays small. */
export function compactStrokes(strokes: Stroke[]): Stroke[] {
  return strokes.map((s) => ({ ...s, points: s.points.map((p) => [round3(p[0]), round3(p[1])] as Pt) }))
}

// ───────────────────────── coverage raster ─────────────────────────

export interface Coverage {
  w: number
  h: number
  /** Position of cell (0,0) in grid units. */
  originX: number
  originY: number
  data: Uint8Array
}

function newCoverage(grid: CanvasGrid | undefined): Coverage {
  const e = gridExtent(grid)
  const w = Math.ceil((e.w + 2 * RASTER_MARGIN) * CELLS_PER_UNIT) + 1
  const h = Math.ceil((e.h + 2 * RASTER_MARGIN) * CELLS_PER_UNIT) + 1
  return { w, h, originX: -RASTER_MARGIN, originY: -RASTER_MARGIN, data: new Uint8Array(w * h) }
}

const cellOf = (c: Coverage, p: Pt): [number, number] => [Math.floor((p[0] - c.originX) * CELLS_PER_UNIT), Math.floor((p[1] - c.originY) * CELLS_PER_UNIT)]

function mark(c: Coverage, p: Pt): void {
  // Mark every cell within half a cell of the point, so the line is about two cells wide whatever its phase on the grid.
  const x0 = Math.floor((p[0] - c.originX) * CELLS_PER_UNIT - 0.5)
  const y0 = Math.floor((p[1] - c.originY) * CELLS_PER_UNIT - 0.5)
  for (let y = y0; y <= y0 + 1; y++) for (let x = x0; x <= x0 + 1; x++) if (x >= 0 && y >= 0 && x < c.w && y < c.h) c.data[y * c.w + x] = 1
}

/** Mark the cells a polyline passes through (sampled every quarter cell). */
export function rasterPolyline(c: Coverage, poly: Pt[]): void {
  if (poly.length === 1) return mark(c, poly[0])
  for (let i = 1; i < poly.length; i++) {
    const a = poly[i - 1]
    const b = poly[i]
    const steps = Math.max(1, Math.ceil(dist(a, b) * CELLS_PER_UNIT * 4))
    for (let k = 0; k <= steps; k++) mark(c, [a[0] + ((b[0] - a[0]) * k) / steps, a[1] + ((b[1] - a[1]) * k) / steps])
  }
}

/** Grow every marked cell by `r` cells in each direction (square neighbourhood). */
export function dilate(c: Coverage, r = 1): Coverage {
  if (r <= 0) return c
  const out: Coverage = { ...c, data: new Uint8Array(c.data.length) }
  for (let y = 0; y < c.h; y++) {
    for (let x = 0; x < c.w; x++) {
      if (!c.data[y * c.w + x]) continue
      for (let dy = -r; dy <= r; dy++) {
        const yy = y + dy
        if (yy < 0 || yy >= c.h) continue
        for (let dx = -r; dx <= r; dx++) {
          const xx = x + dx
          if (xx >= 0 && xx < c.w) out.data[yy * c.w + xx] = 1
        }
      }
    }
  }
  return out
}

/** Rasterise strokes onto a coverage grid (8 cells per unit), grown by `dilation` cells (default 1). */
export function rasterize(strokes: Stroke[], grid: CanvasGrid | undefined, dilation = 1): Coverage {
  const c = newCoverage(grid)
  for (const s of strokes) rasterPolyline(c, strokePolyline(s))
  return dilate(c, dilation)
}

export const countCells = (c: Coverage): number => {
  let n = 0
  for (let i = 0; i < c.data.length; i++) n += c.data[i]
  return n
}

/** |A and B shifted by (dx,dy) cells|. B's cell (x,y) lands on A's cell (x+dx, y+dy). */
export function intersectionShifted(a: Coverage, b: Coverage, dx = 0, dy = 0): number {
  let n = 0
  for (let y = 0; y < b.h; y++) {
    const ay = y + dy
    if (ay < 0 || ay >= a.h) continue
    for (let x = 0; x < b.w; x++) {
      if (!b.data[y * b.w + x]) continue
      const ax = x + dx
      if (ax >= 0 && ax < a.w && a.data[ay * a.w + ax]) n++
    }
  }
  return n
}

/** Intersection over union of two coverage grids (b moved by dx,dy cells). Two empty grids score 0. */
export function iou(a: Coverage, b: Coverage, dx = 0, dy = 0): number {
  const na = countCells(a)
  const nb = countCells(b)
  if (na === 0 || nb === 0) return 0
  const inter = intersectionShifted(a, b, dx, dy)
  return inter / (na + nb - inter)
}

// ───────────────────────── symmetry ─────────────────────────

export function transformPoint(grid: CanvasGrid | undefined, kind: SymmetryKind, p: Pt, quarterTurns = 1): Pt {
  const [cx, cy] = gridCentre(grid)
  const x = p[0] - cx
  const y = p[1] - cy
  switch (kind) {
    case 'mirror-v': return [cx - x, p[1]] // mirror across the vertical centre line: left and right swap
    case 'mirror-h': return [p[0], cy - y] // mirror across the horizontal centre line: top and bottom swap
    case 'rot-2': return [cx - x, cy - y]
    case 'rot-4': {
      let rx = x
      let ry = y
      for (let i = 0; i < ((quarterTurns % 4) + 4) % 4; i++) [rx, ry] = [-ry, rx]
      return [cx + rx, cy + ry]
    }
    default: return p
  }
}

/** The strokes moved by one symmetry operation (rot-4: one quarter turn). */
export function transformStrokes(grid: CanvasGrid | undefined, kind: SymmetryKind, strokes: Stroke[], quarterTurns = 1): Stroke[] {
  if (kind === 'none') return strokes
  return strokes.map((s) => ({ ...s, points: s.points.map((p) => transformPoint(grid, kind, p, quarterTurns)) }))
}

/** All images of the strokes under the symmetry group, excluding the original: mirror 1, rot-2 1, rot-4 3. */
export function symmetryCopies(grid: CanvasGrid | undefined, kind: SymmetryKind, strokes: Stroke[]): Stroke[][] {
  if (kind === 'none') return []
  if (kind === 'rot-4') return [1, 2, 3].map((q) => transformStrokes(grid, kind, strokes, q))
  return [transformStrokes(grid, kind, strokes)]
}

/** How symmetric a drawing is about the grid centre: overlap (IoU) of the drawing with its own transform, 0..1. Empty = 0. */
export function symmetryScore(grid: CanvasGrid | undefined, strokes: Stroke[], kind: SymmetryKind): number {
  if (kind === 'none' || strokes.length === 0) return 0
  const a = rasterize(strokes, grid)
  const b = rasterize(transformStrokes(grid, kind, strokes), grid)
  return iou(a, b)
}

export const SYMMETRY_LABELS: Record<SymmetryKind, string> = {
  none: 'No symmetry',
  'mirror-v': 'Mirror left to right',
  'mirror-h': 'Mirror top to bottom',
  'rot-2': 'Half-turn (180°)',
  'rot-4': 'Quarter-turn (90°)'
}

// ───────────────────────── enclosure and visits ─────────────────────────

/** Even-odd point in polygon test. */
export function pointInPolygon(p: Pt, poly: Pt[]): boolean {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]
    const [xj, yj] = poly[j]
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

function distToSegment(p: Pt, a: Pt, b: Pt): number {
  const vx = b[0] - a[0]
  const vy = b[1] - a[1]
  const len2 = vx * vx + vy * vy
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * vx + (p[1] - a[1]) * vy) / len2))
  return Math.hypot(p[0] - (a[0] + t * vx), p[1] - (a[1] + t * vy))
}

/** A stroke counts as a loop when flagged closed, or when its ends meet (within `gap` units). */
export function isLoop(s: Stroke, gap = 0.35): boolean {
  const pts = validPts(s)
  if (pts.length < 3) return false
  return !!s.closed || dist(pts[0], pts[pts.length - 1]) <= gap
}

/** Indexes (into gridDots) of the dots that lie inside at least one loop. */
export function enclosedDots(grid: CanvasGrid | undefined, strokes: Stroke[]): number[] {
  const dots = gridDots(grid)
  const loops = strokes.filter((s) => isLoop(s)).map((s) => strokePolyline(s))
  const out: number[] = []
  dots.forEach((d, i) => {
    if (loops.some((poly) => poly.length >= 3 && pointInPolygon([d.x, d.y], poly))) out.push(i)
  })
  return out
}

/** Indexes of the dots that a stroke passes within `tol` units of. */
export function visitedDots(grid: CanvasGrid | undefined, strokes: Stroke[], tol = 0.2): number[] {
  const dots = gridDots(grid)
  const polys = strokes.map((s) => strokePolyline(s))
  const out: number[] = []
  dots.forEach((d, i) => {
    const p: Pt = [d.x, d.y]
    if (polys.some((poly) => (poly.length === 1 ? dist(poly[0], p) <= tol : poly.some((q, k) => k > 0 && distToSegment(p, poly[k - 1], q) <= tol)))) out.push(i)
  })
  return out
}

export interface DotReport { total: number; enclosed: number[]; visited: number[]; untouched: number[] }

/** Which dots a drawing encloses, passes through or leaves alone. `untouched` = neither enclosed nor visited. */
export function dotReport(grid: CanvasGrid | undefined, strokes: Stroke[]): DotReport {
  const total = gridDots(grid).length
  const enclosed = enclosedDots(grid, strokes)
  const visited = visitedDots(grid, strokes)
  const used = new Set([...enclosed, ...visited])
  const untouched: number[] = []
  for (let i = 0; i < total; i++) if (!used.has(i)) untouched.push(i)
  return { total, enclosed, visited, untouched }
}

// ───────────────────────── comparison ─────────────────────────

export interface QuadrantInfo { name: string; refCells: number; missing: number; subCells: number; extra: number }

export interface CompareResult {
  /** Overlap score 0..1 (intersection over union of the dilated coverage, best of the allowed small translations). */
  score: number
  /** Share of the reference that the drawing covers, 0..1. */
  recall: number
  /** Share of the drawing that lies on the reference, 0..1. */
  precision: number
  /** The translation (units) that gave the best score. */
  shift: [number, number]
  /** Plain-language hints: the part that is missing, the part that is extra, dots not enclosed or not touched. */
  hints: string[]
  quadrants: QuadrantInfo[]
  empty: boolean
  enclosedMissing: number
  visitedMissing: number
}

const QUAD_NAMES = ['upper-left', 'upper-right', 'lower-left', 'lower-right']

function bestShift(ref: Coverage, sub: Coverage, maxCells: number): { dx: number; dy: number; score: number } {
  let best = { dx: 0, dy: 0, score: iou(ref, sub, 0, 0) }
  if (maxCells <= 0 || best.score >= 0.999) return best
  for (let dy = -maxCells; dy <= maxCells; dy++) {
    for (let dx = -maxCells; dx <= maxCells; dx++) {
      if (dx === 0 && dy === 0) continue
      const s = iou(ref, sub, dx, dy)
      if (s > best.score + 1e-9) best = { dx, dy, score: s }
    }
  }
  return best
}

/** Shift every point of the strokes. */
export const shiftStrokes = (strokes: Stroke[], dx: number, dy: number): Stroke[] => strokes.map((s) => ({ ...s, points: s.points.map((p) => [p[0] + dx, p[1] + dy] as Pt) }))

/**
 * Compare a drawing with the reference. `allowShift` lets the drawing move up to half a unit before scoring (used when
 * the pen is free; with snapping the dots anchor the drawing so shifting is off). Pure and deterministic.
 */
export function compareStrokes(grid: CanvasGrid | undefined, reference: Stroke[], submission: Stroke[], opts: { allowShift?: boolean } = {}): CompareResult {
  const refRaw = rasterize(reference, grid, 0)
  const subRaw = rasterize(submission, grid, 0)
  const empty = countCells(subRaw) === 0 || countCells(refRaw) === 0
  const base: CompareResult = { score: 0, recall: 0, precision: 0, shift: [0, 0], hints: [], quadrants: [], empty, enclosedMissing: 0, visitedMissing: 0 }
  if (empty) return base
  const ref = dilate(refRaw, DILATION_CELLS)
  const sub = dilate(subRaw, DILATION_CELLS)
  const maxCells = opts.allowShift ? Math.round(MAX_TRANSLATION_UNITS * CELLS_PER_UNIT) : 0
  const b = bestShift(ref, sub, maxCells)
  const inter = intersectionShifted(ref, sub, b.dx, b.dy)
  const nRef = countCells(ref)
  const nSub = countCells(sub)
  const shift: [number, number] = [b.dx / CELLS_PER_UNIT, b.dy / CELLS_PER_UNIT]
  // Quadrants relative to the grid centre, for hints.
  const [cx, cy] = gridCentre(grid)
  const quad = (x: number, y: number): number => {
    const px = ref.originX + (x + 0.5) / CELLS_PER_UNIT
    const py = ref.originY + (y + 0.5) / CELLS_PER_UNIT
    return (py < cy ? 0 : 2) + (px < cx ? 0 : 1)
  }
  const quadrants: QuadrantInfo[] = QUAD_NAMES.map((name) => ({ name, refCells: 0, missing: 0, subCells: 0, extra: 0 }))
  for (let y = 0; y < ref.h; y++) {
    for (let x = 0; x < ref.w; x++) {
      const r = ref.data[y * ref.w + x]
      const sx = x - b.dx
      const sy = y - b.dy
      const s = sx >= 0 && sy >= 0 && sx < sub.w && sy < sub.h ? sub.data[sy * sub.w + sx] : 0
      const q = quadrants[quad(x, y)]
      if (r) {
        q.refCells++
        if (!s) q.missing++
      }
      if (s) {
        q.subCells++
        if (!r) q.extra++
      }
    }
  }
  const hints: string[] = []
  const worstMissing = [...quadrants].filter((q) => q.refCells >= Math.max(12, nRef * 0.08) && q.missing / q.refCells >= 0.4).sort((x, y) => y.missing - x.missing)[0]
  if (worstMissing) hints.push(`The ${worstMissing.name} part of the pattern is missing.`)
  const worstExtra = [...quadrants].filter((q) => q.extra >= Math.max(12, nSub * 0.1) && q.extra / Math.max(1, q.subCells) >= 0.4).sort((x, y) => y.extra - x.extra)[0]
  if (worstExtra) hints.push(`There is extra drawing in the ${worstExtra.name} part.`)
  // Dots: the ones the reference encloses or passes through but the drawing does not.
  const refRep = dotReport(grid, reference)
  const subRep = dotReport(grid, shiftStrokes(submission, shift[0], shift[1]))
  const enclosedMissing = refRep.enclosed.filter((i) => !subRep.enclosed.includes(i)).length
  const visitedMissing = refRep.visited.filter((i) => !subRep.visited.includes(i) && !subRep.enclosed.includes(i)).length
  if (enclosedMissing > 0) hints.push(`${enclosedMissing} ${enclosedMissing === 1 ? 'dot is' : 'dots are'} not enclosed.`)
  else if (visitedMissing > 0) hints.push(`${visitedMissing} ${visitedMissing === 1 ? 'dot' : 'dots'} the pattern passes through ${visitedMissing === 1 ? 'is' : 'are'} not touched.`)
  return { score: b.score, recall: inter / nRef, precision: inter / nSub, shift, hints, quadrants, empty, enclosedMissing, visitedMissing }
}

/** Per-cell comparison for drawing the result: 1 matched, 2 missing (reference only), 3 extra (drawing only). */
export interface CoverageDiff { w: number; h: number; originX: number; originY: number; cells: Uint8Array; matched: number; missing: number; extra: number }

export function diffCoverage(grid: CanvasGrid | undefined, reference: Stroke[], submission: Stroke[], shift: [number, number] = [0, 0]): CoverageDiff {
  const ref = rasterize(reference, grid, 1)
  const sub = rasterize(submission, grid, 1)
  const dx = Math.round(shift[0] * CELLS_PER_UNIT)
  const dy = Math.round(shift[1] * CELLS_PER_UNIT)
  const cells = new Uint8Array(ref.w * ref.h)
  let matched = 0
  let missing = 0
  let extra = 0
  for (let y = 0; y < ref.h; y++) {
    for (let x = 0; x < ref.w; x++) {
      const sx = x - dx
      const sy = y - dy
      const s = sx >= 0 && sy >= 0 && sx < sub.w && sy < sub.h ? sub.data[sy * sub.w + sx] : 0
      const r = ref.data[y * ref.w + x]
      const v = r && s ? 1 : r ? 2 : s ? 3 : 0
      cells[y * ref.w + x] = v
      if (v === 1) matched++
      else if (v === 2) missing++
      else if (v === 3) extra++
    }
  }
  return { w: ref.w, h: ref.h, originX: ref.originX, originY: ref.originY, cells, matched, missing, extra }
}

/**
 * Split each stroke's polyline into runs that are covered (hit) or not by the other drawing's coverage, for colouring
 * a stroke as matched or missing. `shift` is how far the other drawing was moved to align (units).
 */
export function colouredRuns(grid: CanvasGrid | undefined, strokes: Stroke[], other: Stroke[], shift: [number, number] = [0, 0]): { points: Pt[]; hit: boolean }[] {
  const cov = rasterize(other, grid, 1)
  const runs: { points: Pt[]; hit: boolean }[] = []
  const hitAt = (p: Pt): boolean => {
    const [cx, cy] = cellOf(cov, [p[0] - shift[0], p[1] - shift[1]])
    return cx >= 0 && cy >= 0 && cx < cov.w && cy < cov.h && cov.data[cy * cov.w + cx] === 1
  }
  for (const s of strokes) {
    const poly = strokePolyline(s)
    const strokeRuns: { points: Pt[]; hit: boolean }[] = []
    for (const p of poly) {
      const h = hitAt(p)
      const cur = strokeRuns[strokeRuns.length - 1]
      if (!cur || cur.hit !== h) {
        const prev = cur ? cur.points[cur.points.length - 1] : undefined
        strokeRuns.push({ points: prev ? [prev, p] : [p], hit: h })
      } else cur.points.push(p)
    }
    runs.push(...strokeRuns)
  }
  return runs
}

// ───────────────────────── presets and drawing helpers ─────────────────────────

export const GRID_PRESETS: { id: string; label: string; grid: CanvasGrid }[] = [
  { id: 'sq3', label: '3 × 3 square', grid: { kind: 'square', rows: [3, 3, 3] } },
  { id: 'sq4', label: '4 × 4 square', grid: { kind: 'square', rows: [4, 4, 4, 4] } },
  { id: 'sq5', label: '5 × 5 square', grid: { kind: 'square', rows: [5, 5, 5, 5, 5] } },
  { id: 'dia3', label: 'Diamond 1-3-1', grid: { kind: 'square', rows: [1, 3, 1] } },
  { id: 'dia5', label: 'Diamond 1-3-5-3-1', grid: { kind: 'square', rows: [1, 3, 5, 3, 1] } },
  { id: 'dia7', label: 'Diamond 1-3-5-7-5-3-1', grid: { kind: 'square', rows: [1, 3, 5, 7, 5, 3, 1] } },
  { id: 'off', label: 'Staggered 3-2-3-2-3', grid: { kind: 'offset', rows: [3, 2, 3, 2, 3] } },
  { id: 'none', label: 'Blank canvas', grid: { kind: 'none', rows: [9, 9, 9, 9, 9, 9] } }
]

/** Diamond rows 1,3,...,2n-1,...,3,1. */
export function diamondRows(n: number): number[] {
  const k = Math.max(1, Math.min(8, Math.round(n)))
  const up = Array.from({ length: k }, (_, i) => 2 * i + 1)
  return [...up, ...up.slice(0, -1).reverse()]
}

/** `n` rows of `m` dots. */
export const squareRows = (n: number, m: number = n): number[] => Array.from({ length: Math.max(1, Math.min(MAX_GRID_ROWS, n)) }, () => Math.max(1, Math.min(MAX_DOTS_PER_ROW, m)))

/** The playback steps of a config: `steps` if given, else each reference stroke in turn. */
export function playbackSteps(cfg: Pick<CanvasConfig, 'steps' | 'reference'>): Stroke[][] {
  if (cfg.steps && cfg.steps.length) return cfg.steps
  return (cfg.reference ?? []).map((s) => [s])
}

export const flattenSteps = (steps: Stroke[][]): Stroke[] => steps.flat()

// ───────────────────────── validation ─────────────────────────

const TASKS: CanvasTask[] = ['trace', 'reproduce', 'complete', 'free']
const SNAPS: SnapMode[] = ['dots', 'between', 'free']
const SYMS: SymmetryKind[] = ['none', 'mirror-v', 'mirror-h', 'rot-2', 'rot-4']

function cleanStrokes(raw: unknown, grid: CanvasGrid, snap: SnapMode, where: string, issues: ValidationIssue[], tolerance = true): Stroke[] | null {
  if (!Array.isArray(raw)) {
    issues.push(err(where, 'must be a list of strokes'))
    return null
  }
  if (raw.length > MAX_STROKES) {
    issues.push(err(where, `has ${raw.length} strokes; the limit is ${MAX_STROKES}`))
    return null
  }
  const b = drawBounds(grid)
  const out: Stroke[] = []
  let total = 0
  let bad = false
  raw.forEach((s, i) => {
    const w = `${where}[${i}]`
    if (!isRec(s) || !Array.isArray(s.points)) {
      issues.push(err(w, 'a stroke needs "points": a list of [x, y] pairs'))
      bad = true
      return
    }
    if (s.points.length === 0 || s.points.length > MAX_POINTS_PER_STROKE) {
      issues.push(err(w, `a stroke needs 1 to ${MAX_POINTS_PER_STROKE} points`))
      bad = true
      return
    }
    const pts: Pt[] = []
    for (let j = 0; j < s.points.length; j++) {
      const p = s.points[j]
      const x = Array.isArray(p) ? finite(p[0]) : null
      const y = Array.isArray(p) ? finite(p[1]) : null
      if (x === null || y === null) {
        issues.push(err(`${w}.points[${j}]`, 'a point must be [x, y] with two numbers'))
        bad = true
        return
      }
      if (tolerance && (x < b.minX - 1e-9 || x > b.maxX + 1e-9 || y < b.minY - 1e-9 || y > b.maxY + 1e-9)) {
        issues.push(err(`${w}.points[${j}]`, `[${x}, ${y}] lies outside the drawing area (x ${b.minX} to ${b.maxX}, y ${b.minY} to ${b.maxY})`))
        bad = true
        return
      }
      pts.push([x, y])
    }
    total += pts.length
    const st: Stroke = { points: pts }
    if (s.closed === true) st.closed = true
    if (s.curve === true) st.curve = true
    out.push(st)
  })
  if (bad) return null
  if (total > MAX_TOTAL_POINTS) {
    issues.push(err(where, `has ${total} points in all; the limit is ${MAX_TOTAL_POINTS}`))
    return null
  }
  void snap
  return out
}

/** Validate and clean a canvas config (grid, task, strokes, steps, snap, symmetry, passScore). Never throws. */
export function validateCanvasConfig(config: unknown, where: string): { ok: CanvasConfig | null; issues: ValidationIssue[] } {
  const issues: ValidationIssue[] = []
  if (!isRec(config)) return { ok: null, issues: [err(where, 'canvas config must be an object with "grid" and "task"')] }
  // grid
  const g = config.grid
  if (!isRec(g)) return { ok: null, issues: [err(where, 'canvas config needs "grid": { "kind": "square" | "offset" | "none", "rows": [dots per row] }')] }
  const kind = g.kind === 'none' || g.kind === 'offset' || g.kind === 'square' ? g.kind : null
  if (!kind) return { ok: null, issues: [err(`${where}.grid.kind`, 'grid kind must be "square", "offset" or "none"')] }
  let rows: number[] = []
  if (g.rows !== undefined) {
    if (!Array.isArray(g.rows)) return { ok: null, issues: [err(`${where}.grid.rows`, 'rows must be a list of dot counts, e.g. [1, 3, 5, 3, 1]')] }
    for (const r of g.rows) {
      const n = finite(r)
      if (n === null || !Number.isInteger(n) || n < 1 || n > MAX_DOTS_PER_ROW) return { ok: null, issues: [err(`${where}.grid.rows`, `each row needs a whole number of dots from 1 to ${MAX_DOTS_PER_ROW}`)] }
      rows.push(n)
    }
    if (rows.length > MAX_GRID_ROWS) return { ok: null, issues: [err(`${where}.grid.rows`, `a grid has at most ${MAX_GRID_ROWS} rows`)] }
  }
  if (kind !== 'none' && rows.length === 0) return { ok: null, issues: [err(`${where}.grid.rows`, 'a dot grid needs at least one row of dots')] }
  if (kind === 'none' && rows.length === 0) rows = Array.from({ length: DEFAULT_NONE_ROWS }, () => DEFAULT_NONE_ROWS)
  if (kind === 'square' && rows.some((r) => (Math.max(...rows) - r) % 2 !== 0)) issues.push(warn(`${where}.grid.rows`, 'some rows are shifted by half a unit; use grid kind "offset" for a staggered grid'))
  const grid: CanvasGrid = { kind, rows }
  // task
  const task = TASKS.includes(config.task as CanvasTask) ? (config.task as CanvasTask) : null
  if (!task) return { ok: null, issues: [...issues, err(`${where}.task`, 'task must be "trace", "reproduce", "complete" or "free"')] }
  // snap
  let snap: SnapMode
  if (config.snap === undefined) snap = kind === 'none' ? 'free' : 'dots'
  else if (SNAPS.includes(config.snap as SnapMode)) snap = config.snap as SnapMode
  else return { ok: null, issues: [...issues, err(`${where}.snap`, 'snap must be "dots", "between" or "free"')] }
  if (kind === 'none' && snap !== 'free') {
    issues.push(warn(`${where}.snap`, 'a grid with no dots can only use free drawing; snap was set to "free"'))
    snap = 'free'
  }
  // symmetry
  let symmetry: SymmetryKind | undefined
  if (config.symmetry !== undefined && config.symmetry !== null) {
    if (!SYMS.includes(config.symmetry as SymmetryKind)) return { ok: null, issues: [...issues, err(`${where}.symmetry`, 'symmetry must be "none", "mirror-v", "mirror-h", "rot-2" or "rot-4"')] }
    symmetry = config.symmetry as SymmetryKind
    const e = gridExtent(grid)
    if (symmetry === 'rot-4' && e.w !== e.h) issues.push(warn(`${where}.symmetry`, 'a quarter-turn needs a grid as wide as it is tall'))
  }
  // passScore
  let passScore: number | undefined
  if (config.passScore !== undefined && config.passScore !== null) {
    const p = finite(config.passScore)
    if (p === null) issues.push(warn(`${where}.passScore`, `passScore is not a number; ${DEFAULT_PASS_SCORE} is used`))
    else {
      passScore = Math.max(0.3, Math.min(1, p))
      if (passScore !== p) issues.push(warn(`${where}.passScore`, `passScore ${p} was changed to ${passScore} (allowed range 0.3 to 1)`))
    }
  }
  const out: CanvasConfig = { grid, task, snap }
  if (symmetry && symmetry !== 'none') out.symmetry = symmetry
  else if (symmetry === 'none') out.symmetry = 'none'
  if (passScore !== undefined) out.passScore = passScore
  if (config.assist === true) out.assist = true
  // strokes
  let hasError = false
  const take = (key: 'reference' | 'given'): Stroke[] | undefined => {
    const raw = config[key]
    if (raw === undefined || raw === null) return undefined
    const s = cleanStrokes(raw, grid, snap, `${where}.${key}`, issues)
    if (s === null) hasError = true
    return s ?? undefined
  }
  const reference = take('reference')
  const given = take('given')
  let steps: Stroke[][] | undefined
  if (config.steps !== undefined && config.steps !== null) {
    if (!Array.isArray(config.steps)) {
      issues.push(err(`${where}.steps`, 'steps must be a list of steps, each a list of strokes'))
      hasError = true
    } else if (config.steps.length > MAX_STROKES) {
      issues.push(err(`${where}.steps`, `has more than ${MAX_STROKES} steps`))
      hasError = true
    } else {
      steps = []
      config.steps.forEach((st, i) => {
        const s = cleanStrokes(st, grid, snap, `${where}.steps[${i}]`, issues)
        if (s === null) hasError = true
        else steps!.push(s)
      })
    }
  }
  if (hasError) return { ok: null, issues }
  if (reference) out.reference = reference
  if (given) out.given = given
  if (steps) out.steps = steps
  // task rules
  if (task !== 'free' && (!reference || reference.length === 0)) issues.push(err(`${where}.reference`, `a "${task}" task needs a "reference": the strokes the learner should draw`))
  if (task === 'complete' && (!given || given.length === 0)) issues.push(err(`${where}.given`, 'a "complete" task needs "given": the strokes already drawn for the learner'))
  if (issues.some((i) => i.severity === 'error')) return { ok: null, issues }
  if (task === 'free' && reference && reference.length) issues.push(warn(`${where}.reference`, 'a "free" task is judged against the rubric; the reference is not used for scoring'))
  if (task !== 'free' && reference && reference.length) {
    if (reference.every((s) => s.points.length < 2) && !reference.some((s) => s.points.length > 1)) issues.push(warn(`${where}.reference`, 'every reference stroke is a single point'))
    if (snap !== 'free') {
      const bad = reference.reduce((n, s) => n + s.points.filter((p) => !onSnapPoints(grid, snap, p)).length, 0)
      if (bad > 0) issues.push(warn(`${where}.reference`, `${bad} reference ${bad === 1 ? 'point does' : 'points do'} not lie on a spot the "${snap}" snap can reach, so a learner cannot draw it exactly`))
    }
    if (steps && steps.length) {
      const fromSteps = rasterize(flattenSteps(steps), grid)
      const fromRef = rasterize(reference, grid)
      if (iou(fromSteps, fromRef) < 0.95) issues.push(warn(`${where}.steps`, 'the steps do not add up to the reference drawing'))
    }
    if (task === 'complete' && given && given.length) {
      const g0 = compareStrokes(grid, reference, given, { allowShift: false }).score
      if (g0 >= (passScore ?? DEFAULT_PASS_SCORE)) issues.push(warn(`${where}.given`, 'the given strokes alone already reach the pass mark, so there is nothing left to complete'))
    }
  }
  return { ok: out, issues }
}

// ───────────────────────── playback, keyboard cursor, self-test ─────────────────────────

/** The first `frac` (0..1) of a polyline's length, for animating a stroke being drawn. */
export function truncatePolyline(poly: Pt[], frac: number): Pt[] {
  if (poly.length < 2 || frac >= 1) return poly
  if (frac <= 0) return poly.length ? [poly[0]] : []
  let total = 0
  for (let i = 1; i < poly.length; i++) total += dist(poly[i - 1], poly[i])
  let left = total * frac
  const out: Pt[] = [poly[0]]
  for (let i = 1; i < poly.length; i++) {
    const d = dist(poly[i - 1], poly[i])
    if (d >= left) {
      const t = d === 0 ? 0 : left / d
      out.push([poly[i - 1][0] + (poly[i][0] - poly[i - 1][0]) * t, poly[i - 1][1] + (poly[i][1] - poly[i - 1][1]) * t])
      return out
    }
    left -= d
    out.push(poly[i])
  }
  return out
}

/** Seconds a playback step takes at 1x speed: longer strokes take longer. */
export function stepSeconds(step: Stroke[]): number {
  const longest = step.reduce((m, s) => Math.max(m, strokeLength(s)), 0)
  return Math.max(0.5, Math.min(3.5, longest * 0.28))
}

/** Every point the keyboard cursor can stand on: the dots ('dots'), the half-unit lattice near them ('between'), or a quarter-unit lattice ('free'). */
export function cursorPoints(grid: CanvasGrid | undefined, snap: SnapMode): Pt[] {
  const dots = gridDots(grid)
  if (snap === 'dots' && dots.length) return dots.map((d) => [d.x, d.y] as Pt)
  const e = gridExtent(grid)
  const step = snap === 'free' || dots.length === 0 ? 0.25 : 0.5
  const out: Pt[] = []
  for (let y = -1; y <= e.h + 1 + 1e-9; y += step) {
    for (let x = -1; x <= e.w + 1 + 1e-9; x += step) {
      const p: Pt = [x, y]
      if (snap === 'between' && dots.length && (nearestDot(dots, p)?.d ?? 9) > 0.75 + 1e-9) continue
      out.push(p)
    }
  }
  return out
}

/** The nearest cursor point in a direction (dx,dy are -1, 0 or 1). Returns `from` when nothing lies that way. */
export function stepCursor(points: Pt[], from: Pt, dx: number, dy: number): Pt {
  let best: Pt | null = null
  let bestScore = Infinity
  for (const p of points) {
    const vx = p[0] - from[0]
    const vy = p[1] - from[1]
    const along = vx * dx + vy * dy
    if (along <= 1e-9) continue
    const across = Math.abs(vx * dy - vy * dx)
    if (across > along * 1.01 + 1e-9) continue // within a 45 degree cone
    const score = along + across * 2
    if (score < bestScore) {
      best = p
      bestScore = score
    }
  }
  return best ?? from
}

export interface CanvasSelfTest { ok: boolean; selfScore: number; emptyScore: number; symmetry?: number; checks: { ok: boolean; text: string }[] }

/** The authoring check: the reference graded against itself must score >= 0.98, and an empty drawing must fail. */
export function selfTestCanvas(cfg: CanvasConfig): CanvasSelfTest {
  const checks: { ok: boolean; text: string }[] = []
  const reference = cfg.reference ?? []
  if (cfg.task === 'free') return { ok: true, selfScore: 1, emptyScore: 0, checks: [{ ok: true, text: 'A free drawing is judged against the rubric, so there is no pattern to test.' }] }
  if (reference.length === 0) return { ok: false, selfScore: 0, emptyScore: 0, checks: [{ ok: false, text: 'Draw the reference first.' }] }
  const pass = cfg.passScore ?? DEFAULT_PASS_SCORE
  const allowShift = cfg.snap === 'free'
  const effective = (learner: Stroke[]): Stroke[] => (cfg.task === 'complete' ? [...(cfg.given ?? []), ...learner] : learner)
  const self = compareStrokes(cfg.grid, reference, effective(reference), { allowShift }).score
  const emptyDrawn = effective([])
  const empty = emptyDrawn.length ? compareStrokes(cfg.grid, reference, emptyDrawn, { allowShift }).score : 0
  const ok1 = self >= 0.98
  const ok2 = empty < pass
  checks.push({ ok: ok1, text: ok1 ? `The reference scores ${Math.round(self * 100)}% against itself.` : `The reference scores only ${Math.round(self * 100)}% against itself (it should be 98% or more).` })
  checks.push({ ok: ok2, text: ok2 ? (cfg.task === 'complete' ? `The given part alone scores ${Math.round(empty * 100)}%, below the pass mark.` : 'An empty drawing fails, as it should.') : `The given part alone already scores ${Math.round(empty * 100)}%, which passes; give less.` })
  let symmetry: number | undefined
  if (cfg.symmetry && cfg.symmetry !== 'none') {
    symmetry = symmetryScore(cfg.grid, reference, cfg.symmetry)
    checks.push({ ok: symmetry >= 0.95, text: `The reference is ${Math.round(symmetry * 100)}% symmetric (${SYMMETRY_LABELS[cfg.symmetry].toLowerCase()}).` })
  }
  return { ok: ok1 && ok2, selfScore: self, emptyScore: empty, ...(symmetry !== undefined ? { symmetry } : {}), checks }
}

/** The first playback step the drawing does not cover yet (less than 60% of its cells), or null when all are drawn. */
export function nextHintStep(cfg: Pick<CanvasConfig, 'grid' | 'steps' | 'reference' | 'given'>, drawn: Stroke[]): { step: Stroke[]; index: number; total: number } | null {
  const steps = playbackSteps(cfg)
  if (steps.length === 0) return null
  const cov = rasterize([...(cfg.given ?? []), ...drawn], cfg.grid, 1)
  for (let index = 0; index < steps.length; index++) {
    const step = steps[index]
    const cells = rasterize(step, cfg.grid, 0)
    let total = 0
    let hit = 0
    for (let i = 0; i < cells.data.length; i++) {
      if (!cells.data[i]) continue
      total++
      if (cov.data[i]) hit++
    }
    if (total > 0 && hit / total < 0.6) return { step, index, total: steps.length }
  }
  return null
}

/** What the grader returns in `detail` for the result view. */
export interface CanvasDetail {
  task: CanvasTask
  score: number
  /** Share of the reference the drawing covers. */
  recall: number
  /** Share of the drawing that lies on the reference. */
  precision: number
  /** Translation (units) applied to the drawing before scoring. */
  shift: [number, number]
  passScore: number
  hints: string[]
  symmetry?: { kind: SymmetryKind; score: number }
  /** What the learner drew (not including the locked `given` strokes). */
  strokes: Stroke[]
}

const pct = (n: number): string => `${Math.round(n * 100)}%`

/** The feedback sentences for a comparison. Pure, so the browser preview says the same as the app. */
export function comparisonFeedback(c: CompareResult, passScore: number, sym?: { kind: SymmetryKind; score: number }): string {
  if (c.empty) return 'Nothing was drawn, so there is nothing to compare yet.'
  const pass = c.score >= passScore
  const lines: string[] = []
  lines.push(`${pass ? 'Matches the pattern' : 'Not matching the pattern yet'}: overlap ${pct(c.score)} (the pass mark is ${pct(passScore)}).`)
  lines.push(`Your drawing covers ${pct(c.recall)} of the pattern, and ${pct(c.precision)} of what you drew lies on it.`)
  for (const h of c.hints) lines.push(h)
  if (sym) lines.push(`Symmetry (${SYMMETRY_LABELS[sym.kind].toLowerCase()}): your drawing is ${pct(sym.score)} symmetric.${sym.score < 0.9 ? ' The two halves differ; compare them.' : ' The halves match.'}`)
  return lines.join('\n\n')
}

/** Grade a trace / reproduce / complete drawing: score, pass, feedback and the detail for the result view. */
export function gradeCanvasStrokes(cfg: CanvasConfig, drawn: Stroke[]): { score: number; pass: boolean; feedbackMd: string; detail: CanvasDetail } {
  const passScore = cfg.passScore ?? DEFAULT_PASS_SCORE
  const sym = cfg.symmetry && cfg.symmetry !== 'none' ? cfg.symmetry : null
  const task = cfg.task
  const strokes = compactStrokes(drawn)
  if (drawn.length === 0) {
    return { score: 0, pass: false, feedbackMd: 'Nothing was drawn, so there is nothing to compare yet.', detail: { task, score: 0, recall: 0, precision: 0, shift: [0, 0], passScore, hints: [], strokes: [] } }
  }
  const effective = task === 'complete' ? [...(cfg.given ?? []), ...drawn] : drawn
  const c = compareStrokes(cfg.grid, cfg.reference ?? [], effective, { allowShift: cfg.snap === 'free' })
  const symResult = sym ? { kind: sym, score: symmetryScore(cfg.grid, effective, sym) } : undefined
  const detail: CanvasDetail = { task, score: c.score, recall: c.recall, precision: c.precision, shift: c.shift, passScore, hints: c.hints, ...(symResult ? { symmetry: symResult } : {}), strokes }
  return { score: c.score, pass: c.score >= passScore, feedbackMd: comparisonFeedback(c, passScore, symResult), detail }
}

/** A lesson embed's config, validated: `task` defaults to trace and a config with only `steps` uses them as its reference. */
export function validateEmbedConfig(raw: unknown): { ok: CanvasConfig | null; issues: ValidationIssue[] } {
  if (!isRec(raw)) return { ok: null, issues: [err('embed', 'a drawing block needs a config with "grid" and "steps" (or "reference")')] }
  const steps = Array.isArray(raw.steps) ? (raw.steps as unknown[]).flatMap((s) => (Array.isArray(s) ? s : [])) : []
  return validateCanvasConfig({ task: 'trace', ...(raw.reference === undefined && steps.length ? { reference: steps } : {}), ...raw }, 'embed')
}
