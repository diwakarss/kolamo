// Static SVG rendering of a canvas drawing: dots, symmetry guides, layers of strokes. No interaction; the drawing
// surface, the result view, the lesson playback and the editor preview all build on it.
import type { CSSProperties, ReactNode, Ref, SVGProps } from 'react'
import type { CanvasGrid, Stroke } from '../../../../shared/instruments'
import { gridDots, gridExtent, pathData, strokePath, type Pt, type SymmetryKind } from '../../../../shared/canvas'

export type LayerKind = 'ink' | 'given' | 'ref' | 'match' | 'miss' | 'extra' | 'ghost' | 'mirror' | 'select' | 'preview' | 'trace'

/** A group of strokes drawn in one style. `polys` are ready-made polylines (colour-coded runs). */
export interface Layer { key: string; kind: LayerKind; strokes?: Stroke[]; polys?: Pt[][]; width?: number }

export const MARGIN = 0.9
export const DEFAULT_WIDTH = 0.08

export interface View { x: number; y: number; w: number; h: number }

/** The viewBox that shows the whole drawing area. */
export function fitView(grid: CanvasGrid | undefined): View {
  const e = gridExtent(grid)
  return { x: -MARGIN, y: -MARGIN, w: e.w + 2 * MARGIN, h: e.h + 2 * MARGIN }
}

export function StrokeLayer({ layer }: { layer: Layer }): JSX.Element {
  const w = layer.width ?? DEFAULT_WIDTH
  const wide = layer.kind === 'ref' ? Math.max(w * 2.6, 0.26) : w
  return (
    <g className={`in-cv-l in-cv-l-${layer.kind}`} strokeWidth={wide}>
      {layer.strokes?.map((s, i) => <path key={`s${i}`} d={strokePath(s)} pathLength={1} />)}
      {layer.polys?.map((p, i) => <path key={`p${i}`} d={pathData(p)} pathLength={1} />)}
    </g>
  )
}

export function Guides({ grid, symmetry }: { grid: CanvasGrid | undefined; symmetry?: SymmetryKind }): JSX.Element | null {
  if (!symmetry || symmetry === 'none') return null
  const e = gridExtent(grid)
  const cx = e.w / 2
  const cy = e.h / 2
  const pad = MARGIN * 0.7
  return (
    <g className="in-cv-guide" aria-hidden="true">
      {symmetry === 'mirror-v' && <line x1={cx} x2={cx} y1={-pad} y2={e.h + pad} />}
      {symmetry === 'mirror-h' && <line y1={cy} y2={cy} x1={-pad} x2={e.w + pad} />}
      {(symmetry === 'rot-2' || symmetry === 'rot-4') && <circle cx={cx} cy={cy} r={symmetry === 'rot-4' ? 0.34 : 0.26} />}
    </g>
  )
}

export function Dots({ grid, active }: { grid: CanvasGrid | undefined; active?: Pt | null }): JSX.Element | null {
  const dots = gridDots(grid)
  if (dots.length === 0) return null
  return (
    <g aria-hidden="true">
      {dots.map((d) => (
        <circle key={`${d.row}-${d.col}`} className={`in-cv-dot${active && Math.abs(active[0] - d.x) < 1e-6 && Math.abs(active[1] - d.y) < 1e-6 ? ' is-active' : ''}`} cx={d.x} cy={d.y} r={0.075} />
      ))}
    </g>
  )
}

export function BlankArea({ grid }: { grid: CanvasGrid | undefined }): JSX.Element | null {
  if (grid?.kind !== 'none') return null
  const e = gridExtent(grid)
  return (
    <g aria-hidden="true">
      <rect className="in-cv-paper" x={-MARGIN + 0.1} y={-MARGIN + 0.1} width={e.w + 2 * MARGIN - 0.2} height={e.h + 2 * MARGIN - 0.2} rx={0.25} />
    </g>
  )
}

export interface BoardSvgProps extends Omit<SVGProps<SVGSVGElement>, 'ref'> {
  grid: CanvasGrid | undefined
  layers: Layer[]
  symmetry?: SymmetryKind
  view?: View
  svgRef?: Ref<SVGSVGElement>
  activeDot?: Pt | null
  /** Drawn on top of everything (cursors, rubber bands, hit areas). */
  overlay?: ReactNode
  label: string
}

/** The board as an `<svg>`. Reference and given layers sit under the dots; the rest over them, in the order given. */
export function BoardSvg({ grid, layers, symmetry, view, svgRef, activeDot, overlay, label, className, ...rest }: BoardSvgProps): JSX.Element {
  const v = view ?? fitView(grid)
  return (
    <svg ref={svgRef} className={`in-cv-svg${className ? ' ' + className : ''}`} viewBox={`${v.x} ${v.y} ${v.w} ${v.h}`} role="img" aria-label={label} {...rest}>
      <BlankArea grid={grid} />
      <Guides grid={grid} symmetry={symmetry} />
      {layers.filter((l) => l.kind === 'ref' || l.kind === 'given').map((l) => <StrokeLayer key={l.key} layer={l} />)}
      <Dots grid={grid} active={activeDot} />
      {layers.filter((l) => l.kind !== 'ref' && l.kind !== 'given').map((l) => <StrokeLayer key={l.key} layer={l} />)}
      {overlay}
    </svg>
  )
}

/** Aspect-ratio box that keeps the board from growing taller than the screen. */
export function boardStyle(view: View, maxVh = 56): CSSProperties {
  const ratio = view.w / view.h
  // at most about 84 px per grid unit, so a small grid does not become a huge board
  return { aspectRatio: `${view.w} / ${view.h}`, maxWidth: `min(100%, ${(maxVh * ratio).toFixed(2)}vh, ${Math.round(view.w * 84)}px)` }
}

export type { Stroke }
