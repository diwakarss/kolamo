// The interactive drawing surface: pen, eraser and pan on an SVG, pointer events for mouse, pen and touch, snapping,
// point thinning, mirror assist and a keyboard-only dot-to-dot mode.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { CanvasGrid, Stroke } from '../../../../shared/instruments'
import {
  cursorPoints, gridDots, relaxPoints, snapPoint, stepCursor, strokeLength, strokePolyline, symmetryCopies, thinPoints,
  type Pt, type SnapMode, type SymmetryKind
} from '../../../../shared/canvas'
import { BoardSvg, DEFAULT_WIDTH, boardStyle, fitView, type Layer, type View } from './Board'
import { newStrokeId, type DrawnStroke } from './history'

export type Tool = 'pen' | 'erase' | 'move'

const dist = (a: Pt, b: Pt): number => Math.hypot(a[0] - b[0], a[1] - b[1])
const same = (a: Pt, b: Pt): boolean => Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(a[1] - b[1]) < 1e-6
const r3 = (n: number): number => Math.round(n * 1000) / 1000

// ───────────────────────── zoom ─────────────────────────

export interface Zoom {
  view: View
  scale: number
  zoomIn(): void
  zoomOut(): void
  fit(): void
  zoomAt(factor: number, at?: Pt): void
  panBy(dx: number, dy: number): void
}

/** Zoom and pan state over the fitted view. scale 1 = the whole drawing area. */
export function useZoom(grid: CanvasGrid | undefined): Zoom {
  const base = useMemo(() => fitView(grid), [grid])
  const [st, setSt] = useState<{ scale: number; cx: number; cy: number }>({ scale: 1, cx: base.x + base.w / 2, cy: base.y + base.h / 2 })
  const clampState = useCallback((s: { scale: number; cx: number; cy: number }) => {
    const scale = Math.max(1, Math.min(6, s.scale))
    const w = base.w / scale
    const h = base.h / scale
    return { scale, cx: Math.max(base.x + w / 2, Math.min(base.x + base.w - w / 2, s.cx)), cy: Math.max(base.y + h / 2, Math.min(base.y + base.h - h / 2, s.cy)) }
  }, [base])
  useEffect(() => setSt({ scale: 1, cx: base.x + base.w / 2, cy: base.y + base.h / 2 }), [base])
  const view: View = { x: st.cx - base.w / st.scale / 2, y: st.cy - base.h / st.scale / 2, w: base.w / st.scale, h: base.h / st.scale }
  const zoomAt = useCallback((factor: number, at?: Pt) => setSt((s) => {
    const scale = Math.max(1, Math.min(6, s.scale * factor))
    if (!at) return clampState({ ...s, scale })
    // keep the point under the cursor fixed
    const k = s.scale / scale
    return clampState({ scale, cx: at[0] + (s.cx - at[0]) * k, cy: at[1] + (s.cy - at[1]) * k })
  }), [clampState])
  return {
    view,
    scale: st.scale,
    zoomIn: () => zoomAt(1.4),
    zoomOut: () => zoomAt(1 / 1.4),
    fit: () => setSt({ scale: 1, cx: base.x + base.w / 2, cy: base.y + base.h / 2 }),
    zoomAt,
    panBy: (dx, dy) => setSt((s) => clampState({ ...s, cx: s.cx + dx, cy: s.cy + dy }))
  }
}

// ───────────────────────── surface ─────────────────────────

export interface SurfaceProps {
  grid: CanvasGrid
  snap: SnapMode
  symmetry?: SymmetryKind
  /** Draw each stroke together with its mirror images (needs symmetry). */
  mirror?: boolean
  items: DrawnStroke[]
  onItems(next: DrawnStroke[]): void
  /** Locked strokes (the `given` part). */
  given?: Stroke[]
  /** Faint guide strokes (the pattern to trace). */
  reference?: Stroke[]
  /** Strokes shown as a hint, animated in. */
  ghost?: Stroke[]
  ghostKey?: string | number
  /** Highlight this group (the editor's selected step). */
  selectedGroup?: number | null
  tool: Tool
  /** Line width in grid units (display only). */
  width: number
  /** Snapped strokes are drawn as smooth curves through their points. */
  smooth?: boolean
  disabled?: boolean
  zoom: Zoom
  label: string
  maxVh?: number
  onStrokeAdded?(): void
}

/** Distance from p to a polyline. */
function distToPoly(p: Pt, poly: Pt[]): number {
  if (poly.length === 1) return dist(p, poly[0])
  let best = Infinity
  for (let i = 1; i < poly.length; i++) {
    const a = poly[i - 1]
    const b = poly[i]
    const vx = b[0] - a[0]
    const vy = b[1] - a[1]
    const l2 = vx * vx + vy * vy
    const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * vx + (p[1] - a[1]) * vy) / l2))
    best = Math.min(best, Math.hypot(p[0] - (a[0] + t * vx), p[1] - (a[1] + t * vy)))
  }
  return best
}

/** Remove points that lie on the straight line between their neighbours (a line dragged across several dots is one segment). */
function dropCollinear(p: Pt[]): Pt[] {
  const out: Pt[] = [p[0]]
  for (let i = 1; i < p.length - 1; i++) {
    const a = out[out.length - 1]
    const b = p[i]
    const c = p[i + 1]
    const cross = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])
    const dot = (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1])
    if (Math.abs(cross) < 1e-9 && dot > 0) continue
    out.push(b)
  }
  out.push(p[p.length - 1])
  return out
}

export function DrawingSurface(props: SurfaceProps): JSX.Element {
  const { grid, snap, symmetry, mirror, items, onItems, given, reference, ghost, ghostKey, selectedGroup, tool, width, smooth, disabled, zoom, label } = props
  const svgRef = useRef<SVGSVGElement>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  const liveRef = useRef<Pt[] | null>(null)
  const lastRaw = useRef<Pt | null>(null)
  const panRef = useRef<{ x: number; y: number } | null>(null)
  const [live, setLive] = useState<Pt[] | null>(null)
  const [hover, setHover] = useState<Pt | null>(null)
  const [erasing, setErasing] = useState<number | null>(null)
  const [focused, setFocused] = useState(false)
  const [kc, setKc] = useState<Pt | null>(null)
  const [kStroke, setKStroke] = useState<Pt[] | null>(null)
  const [note, setNote] = useState('')
  const itemsRef = useRef(items)
  itemsRef.current = items
  const dotsList = useMemo(() => gridDots(grid), [grid])
  const kPoints = useMemo(() => cursorPoints(grid, snap), [grid, snap])
  const snapped = snap !== 'free' && dotsList.length > 0
  const mirrorOn = !!mirror && !!symmetry && symmetry !== 'none'
  const inactive = !!disabled

  const toUnits = useCallback((e: { clientX: number; clientY: number }): Pt | null => {
    const svg = svgRef.current
    const m = svg?.getScreenCTM()
    if (!svg || !m) return null
    const pt = svg.createSVGPoint()
    pt.x = e.clientX
    pt.y = e.clientY
    const q = pt.matrixTransform(m.inverse())
    return [q.x, q.y]
  }, [])

  // Ctrl + wheel zooms around the pointer; plain wheel scrolls the page.
  useEffect(() => {
    const el = svgRef.current
    if (!el) return
    const on = (e: WheelEvent): void => {
      if (!(e.ctrlKey || e.metaKey)) return
      e.preventDefault()
      zoom.zoomAt(e.deltaY < 0 ? 1.15 : 1 / 1.15, toUnits(e) ?? undefined)
    }
    el.addEventListener('wheel', on, { passive: false })
    return () => el.removeEventListener('wheel', on)
  }, [zoom, toUnits])

  const polys = useMemo(() => items.map((it) => ({ id: it.id, g: it.g, poly: strokePolyline(it.stroke) })), [items])
  const nearestItem = useCallback((p: Pt): number | null => {
    let best: { id: number; d: number } | null = null
    for (const it of polys) {
      const d = distToPoly(p, it.poly)
      if (d <= Math.max(0.28, width * 1.6) && (!best || d < best.d)) best = { id: it.id, d }
    }
    return best ? best.id : null
  }, [polys, width])

  const commit = useCallback((stroke: Stroke): void => {
    const g = itemsRef.current.reduce((m, it) => Math.max(m, it.g), 0) + 1
    const added: DrawnStroke[] = [{ id: newStrokeId(), g, stroke }]
    if (mirrorOn) for (const copy of symmetryCopies(grid, symmetry as SymmetryKind, [stroke])) added.push({ id: newStrokeId(), g, stroke: copy[0] })
    onItems([...itemsRef.current, ...added])
    props.onStrokeAdded?.()
  }, [grid, symmetry, mirrorOn, onItems, props])

  /** Turn captured points into a stroke (or null when it is just a tap). */
  const finish = useCallback((pts: Pt[]): Stroke | null => {
    if (snapped) {
      let p = pts.filter((q, i) => i === 0 || !same(q, pts[i - 1]))
      if (p.length < 2) return null
      if (!smooth) p = dropCollinear(p)
      let closed = false
      if (p.length >= 3 && same(p[0], p[p.length - 1])) {
        closed = true
        p = p.slice(0, -1)
      }
      const s: Stroke = { points: p.map((q) => [r3(q[0]), r3(q[1])] as Pt) }
      if (closed) s.closed = true
      if (smooth) s.curve = true
      return s
    }
    const thin = thinPoints(relaxPoints(thinPoints(pts, 0.02), 2), 0.05)
    if (thin.length < 2) return null
    const s: Stroke = { points: thin.map((q) => [r3(q[0]), r3(q[1])] as Pt), curve: true }
    if (thin.length >= 8 && dist(thin[0], thin[thin.length - 1]) <= 0.3 && strokeLength({ points: thin }) > 1.2) s.closed = true
    if (strokeLength(s) < 0.12) return null
    return s
  }, [snapped, smooth])

  const addPoint = (p: Pt, radius = 0.3): void => {
    const cur = liveRef.current
    if (!cur) return
    if (!snapped) {
      const q = snapPoint(grid, 'free', p) as Pt
      if (cur.length === 0 || dist(cur[cur.length - 1], q) >= 0.025) cur.push(q)
      return
    }
    const from = lastRaw.current ?? p
    const steps = Math.max(1, Math.ceil(dist(from, p) / 0.1))
    for (let k = 1; k <= steps; k++) {
      const pt: Pt = [from[0] + ((p[0] - from[0]) * k) / steps, from[1] + ((p[1] - from[1]) * k) / steps]
      const q = snapPoint(grid, snap, pt, cur.length === 0 ? 0.5 : radius)
      if (q && (cur.length === 0 || !same(cur[cur.length - 1], q))) cur.push(q)
    }
    lastRaw.current = p
  }

  const onDown = (e: React.PointerEvent<SVGSVGElement>): void => {
    wrapRef.current?.focus({ preventScroll: true })
    if (inactive) return
    const p = toUnits(e)
    if (!p) return
    if (tool === 'move' || e.button === 1 || e.button === 2) {
      panRef.current = { x: e.clientX, y: e.clientY }
      e.currentTarget.setPointerCapture(e.pointerId)
      return
    }
    if (e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    if (tool === 'erase') {
      const id = nearestItem(p)
      if (id !== null) eraseId(id)
      setErasing(-1)
      return
    }
    liveRef.current = []
    lastRaw.current = p
    addPoint(p)
    setLive([...liveRef.current])
  }

  const eraseId = (id: number): void => {
    const it = itemsRef.current.find((x) => x.id === id)
    if (!it) return
    onItems(itemsRef.current.filter((x) => x.g !== it.g))
  }

  const onMove = (e: React.PointerEvent<SVGSVGElement>): void => {
    if (inactive) return
    if (panRef.current) {
      const m = svgRef.current?.getScreenCTM()
      if (m) zoom.panBy(-(e.clientX - panRef.current.x) / m.a, -(e.clientY - panRef.current.y) / m.d)
      panRef.current = { x: e.clientX, y: e.clientY }
      return
    }
    const p = toUnits(e)
    if (!p) return
    if (tool === 'erase') {
      const id = nearestItem(p)
      setErasing(id)
      if (e.buttons & 1 && id !== null) eraseId(id)
      return
    }
    if (tool === 'move') return
    if (liveRef.current) {
      const native = e.nativeEvent as PointerEvent
      const batch = typeof native.getCoalescedEvents === 'function' ? native.getCoalescedEvents() : []
      for (const ev of batch.length ? batch : [native]) {
        const q = toUnits(ev)
        if (q) addPoint(q)
      }
      setLive([...liveRef.current])
    }
    setHover(snapped ? snapPoint(grid, snap, p, 0.5) : null)
  }

  const onUp = (e: React.PointerEvent<SVGSVGElement>): void => {
    if (panRef.current) {
      panRef.current = null
      return
    }
    if (tool === 'erase') setErasing(null)
    const pts = liveRef.current
    liveRef.current = null
    lastRaw.current = null
    setLive(null)
    if (!pts || inactive) return
    const p = toUnits(e)
    if (p && pts.length) {
      liveRefAdd(pts, p)
    }
    const s = finish(pts)
    if (s) commit(s)
  }

  // the last pointer position counts too, for snapped strokes ending right on a dot
  const liveRefAdd = (pts: Pt[], p: Pt): void => {
    if (!snapped) return
    const q = snapPoint(grid, snap, p, 0.5)
    if (q && !same(pts[pts.length - 1], q)) pts.push(q)
  }

  // ───── keyboard: arrows move a cursor between snap points, Enter starts a stroke and adds points, Escape ends it ─────
  const dotName = (p: Pt): string => {
    const d = dotsList.find((q) => same([q.x, q.y], p))
    return d ? `dot in row ${d.row + 1}, position ${d.col + 1}` : `point ${p[0]}, ${p[1]}`
  }
  const finishKeyboard = (pts: Pt[] | null): void => {
    if (pts && pts.length > 1) {
      const s = finish(pts)
      if (s) commit(s)
      setNote(s ? 'Stroke finished.' : 'Stroke cancelled.')
    } else if (pts) setNote('Stroke cancelled.')
    setKStroke(null)
  }
  const onKey = (e: React.KeyboardEvent<HTMLDivElement>): void => {
    if (inactive || e.ctrlKey || e.metaKey || e.altKey) return
    const dirs: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
    if (dirs[e.key]) {
      e.preventDefault()
      const start: Pt = kc ?? kPoints.reduce((b, p) => (dist(p, [0, 0]) < dist(b, [0, 0]) ? p : b), kPoints[0] ?? [0, 0])
      const next = kc ? stepCursor(kPoints, start, dirs[e.key][0], dirs[e.key][1]) : start
      setKc(next)
      setNote(snap === 'dots' ? `Cursor on ${dotName(next)}.` : `Cursor at ${next[0]}, ${next[1]}.`)
      return
    }
    if (e.key === 'Enter' && tool === 'pen') {
      e.preventDefault()
      const at: Pt = kc ?? kPoints[0] ?? [0, 0]
      if (!kc) setKc(at)
      if (!kStroke) {
        setKStroke([at])
        setNote(`Started a stroke at ${dotName(at)}. Move with the arrow keys and press Enter to add a segment; Escape finishes.`)
      } else if (!same(kStroke[kStroke.length - 1], at)) {
        const next = [...kStroke, at]
        setKStroke(next)
        setNote(`Segment added to ${dotName(at)}.`)
      } else {
        finishKeyboard(kStroke)
      }
    } else if (e.key === 'Escape' && kStroke) {
      e.preventDefault()
      finishKeyboard(kStroke)
    } else if (e.key === 'Backspace' && kStroke) {
      e.preventDefault()
      const next = kStroke.slice(0, -1)
      setKStroke(next.length ? next : null)
      if (next.length) setKc(next[next.length - 1])
      setNote(next.length ? 'Last segment removed.' : 'Stroke cancelled.')
    }
  }

  // ───── layers ─────
  const w = width
  const ink = items.filter((it) => it.g !== selectedGroup)
  const sel = items.filter((it) => it.g === selectedGroup)
  const liveStroke: Stroke | null = live && live.length > 0 ? { points: live, curve: !snapped || !!smooth } : null
  const keyStroke: Stroke | null = kStroke && kStroke.length > 0 ? { points: kStroke, curve: !!smooth } : null
  const drawing = keyStroke ?? liveStroke
  const mirrored = mirrorOn && drawing ? symmetryCopies(grid, symmetry as SymmetryKind, [drawing]).map((c) => c[0]) : []
  const layers: Layer[] = []
  if (reference?.length) layers.push({ key: 'ref', kind: 'ref', strokes: reference, width: w })
  if (given?.length) layers.push({ key: 'given', kind: 'given', strokes: given, width: w })
  layers.push({ key: 'ink', kind: 'ink', strokes: ink.map((i) => i.stroke), width: w })
  if (sel.length) layers.push({ key: 'sel', kind: 'select', strokes: sel.map((i) => i.stroke), width: w })
  if (drawing) layers.push({ key: 'live', kind: 'ink', strokes: [drawing], width: w })
  if (mirrored.length) layers.push({ key: 'mirror', kind: 'mirror', strokes: mirrored, width: w })
  if (ghost?.length) layers.push({ key: `ghost-${ghostKey ?? 0}`, kind: 'ghost', strokes: ghost, width: w * 1.15 })

  const erasePoly = erasing !== null && erasing >= 0 ? polys.find((x) => x.id === erasing) : undefined
  const eraseGroup = erasePoly ? polys.filter((x) => x.g === erasePoly.g).map((x) => x.poly) : []
  if (eraseGroup.length) layers.push({ key: 'erase', kind: 'miss', polys: eraseGroup, width: w * 1.3 })

  const last = drawing?.points[drawing.points.length - 1]
  const overlay = (
    <g pointerEvents="none">
      {snapped && live && live.length > 0 && hover && last && !same(hover, last) && <line className="in-cv-rubber" x1={last[0]} y1={last[1]} x2={hover[0]} y2={hover[1]} />}
      {snapped && kStroke && kc && last && !same(kc, last) && <line className="in-cv-rubber" x1={last[0]} y1={last[1]} x2={kc[0]} y2={kc[1]} />}
      {hover && snapped && tool === 'pen' && !inactive && <circle className="in-cv-hover" cx={hover[0]} cy={hover[1]} r={snap === 'dots' ? 0.2 : 0.12} />}
      {focused && kc && !inactive && <circle className="in-cv-kcursor" cx={kc[0]} cy={kc[1]} r={0.22} />}
    </g>
  )

  const view = zoom.view
  const rootCursor = inactive ? 'default' : tool === 'move' ? (panRef.current ? 'grabbing' : 'grab') : tool === 'erase' ? 'pointer' : 'crosshair'
  const count = items.length
  return (
    <div
      ref={wrapRef}
      className={`in-cv-board${inactive ? ' is-disabled' : ''}${focused ? ' is-focused' : ''}`}
      style={boardStyle(fitView(grid), props.maxVh ?? 56)}
      tabIndex={0}
      role="group"
      aria-label={`${label}. Drawing area. Use the arrow keys to move between ${snap === 'dots' ? 'dots' : 'points'}, Enter to start and extend a stroke, Escape to finish it.`}
      onKeyDown={onKey}
      onFocus={() => setFocused(true)}
      onBlur={() => {
        setFocused(false)
        if (kStroke) finishKeyboard(kStroke)
      }}
    >
      <BoardSvg
        grid={grid}
        layers={layers}
        symmetry={symmetry}
        view={view}
        svgRef={svgRef}
        activeDot={hover && snap === 'dots' ? hover : null}
        overlay={overlay}
        label={`${label}: ${count} stroke${count === 1 ? '' : 's'} drawn`}
        style={{ cursor: rootCursor, touchAction: 'none' }}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onPointerLeave={() => setHover(null)}
        onContextMenu={(e) => e.preventDefault()}
      />
      <div className="in-cv-sr" aria-live="polite">{note}</div>
    </div>
  )
}

export { DEFAULT_WIDTH }
