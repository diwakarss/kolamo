// Re-measures canvas scoring with simulated freehand input (Node 22; loads src/shared/canvas.ts directly).
//   node scripts/measure-canvas-scores.mjs
// For each built-in Kolam item it draws the reference with a correlated hand drift, corner cutting, white jitter and a
// start offset, at several "hand" sizes, and prints the pass rate and score range per snap mode. A "wrong" row draws
// another design on the same grid; it must never pass.
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gradeCanvasStrokes, passScoreOf, snapPoint, strokePolyline, validateCanvasConfig } from '../src/shared/canvas.ts'

const here = dirname(fileURLToPath(import.meta.url))
const items = JSON.parse(readFileSync(join(here, '..', 'resources', 'packs', 'kolam-first-patterns', 'items.json'), 'utf8')).filter((i) => i.type === 'instrument' && i.instrument === 'canvas' && i.config.task !== 'free')

function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296) }
function gauss(r) { let u = 0; for (let i = 0; i < 6; i++) u += r(); return (u - 3) / Math.sqrt(0.5) }

/** A hand: AR(1) drift (sd `drift` units, memory about 0.5 unit), white jitter, corner cutting and a start offset. */
function hand(strokes, { drift, jitter = 0.015, cut = 0.12, offset = 0 }, seed) {
  const r = rng(seed)
  const ox = (r() * 2 - 1) * offset, oy = (r() * 2 - 1) * offset
  return strokes.map((st) => {
    const poly = strokePolyline(st)
    const dense = []
    for (let i = 1; i < poly.length; i++) {
      const n = Math.max(1, Math.ceil(Math.hypot(poly[i][0] - poly[i - 1][0], poly[i][1] - poly[i - 1][1]) / 0.04))
      for (let k = 0; k < n; k++) dense.push([poly[i - 1][0] + ((poly[i][0] - poly[i - 1][0]) * k) / n, poly[i - 1][1] + ((poly[i][1] - poly[i - 1][1]) * k) / n])
    }
    if (poly.length) dense.push(poly[poly.length - 1])
    const w = Math.max(1, Math.round(cut / 0.04))
    const cutp = dense.map((_, i) => { let x = 0, y = 0, c = 0; for (let k = -w; k <= w; k++) { const q = dense[Math.min(dense.length - 1, Math.max(0, i + k))]; x += q[0]; y += q[1]; c++ } return [x / c, y / c] })
    let dx = 0, dy = 0
    const a = 0.92, s = drift * Math.sqrt(1 - a * a)
    return { points: cutp.map((p) => { dx = dx * a + gauss(r) * s; dy = dy * a + gauss(r) * s; return [p[0] + dx + ox + gauss(r) * jitter, p[1] + dy + oy + gauss(r) * jitter] }), curve: true }
  })
}

/**
 * With snapping the learner picks lattice points, so pen drift does not matter; what goes wrong is a slip to a neighbouring
 * point. Each vertex moves one lattice step (0.5 unit between dots, 1 unit on dots) with probability `slip`.
 */
function slipped(strokes, snap, slip, seed) {
  const r = rng(seed)
  const step = snap === 'dots' ? 1 : 0.5
  return strokes.map((st) => ({ ...st, points: st.points.map((p) => (r() < slip ? (r() < 0.5 ? [p[0] + (r() < 0.5 ? -step : step), p[1]] : [p[0], p[1] + (r() < 0.5 ? -step : step)]) : p)) }))
}

const HANDS = [['steady', { drift: 0.04, offset: 0.05, slip: 0 }], ['careful', { drift: 0.07, offset: 0.1, slip: 0.02 }], ['ordinary', { drift: 0.1, offset: 0.15, slip: 0.06 }], ['sloppy', { drift: 0.16, offset: 0.25, slip: 0.12 }], ['wild', { drift: 0.28, offset: 0.4, slip: 0.25 }]]
const draw = (cfg, ref, h, seed) => (cfg.snap === 'free' ? hand(ref, h, seed) : slipped(ref, cfg.snap, h.slip, seed))
const SEEDS = Array.from({ length: 40 }, (_, i) => i + 1)
const bySnap = {}
for (const it of items) {
  const v = validateCanvasConfig(it.config, it.id)
  if (!v.ok) continue
  const cfg = v.ok
  const ref = cfg.task === 'complete' ? cfg.reference.filter((s) => !(cfg.given ?? []).some((g) => JSON.stringify(g) === JSON.stringify(s))) : cfg.reference
  for (const [name, h] of HANDS) {
    let pass = 0, lo = 1, hi = 0
    for (const sd of SEEDS) {
      const drawn = draw(cfg, ref, h, sd * 7 + name.length)
      const g = gradeCanvasStrokes(cfg, drawn)
      if (g.pass) pass++
      lo = Math.min(lo, g.score); hi = Math.max(hi, g.score)
    }
    const key = `${cfg.snap} (pass ${passScoreOf(cfg)})`
    const row = (bySnap[key] ??= {})
    const a = (row[name] ??= { pass: 0, n: 0, lo: 1, hi: 0 })
    a.pass += pass; a.n += SEEDS.length; a.lo = Math.min(a.lo, lo); a.hi = Math.max(a.hi, hi)
  }
}
// Wrong answers: another design on the same grid, and the first half of the right one.
const wrong = {}
for (const it of items) {
  const cfg = validateCanvasConfig(it.config, it.id).ok
  if (!cfg || cfg.task === 'complete') continue
  const key = `${cfg.snap} (pass ${passScoreOf(cfg)})`
  const w = (wrong[key] ??= { n: 0, pass: 0, max: 0 })
  for (const other of items) {
    const oc = validateCanvasConfig(other.config, other.id).ok
    if (!oc || oc === cfg || oc.task === 'complete' || JSON.stringify(oc.grid) !== JSON.stringify(cfg.grid) || JSON.stringify(oc.reference) === JSON.stringify(cfg.reference)) continue
    const g = gradeCanvasStrokes(cfg, oc.reference)
    w.n++; if (g.pass) w.pass++; w.max = Math.max(w.max, g.score)
  }
  const half = cfg.reference.slice(0, Math.max(1, Math.floor(cfg.reference.length / 2)))
  if (cfg.reference.length > 1) { const g = gradeCanvasStrokes(cfg, half); w.n++; if (g.pass) w.pass++; w.max = Math.max(w.max, g.score) }
}
for (const [k, w] of Object.entries(wrong)) console.log(`WRONG ${k}: ${w.pass} of ${w.n} wrong or half drawings passed, best ${(w.max * 100).toFixed(0)}%`)
for (const [k, row] of Object.entries(bySnap)) {
  console.log(k)
  for (const [name] of HANDS) { const a = row[name]; if (a) console.log(`  ${name.padEnd(9)} pass ${String(Math.round((a.pass / a.n) * 100)).padStart(3)}%   score ${(a.lo * 100).toFixed(0)}-${(a.hi * 100).toFixed(0)}%   (${a.n} runs)`) }
}
if (process.argv.includes('--items')) {
  for (const it of items) {
    const cfg = validateCanvasConfig(it.config, it.id).ok
    if (!cfg || cfg.task === 'complete') continue
    const out = HANDS.map(([name, h]) => {
      let p = 0
      for (const sd of SEEDS) { const d = draw(cfg, cfg.reference, h, sd * 7 + name.length); if (gradeCanvasStrokes(cfg, d).pass) p++ }
      return `${name} ${Math.round((p / SEEDS.length) * 100)}%`
    })
    console.log(it.id.padEnd(30), cfg.snap.padEnd(7), out.join('  '))
  }
}
