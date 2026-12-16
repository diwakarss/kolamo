// Builds resources/packs/kolam-first-patterns/ and verifies every pattern in it.
//   node scripts/build-kolam-pack.mjs            write the pack files and print the verification report
//   node scripts/build-kolam-pack.mjs --check    verify only (exit 1 on a problem; used by test/kolam-pack.test.ts too)
//
// Every design is defined here as exact coordinates and is checked by program (see verifyDesign / verifyItem):
//   - every point lies on a dot, or on the half-unit lattice within 0.75 of a dot (midpoints, half steps outside the grid);
//   - straight designs use dots only;
//   - a design with a symmetry scores >= 0.95 against its own mirror or turn, and designs without one are not claimed symmetric;
//   - a "loop" design encloses every dot of its grid;
//   - the stroke order (steps) adds up to the reference;
//   - the reference passes its own item and an empty drawing fails; for "complete" items the given part alone must not pass;
//   - a deterministic wobbly copy of the reference passes (so a careful freehand drawing is accepted).
// Run with Node 22 (it loads the TypeScript source of src/shared/canvas.ts directly).
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  compareStrokes, enclosedDots, gradeCanvasStrokes, gridDots, onSnapPoints, passScoreOf, selfTestCanvas, strokePolyline, symmetryScore, transformPoint, validateCanvasConfig, visitedDots
} from '../src/shared/canvas.ts'
import { CHEATSHEET, KNOWLEDGE_ITEMS, LESSONS, MODULES, PRACTICE_LOG_ITEMS, SOURCES } from './kolam-pack-content.mjs'

const here = dirname(fileURLToPath(import.meta.url))
export const PACK_DIR = join(here, '..', 'resources', 'packs', 'kolam-first-patterns')
const STAMP = '2026-12-16T00:00:00.000Z'

// ───────────────────────── designs ─────────────────────────

const L = (...p) => ({ points: p }) // straight open line through the points [x, y]
const P = (...p) => ({ points: p, closed: true }) // closed straight polygon
const C = (...p) => ({ points: p, closed: true, curve: true }) // closed smooth curve through the points
const seg = (a, b) => [L(a, b)]

const G3 = { kind: 'square', rows: [3, 3, 3] }
const G4 = { kind: 'square', rows: [4, 4, 4, 4] }
const G2 = { kind: 'square', rows: [2, 2] }
const D3 = { kind: 'square', rows: [1, 3, 1] }
const D5 = { kind: 'square', rows: [1, 3, 5, 3, 1] }
const ROW3 = { kind: 'square', rows: [3] }

/** A loop around one dot: four points half a step above, right, below and left of it. */
const loopAround = (x, y) => [C([x, y - 0.5], [x + 0.5, y], [x, y + 0.5], [x - 0.5, y])]

/**
 * The pinwheel: one arm (a corner dot, along the edge to the middle dot, then diagonally to the next middle dot) rotated by
 * quarter turns about the centre of the grid. The four arms make a central diamond with a flag on each corner, all turning the
 * same way, and nothing runs through the centre dot.
 */
const arm = [[0, 0], [1, 0], [2, 1]]
const pinwheelSteps = [0, 1, 2, 3].map((q) => [L(...arm.map((p) => transformPoint(G3, 'rot-4', p, q)))])

/**
 * id, grid, steps (strokes in drawing order, each step an array of strokes), symmetry (what the design really has, or undefined),
 * loops (true = must enclose every dot), dotsOnly (true = every point is a dot).
 */
export const DESIGNS = {
  'square-frame': { grid: G3, dotsOnly: true, symmetry: 'rot-4', steps: [seg([0, 0], [2, 0]), seg([2, 0], [2, 2]), seg([2, 2], [0, 2]), seg([0, 2], [0, 0])].flat().map((s) => [s]) },
  'diamond-3': { grid: G3, dotsOnly: true, symmetry: 'rot-4', steps: [seg([1, 0], [2, 1]), seg([2, 1], [1, 2]), seg([1, 2], [0, 1]), seg([0, 1], [1, 0])].flat().map((s) => [s]) },
  envelope: {
    grid: G3, dotsOnly: true, symmetry: 'rot-4',
    steps: [seg([0, 0], [2, 0]), seg([2, 0], [2, 2]), seg([2, 2], [0, 2]), seg([0, 2], [0, 0]), seg([1, 0], [2, 1]), seg([2, 1], [1, 2]), seg([1, 2], [0, 1]), seg([0, 1], [1, 0])].flat().map((s) => [s])
  },
  'cross-x': { grid: G3, dotsOnly: true, symmetry: 'rot-4', steps: [[L([0, 0], [2, 2])], [L([2, 0], [0, 2])]] },
  'star-8': { grid: G3, dotsOnly: true, symmetry: 'rot-4', steps: [[L([1, 0], [1, 2])], [L([0, 1], [2, 1])], [L([0, 0], [2, 2])], [L([2, 0], [0, 2])]] },
  'nested-squares': { grid: G4, dotsOnly: true, symmetry: 'rot-4', steps: [[P([0, 0], [3, 0], [3, 3], [0, 3])], [P([1, 1], [2, 1], [2, 2], [1, 2])]] },
  zigzag: { grid: G4, dotsOnly: true, symmetry: 'rot-2', steps: [[L([0, 3], [1, 0])], [L([1, 0], [2, 3])], [L([2, 3], [3, 0])]] },
  'diamond-outline': {
    grid: D5, dotsOnly: true, symmetry: 'rot-4',
    steps: [[P([2, 0], [3, 1], [4, 2], [3, 3], [2, 4], [1, 3], [0, 2], [1, 1])], [P([2, 1], [3, 2], [2, 3], [1, 2])]]
  },
  'diamond-halves': { grid: D5, dotsOnly: true, symmetry: 'mirror-v', steps: [[L([2, 0], [1, 1], [0, 2], [1, 3], [2, 4])], [L([2, 0], [3, 1], [4, 2], [3, 3], [2, 4])]] },
  'ring-plus': { grid: D3, loops: true, symmetry: 'rot-4', steps: [[C([1, -0.5], [2.5, 1], [1, 2.5], [-0.5, 1])]] },
  'pill-row': { grid: ROW3, loops: true, symmetry: 'mirror-v', steps: [[C([0, -0.5], [1, -0.5], [2, -0.5], [2.5, 0], [2, 0.5], [1, 0.5], [0, 0.5], [-0.5, 0])]] },
  'four-loops': { grid: G2, loops: true, symmetry: 'rot-4', steps: [loopAround(0, 0), loopAround(1, 0), loopAround(1, 1), loopAround(0, 1)] },
  'ring-3x3': { grid: G3, loops: true, symmetry: 'rot-4', steps: [[C([0.5, -0.5], [1.5, -0.5], [2.5, 0.5], [2.5, 1.5], [1.5, 2.5], [0.5, 2.5], [-0.5, 1.5], [-0.5, 0.5])]] },
  'ring-diamond-5': { grid: D5, loops: true, symmetry: 'rot-4', steps: [[C([2, -0.5], [4.5, 2], [2, 4.5], [-0.5, 2])]] },
  tent: { grid: G3, dotsOnly: true, symmetry: 'mirror-v', steps: [[L([0, 2], [1, 0])], [L([1, 0], [2, 2])], [L([2, 2], [0, 2])]] },
  pinwheel: { grid: G3, dotsOnly: true, symmetry: 'rot-4', steps: pinwheelSteps },
  arch: { grid: G4, dotsOnly: true, symmetry: 'mirror-v', steps: [[L([0, 3], [0, 1], [1, 0])], [L([1, 0], [2, 0])], [L([2, 0], [3, 1], [3, 3])]] },
  hourglass: { grid: G3, dotsOnly: true, symmetry: 'rot-2', steps: [[L([0, 0], [2, 0])], [L([2, 0], [0, 2])], [L([0, 2], [2, 2])], [L([2, 2], [0, 0])]] },
  chevrons: { grid: G3, dotsOnly: true, symmetry: 'mirror-h', steps: [[L([0, 0], [1, 1], [2, 0])], [L([0, 2], [1, 1], [2, 2])]] }
}

export const designReference = (d) => d.steps.flat()

// ───────────────────────── items ─────────────────────────
// task, snap, given (indexes of steps that are given strokes), symmetry (checked), assist, passScore.

const LINES = (id, design, task, over = {}) => ({ id, design, task, snap: 'dots', ...over })

export const CANVAS_ITEMS = [
  // Dots and lines
  { ...LINES('dl-square-frame', 'square-frame', 'trace'), moduleId: 'dots-and-lines', lessonId: 'straight-lines', difficulty: 'basic', title: 'Trace the square frame', promptMd: 'Trace the **square frame**: join the four corner dots of the 3 by 3 grid with straight lines. Drag from dot to dot.' },
  { ...LINES('dl-diamond', 'diamond-3', 'trace'), moduleId: 'dots-and-lines', lessonId: 'straight-lines', difficulty: 'basic', title: 'Trace the diamond', promptMd: 'Trace the **diamond**: join the middle dot of each side to the next, all the way round.' },
  { ...LINES('dl-envelope-reproduce', 'envelope', 'reproduce'), moduleId: 'dots-and-lines', lessonId: 'straight-lines', difficulty: 'basic', title: 'Draw the envelope from memory', promptMd: 'Draw the **envelope** from the lesson: the square frame with the diamond inside it. The pattern is not shown; use **Show next stroke** if you get stuck.' },
  { ...LINES('dl-cross-x', 'cross-x', 'trace'), moduleId: 'dots-and-lines', lessonId: 'straight-lines', difficulty: 'basic', title: 'Trace the cross', promptMd: 'Trace the two diagonal lines that cross at the centre dot.' },
  { ...LINES('dl-star-complete', 'star-8', 'complete', { given: [0, 1] }), moduleId: 'dots-and-lines', lessonId: 'nested-shapes', difficulty: 'basic', title: 'Complete the eight-spoke star', promptMd: 'The vertical and horizontal lines are drawn and locked. Add the **two diagonals** to finish the eight-spoke star.' },
  { ...LINES('dl-nested-squares', 'nested-squares', 'reproduce'), moduleId: 'dots-and-lines', lessonId: 'nested-shapes', difficulty: 'intermediate', title: 'Draw the nested squares', promptMd: 'On the 4 by 4 grid draw a **square round the outside** and a **small square** joining the four middle dots.' },
  { ...LINES('dl-zigzag', 'zigzag', 'reproduce'), moduleId: 'dots-and-lines', lessonId: 'nested-shapes', difficulty: 'intermediate', title: 'Draw the zigzag', promptMd: 'Draw the zigzag: from the bottom-left dot up to the second dot of the top row, down to the third dot of the bottom row, and up to the top-right dot.' },
  { ...LINES('dl-diamond-outline-complete', 'diamond-outline', 'complete', { given: [0] }), moduleId: 'dots-and-lines', lessonId: 'nested-shapes', difficulty: 'intermediate', title: 'Add the inner diamond', promptMd: 'The big diamond is locked. Draw the **inner diamond** that joins the four dots next to the centre dot.' },
  // Loops around dots
  { id: 'lp-ring-plus', design: 'ring-plus', task: 'trace', snap: 'free', moduleId: 'loops-around-dots', lessonId: 'one-loop-many-dots', difficulty: 'intermediate', title: 'Trace a ring round five dots', promptMd: 'Trace the **ring** that goes round all five dots. Draw it freehand in one movement; bring the end back to the start.' },
  { id: 'lp-pill-row', design: 'pill-row', task: 'trace', snap: 'free', moduleId: 'loops-around-dots', lessonId: 'one-loop-many-dots', difficulty: 'intermediate', title: 'Trace a loop round a row', promptMd: 'Trace the **pill-shaped loop** round the three dots.' },
  { id: 'lp-four-loops-reproduce', design: 'four-loops', task: 'reproduce', snap: 'between', moduleId: 'loops-around-dots', lessonId: 'going-around-a-dot', difficulty: 'intermediate', title: 'One loop round each of four dots', promptMd: 'Draw **a small loop round each of the four dots**. Choose "snap to the points between" and tap the points half a step above, right, below and left of a dot; the smooth-curve button rounds the corners.' },
  { id: 'lp-four-loops-complete', design: 'four-loops', task: 'complete', snap: 'between', given: [0, 1], moduleId: 'loops-around-dots', lessonId: 'going-around-a-dot', difficulty: 'intermediate', title: 'Finish the four loops', promptMd: 'Two loops are drawn and locked. Add **loops round the other two dots**.' },
  { id: 'lp-ring-3x3', design: 'ring-3x3', task: 'trace', snap: 'free', moduleId: 'loops-around-dots', lessonId: 'one-loop-many-dots', difficulty: 'intermediate', title: 'Trace a ring round nine dots', promptMd: 'Trace the rounded ring that encloses **all nine dots**.' },
  { id: 'lp-ring-diamond', design: 'ring-diamond-5', task: 'reproduce', snap: 'free', passScore: 0.6, moduleId: 'loops-around-dots', lessonId: 'one-loop-many-dots', difficulty: 'advanced', title: 'A ring round the whole diamond', promptMd: 'Draw one closed line that goes round **all 13 dots** of the diamond without touching the outer dots. The feedback tells you how many dots are left outside.' },
  // Symmetry
  { id: 'sy-tent', design: 'tent', task: 'trace', snap: 'dots', symmetry: 'mirror-v', moduleId: 'symmetry', lessonId: 'mirror-and-turn', difficulty: 'basic', title: 'Trace the tent', promptMd: 'Trace the **tent**: a triangle with its point at the top. The left and right halves should match.' },
  { id: 'sy-pinwheel', design: 'pinwheel', task: 'reproduce', snap: 'dots', symmetry: 'rot-4', moduleId: 'symmetry', lessonId: 'mirror-and-turn', difficulty: 'intermediate', title: 'Draw the pinwheel', promptMd: 'Draw the **pinwheel**: four identical arms, one starting at each corner dot. Each arm runs along the edge to the middle dot of that side, then diagonally to the middle dot of the next side. Together they make a diamond with a flag on each corner, all turning the same way.' },
  { id: 'sy-pinwheel-complete', design: 'pinwheel', task: 'complete', snap: 'dots', symmetry: 'rot-4', given: [0, 1], moduleId: 'symmetry', lessonId: 'mirror-and-turn', difficulty: 'intermediate', title: 'Turn the pinwheel', promptMd: 'Two arms of the pinwheel are drawn and locked. Add the **other two arms**: turn the two you can see by a half-turn about the centre dot.' },
  { id: 'sy-arch-assist', design: 'arch', task: 'reproduce', snap: 'dots', symmetry: 'mirror-v', assist: true, moduleId: 'symmetry', lessonId: 'mirror-and-turn', difficulty: 'intermediate', title: 'Draw the arch, with the mirror aid', promptMd: 'Draw the **arch**. This exercise allows the **mirror my strokes** switch (in the toolbar): draw the left side and let the app draw the right side.' },
  { id: 'sy-hourglass', design: 'hourglass', task: 'reproduce', snap: 'dots', symmetry: 'rot-2', moduleId: 'symmetry', lessonId: 'mirror-and-turn', difficulty: 'intermediate', title: 'Draw the hourglass', promptMd: 'Draw the **hourglass**: the top side, the diagonal down to the bottom-left, the bottom side, and the diagonal back up to the start. It looks the same after a half-turn.' },
  { id: 'sy-diamond-halves', design: 'diamond-halves', task: 'complete', snap: 'dots', symmetry: 'mirror-v', given: [0], moduleId: 'symmetry', lessonId: 'mirror-and-turn', difficulty: 'advanced', title: 'Mirror the left half', promptMd: 'The **left half** of a diamond is drawn and locked. Draw the **right half** so that the two sides mirror each other.' }
]

// ───────────────────────── building the config of an item ─────────────────────────

export function canvasConfig(spec) {
  const d = DESIGNS[spec.design]
  const reference = designReference(d)
  const cfg = { grid: d.grid, task: spec.task, snap: spec.snap, reference, steps: d.steps }
  if (spec.given) cfg.given = spec.given.flatMap((i) => d.steps[i])
  if (spec.symmetry) cfg.symmetry = spec.symmetry
  if (spec.assist) cfg.assist = true
  if (spec.passScore) cfg.passScore = spec.passScore
  return cfg
}

/** What a learner who draws the part that is not given submits. */
export function learnerStrokes(spec) {
  const d = DESIGNS[spec.design]
  const given = new Set((spec.given ?? []).map((i) => JSON.stringify(d.steps[i])))
  return d.steps.filter((s) => !given.has(JSON.stringify(s))).flat()
}

// ───────────────────────── verification ─────────────────────────

let seed = 11
const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296
function wobble(strokes, sd) {
  const gauss = () => { let u = 0; for (let i = 0; i < 6; i++) u += rnd(); return (u - 3) / Math.sqrt(0.5) }
  return strokes.map((st) => {
    const poly = strokePolyline(st)
    const dense = []
    for (let i = 1; i < poly.length; i++) {
      const n = Math.max(1, Math.ceil(Math.hypot(poly[i][0] - poly[i - 1][0], poly[i][1] - poly[i - 1][1]) / 0.05))
      for (let k = 0; k < n; k++) dense.push([poly[i - 1][0] + ((poly[i][0] - poly[i - 1][0]) * k) / n, poly[i - 1][1] + ((poly[i][1] - poly[i - 1][1]) * k) / n])
    }
    let ox = 0
    let oy = 0
    return { points: dense.map((p) => { ox = ox * 0.95 + gauss() * sd * 0.3; oy = oy * 0.95 + gauss() * sd * 0.3; return [p[0] + ox, p[1] + oy] }), curve: true }
  })
}

/** Checks one design. Returns { problems: string[], facts: string[] }. */
export function verifyDesign(id, d) {
  const problems = []
  const facts = []
  const ref = designReference(d)
  const total = gridDots(d.grid).length
  for (const [si, step] of d.steps.entries()) {
    for (const [ki, s] of step.entries()) {
      for (const p of s.points) {
        if (d.dotsOnly && !onSnapPoints(d.grid, 'dots', p)) problems.push(`${id}: step ${si + 1} stroke ${ki + 1} point [${p}] is not a dot`)
        if (!onSnapPoints(d.grid, 'between', p)) problems.push(`${id}: step ${si + 1} stroke ${ki + 1} point [${p}] is not a dot, midpoint or half step near a dot`)
      }
    }
  }
  const v = validateCanvasConfig({ grid: d.grid, task: 'reproduce', snap: d.dotsOnly ? 'dots' : 'between', reference: ref, steps: d.steps, symmetry: d.symmetry }, id)
  for (const i of v.issues) if (i.severity === 'error' || /steps do not add up|cannot draw it exactly/.test(i.message)) problems.push(`${id}: ${i.message}`)
  if (d.symmetry) {
    const s = symmetryScore(d.grid, ref, d.symmetry)
    facts.push(`${d.symmetry} ${(s * 100).toFixed(1)}%`)
    if (s < 0.95) problems.push(`${id}: claims ${d.symmetry} but scores only ${(s * 100).toFixed(1)}%`)
  }
  if (d.loops) {
    const enc = enclosedDots(d.grid, ref).length
    facts.push(`encloses ${enc}/${total} dots`)
    if (enc !== total) problems.push(`${id}: loop design encloses only ${enc} of ${total} dots`)
  } else {
    const vis = visitedDots(d.grid, ref).length
    facts.push(`touches ${vis}/${total} dots`)
  }
  return { problems, facts }
}

/** Checks one canvas item: its config validates, the reference passes, an empty drawing fails, the given part alone does not pass. */
export function verifyItem(spec) {
  const problems = []
  const cfg = canvasConfig(spec)
  const v = validateCanvasConfig(cfg, spec.id)
  if (!v.ok) return { problems: [`${spec.id}: config invalid: ${v.issues.map((i) => i.message).join('; ')}`], facts: [] }
  for (const i of v.issues) if (i.severity === 'warning') problems.push(`${spec.id}: warning: ${i.message}`)
  const mine = learnerStrokes(spec)
  const pass = gradeCanvasStrokes(v.ok, mine)
  const empty = gradeCanvasStrokes(v.ok, [])
  const facts = [`reference ${(pass.score * 100).toFixed(0)}%`]
  if (!pass.pass || pass.score < 0.98) problems.push(`${spec.id}: the reference scores ${(pass.score * 100).toFixed(1)}% against itself`)
  if (empty.pass || empty.score !== 0) problems.push(`${spec.id}: an empty drawing does not fail`)
  if (spec.task === 'complete') {
    const alone = compareStrokes(cfg.grid, cfg.reference, cfg.given, { allowShift: false }).score
    facts.push(`given alone ${(alone * 100).toFixed(0)}%`)
    if (alone >= passScoreOf(cfg) - 0.08) problems.push(`${spec.id}: the given part alone scores ${(alone * 100).toFixed(0)}%, too close to the pass mark`)
  }
  if (spec.task !== 'complete') {
    // a careful freehand copy passes, a different design fails
    const w = gradeCanvasStrokes(v.ok, wobble(mine, 0.04))
    facts.push(`wobbly copy ${(w.score * 100).toFixed(0)}%`)
    if (!w.pass) problems.push(`${spec.id}: a wobbly copy (about 0.04 unit) scores ${(w.score * 100).toFixed(0)}% and fails`)
    const other = Object.entries(DESIGNS).find(([k, d]) => k !== spec.design && d.grid.rows.join() === DESIGNS[spec.design].grid.rows.join() && JSON.stringify(d.grid) === JSON.stringify(DESIGNS[spec.design].grid))
    if (other) {
      const o = gradeCanvasStrokes(v.ok, designReference(other[1]))
      facts.push(`vs ${other[0]} ${(o.score * 100).toFixed(0)}%`)
      if (o.pass && other[0] !== spec.design && o.score >= 0.95) problems.push(`${spec.id}: design ${other[0]} also passes this item`)
    }
  }
  const st = selfTestCanvas(v.ok)
  if (!st.ok) problems.push(`${spec.id}: self-test failed: ${st.checks.filter((c) => !c.ok).map((c) => c.text).join(' ')}`)
  return { problems, facts }
}

// ───────────────────────── the pack ─────────────────────────

function playBlock(designId, caption) {
  const d = DESIGNS[designId]
  if (!d) throw new Error(`lesson refers to unknown design "${designId}"`)
  const config = { grid: d.grid, steps: d.steps, ...(d.symmetry ? { symmetry: d.symmetry } : {}) }
  const cap = caption ?? CAPTIONS[designId] ?? designId
  return '```instrument\n' + JSON.stringify({ instrument: 'canvas', caption: cap, config }) + '\n```'
}

const CAPTIONS = {
  'diamond-3': 'A diamond joining the middle dots of the four sides.',
  'diamond-outline': 'The diamond grid, with an outer and an inner diamond.',
  'square-frame': 'The square frame, one side at a time.',
  envelope: 'The envelope: a square frame with a diamond inside.',
  zigzag: 'A zigzag: one line that turns at dots.',
  'four-loops': 'Four small loops, one round each dot.',
  'ring-plus': 'A ring round five dots.',
  'ring-3x3': 'A ring round nine dots.',
  tent: 'The tent: the left and right halves mirror each other.',
  pinwheel: 'The pinwheel: one arm turned by a quarter-turn three times.',
  hourglass: 'The hourglass: it looks the same after a half-turn.',
  arch: 'The arch: draw the left side and the right side mirrors it.'
}

export function buildPack() {
  const instruments = [
    { id: 'canvas', purpose: 'Draw patterns on a dot grid: stroke-by-stroke playback in lessons, then trace, reproduce and complete exercises scored by how much of the pattern you drew and how much of your drawing is on it, with a separate symmetry measure.' },
    { id: 'practice-log', purpose: 'Draw on paper or another real surface and record it with a note and an optional photo, judged against a short rubric.' }
  ]
  const manifest = {
    schema: 1,
    id: 'kolam-first-patterns',
    title: 'Kolam: first patterns',
    subtitle: 'A starter pack of simple geometric patterns on dot grids',
    description:
      'A starter pack, not a course in traditional kolam. It uses dot grids to practise joining dots with straight lines, going around dots with loops, and making patterns symmetric, with stroke-by-stroke playback and drawing exercises that are scored by how closely your lines follow the pattern. Every pattern is a simple geometric design whose coordinates were checked by program. The pack was not written by a kolam practitioner and its lessons are marked unverified; traditional designs should be added by someone who knows them, using the pack editor\'s draw-to-author feature.',
    goal: 'skill',
    origin: 'builtin',
    capabilities: [],
    instruments,
    accent: '#c2410c',
    icon: 'PenTool',
    createdAt: STAMP,
    updatedAt: STAMP,
    version: 1,
    modules: MODULES
  }
  const lessons = LESSONS.map((l, i) => ({
    id: l.id,
    moduleId: l.moduleId,
    order: i + 1,
    title: l.title,
    minutes: l.minutes,
    difficulty: l.difficulty,
    bodyMd: l.bodyMd.replace(/\{\{play:([a-z0-9-]+)\}\}/g, (_, id) => playBlock(id)),
    keyPoints: l.keyPoints,
    sources: l.sources.map((k) => SOURCES[k]),
    verified: false
  }))
  const canvasItems = CANVAS_ITEMS.map((s) => ({
    id: s.id,
    type: 'instrument',
    instrument: 'canvas',
    moduleId: s.moduleId,
    lessonId: s.lessonId,
    difficulty: s.difficulty,
    tags: ['kolam', 'canvas', s.task],
    title: s.title,
    promptMd: s.promptMd,
    config: canvasConfig(s)
  }))
  const logItems = PRACTICE_LOG_ITEMS.map((p) => ({ ...p, type: 'instrument', instrument: 'practice-log' }))
  const items = [...KNOWLEDGE_ITEMS, ...canvasItems, ...logItems]
  return { manifest, lessons, items, cheatsheet: CHEATSHEET, customInstruments: [] }
}

/** Every problem found in the designs and the items. Empty when the pack is sound. */
export function verifyAll() {
  const problems = []
  const report = []
  for (const [id, d] of Object.entries(DESIGNS)) {
    const r = verifyDesign(id, d)
    problems.push(...r.problems)
    report.push(`design ${id}: ${r.facts.join(', ')}`)
  }
  const ids = new Set()
  for (const s of CANVAS_ITEMS) {
    if (ids.has(s.id)) problems.push(`duplicate item id ${s.id}`)
    ids.add(s.id)
    if (!DESIGNS[s.design]) {
      problems.push(`${s.id}: unknown design ${s.design}`)
      continue
    }
    const r = verifyItem(s)
    problems.push(...r.problems)
    report.push(`item ${s.id} (${s.task}): ${r.facts.join(', ')}`)
  }
  for (const l of LESSONS) for (const m of l.bodyMd.matchAll(/\{\{play:([a-z0-9-]+)\}\}/g)) if (!DESIGNS[m[1]]) problems.push(`lesson ${l.id}: unknown design ${m[1]}`)
  return { problems, report }
}

export function writePack(dir = PACK_DIR) {
  const pack = buildPack()
  mkdirSync(dir, { recursive: true })
  const w = (f, v) => writeFileSync(join(dir, f), JSON.stringify(v, null, 2) + '\n')
  w('pack.json', pack.manifest)
  w('lessons.json', pack.lessons)
  w('items.json', pack.items)
  w('cheatsheet.json', pack.cheatsheet)
  return pack
}

// CLI
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { problems, report } = verifyAll()
  console.log(report.join('\n'))
  if (problems.length) {
    console.error('\nProblems:\n' + problems.map((p) => '  - ' + p).join('\n'))
    process.exit(1)
  }
  if (!process.argv.includes('--check')) {
    const pack = writePack()
    console.log(`\nWrote ${PACK_DIR}: ${pack.lessons.length} lessons, ${pack.items.length} items (${CANVAS_ITEMS.length} canvas), ${pack.cheatsheet.length} reference entries.`)
  } else console.log('\nAll patterns verified.')
}
