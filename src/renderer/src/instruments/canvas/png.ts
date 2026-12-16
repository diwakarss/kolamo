// Renders a drawing to a PNG data URL with the 2D canvas API (no SVG serialising, so no CSS variable problems).
import type { CanvasGrid, Stroke } from '../../../../shared/instruments'
import { gridDots, gridExtent, strokePolyline } from '../../../../shared/canvas'
import { MARGIN } from './Board'

/** Under 400 KB: tries 512 px, then smaller. Returns undefined when no canvas is available (tests). */
export function renderPng(grid: CanvasGrid | undefined, strokes: Stroke[], given: Stroke[] = [], size = 512): string | undefined {
  if (typeof document === 'undefined') return undefined
  const e = gridExtent(grid)
  const vw = e.w + 2 * MARGIN
  const vh = e.h + 2 * MARGIN
  for (const px of [size, 384, 256]) {
    const scale = px / Math.max(vw, vh)
    const c = document.createElement('canvas')
    c.width = Math.round(vw * scale)
    c.height = Math.round(vh * scale)
    const ctx = c.getContext('2d')
    if (!ctx) return undefined
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, c.width, c.height)
    const X = (x: number): number => (x + MARGIN) * scale
    const Y = (y: number): number => (y + MARGIN) * scale
    ctx.fillStyle = '#9aa1ae'
    for (const d of gridDots(grid)) {
      ctx.beginPath()
      ctx.arc(X(d.x), Y(d.y), 0.075 * scale, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    const draw = (list: Stroke[], colour: string): void => {
      ctx.strokeStyle = colour
      ctx.lineWidth = 0.1 * scale
      for (const s of list) {
        const poly = strokePolyline(s)
        if (poly.length === 0) continue
        ctx.beginPath()
        ctx.moveTo(X(poly[0][0]), Y(poly[0][1]))
        if (poly.length === 1) ctx.lineTo(X(poly[0][0]) + 0.01, Y(poly[0][1]))
        for (let i = 1; i < poly.length; i++) ctx.lineTo(X(poly[i][0]), Y(poly[i][1]))
        ctx.stroke()
      }
    }
    draw(given, '#6b7280')
    draw(strokes, '#111827')
    const url = c.toDataURL('image/png')
    if (url.length <= 540_000) return url
  }
  return undefined
}
