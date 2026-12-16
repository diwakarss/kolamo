// Browser-preview pack for the practice-log instrument, with a few earlier entries (and generated photos) already in the log
// so the timeline, the score trend and the before/after view have something to show.
import type { Pack, PackItem, PracticeEntry } from '../../../../shared/pack'

const NOW = '2026-12-16T09:00:00.000Z'

const items: PackItem[] = [
  {
    id: 'crumb-photo', type: 'instrument', instrument: 'practice-log', title: 'Photograph the cut crumb', moduleId: 'judge', lessonId: 'crumb', difficulty: 'basic', tags: ['baking'],
    promptMd: 'Let your loaf cool completely, cut it in half and photograph the cut face. Write a line about the texture and what you would change.',
    config: { photo: 'required', guidanceMd: 'Photograph the **cut face** straight on, in daylight, with the crust edge in the frame. In your note, say how the crumb felt and tasted.' },
    rubric: [{ point: 'The crumb is open and fairly even, with no dense raw band', weight: 2 }, { point: 'The crust is evenly browned', weight: 1 }, { point: 'The note names one thing to change next time', weight: 1 }],
    modelAnswerMd: 'An open, springy crumb with no gummy streak, a golden crust, and one specific change (more time, less flour, a hotter oven).'
  },
  {
    id: 'rise-note', type: 'instrument', instrument: 'practice-log', title: 'Note on the rise', moduleId: 'judge', lessonId: 'crumb', difficulty: 'basic', tags: ['baking'],
    promptMd: 'Describe how your dough looked before the final bake. A photo helps but is not needed.',
    config: { photo: 'optional', guidanceMd: 'A side-on photo of the shaped loaf before baking shows the rise best.' },
    rubric: [{ point: 'The note says how much the dough grew', weight: 1 }, { point: 'The note says how the dough felt when poked', weight: 1 }]
  }
]

export const PRACTICE_LOG_MOCK_PACK: Pack = {
  manifest: {
    schema: 1, id: 'home-bakes', title: 'Home bakes log', subtitle: 'Photos and notes, judged against a rubric',
    description: 'A small pack that shows the practice log: photograph what you made, let the AI (or you) assess it, and watch your results over time.',
    goal: 'skill', origin: 'manual', capabilities: [], instruments: [{ id: 'practice-log', purpose: 'Record what you bake with a photo and a note.' }],
    accent: '#b45309', icon: 'Camera', createdAt: NOW, updatedAt: NOW, version: 1,
    modules: [{ id: 'judge', title: 'Judge your bake', summary: 'Look closely at what you made.', order: 1 }]
  },
  lessons: [{
    id: 'crumb', moduleId: 'judge', order: 1, title: 'Reading a crumb', minutes: 3, difficulty: 'basic', verified: true,
    bodyMd: 'The crumb is the inside of the loaf. A dense, tight crumb with a gummy band near the bottom usually means the dough needed more time to rise; very large tunnels usually mean uneven shaping.\n\nPhotograph the cut face in daylight so you can compare one bake with the next.',
    keyPoints: ['Judge the cut face, not the outside', 'Compare bakes with the same light and angle'], sources: []
  }],
  items, cheatsheet: [], customInstruments: []
}

// ───────── seed: earlier entries with generated photos ─────────

const rand = (seed: number): (() => number) => { let s = seed; return () => ((s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296) }

/** A small illustration of a cut loaf: an oval of crumb with holes. `open` (0..1) controls how many and how large the holes are. */
function loafSvg(seed: number, open: number, crust: string): string {
  const r = rand(seed)
  const holes: string[] = []
  const n = Math.round(14 + open * 46)
  for (let i = 0; i < n; i++) {
    const a = r() * Math.PI * 2, d = Math.sqrt(r()) * 0.8
    const x = 320 + Math.cos(a) * d * 210, y = 225 + Math.sin(a) * d * 130
    const rad = 3 + r() * (4 + open * 15)
    holes.push(`<ellipse cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" rx="${rad.toFixed(1)}" ry="${(rad * (0.6 + r() * 0.5)).toFixed(1)}" fill="#8a6a43" opacity="${(0.45 + r() * 0.35).toFixed(2)}"/>`)
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 480"><defs><linearGradient id="t" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#d9d2c7"/><stop offset="1" stop-color="#bfb6a8"/></linearGradient><radialGradient id="c" cx="0.5" cy="0.45" r="0.6"><stop offset="0" stop-color="#f2dfae"/><stop offset="1" stop-color="#e3c98a"/></radialGradient></defs><rect width="640" height="480" fill="url(#t)"/><ellipse cx="320" cy="238" rx="262" ry="170" fill="rgba(0,0,0,0.14)"/><ellipse cx="320" cy="225" rx="258" ry="166" fill="${crust}"/><ellipse cx="320" cy="225" rx="236" ry="146" fill="url(#c)"/>${holes.join('')}</svg>`
  return 'data:image/svg+xml;base64,' + btoa(svg)
}

const hex = (n: number): string => n.toString(16).padStart(2, '0').repeat(12).slice(0, 24)
const daysAgo = (d: number, h = 18): string => new Date(Date.parse(NOW) - d * 86_400_000 + (h - 9) * 3_600_000).toISOString()

const SEED_ROWS: { id: string; days: number; score: number; open: number; crust: string; notes: string; feedback: string }[] = [
  { id: 'a1', days: 41, score: 0.38, open: 0.05, crust: '#b98a4a', notes: 'First loaf. Dense, and the middle felt a bit gummy. I cut it while it was still warm.', feedback: 'You can see a tight crumb and a darker band near the bottom, which fits what you describe. **Next time:** let the dough rise until it has clearly grown, and let the loaf cool before cutting.' },
  { id: 'a2', days: 27, score: 0.56, open: 0.3, crust: '#a9763a', notes: 'Gave it 2 hours for the first rise. Better, still a bit tight on one side.', feedback: 'The crumb is more open than your first loaf, though one side looks tighter. The crust is evenly browned. **Next time:** shape with a little more tension so the rise is even.' },
  { id: 'a3', days: 13, score: 0.72, open: 0.6, crust: '#a06a2e', notes: 'Shaped tighter and waited until the poke test left a slow dent. Crumb was springy.', feedback: 'A clearly open and fairly even crumb with a few larger holes near the top. The crust is deep golden. Cannot tell from the photo how it tasted; your note says springy, which fits what is visible.' },
  { id: 'a4', days: 3, score: 0.88, open: 0.85, crust: '#9a6428', notes: 'Same recipe, slightly cooler kitchen. Even crumb, good oven spring. Next: try 72% water.', feedback: 'An open, even crumb with no dense band and a deep golden crust. Your note names a specific change to try. A very good result.' }
]

export const PRACTICE_LOG_MOCK_SEED: { packId: string; photos: Record<string, string>; entries: PracticeEntry[] } = {
  packId: 'home-bakes',
  photos: Object.fromEntries(SEED_ROWS.map((r, i) => [hex(i + 1).replace(/^(..)/, 'a$1').slice(0, 24), loafSvg(i + 7, r.open, r.crust)])),
  entries: SEED_ROWS.map((r, i) => ({ id: `seed-${r.id}`, itemId: 'crumb-photo', at: daysAgo(r.days), photoIds: [hex(i + 1).replace(/^(..)/, 'a$1').slice(0, 24)], notes: r.notes, score: r.score, feedbackMd: r.feedback }))
}
