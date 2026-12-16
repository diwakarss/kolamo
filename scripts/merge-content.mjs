// Merges content-build/part-a and part-b into resources/packs/ai-devtools-support/.
// Usage: node scripts/merge-content.mjs   (validation lives in test/study-core-merged-pack.test.ts)
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const load = (part, f) => JSON.parse(readFileSync(join(root, 'content-build', part, f), 'utf8'))
const outDir = join(root, 'resources', 'packs', 'ai-devtools-support')
mkdirSync(outDir, { recursive: true })

const parts = ['part-a', 'part-b']
const modules = parts.flatMap((p) => load(p, 'modules.json')).map((m, i) => ({ id: m.id, title: m.title, summary: m.summary, order: i + 1 }))
const moduleIds = new Set(modules.map((m) => m.id))
if (moduleIds.size !== modules.length) throw new Error('duplicate module ids across halves')

// lessons: keep module order, then the authored order inside each module, renumbered 1..n
const rawLessons = parts.flatMap((p) => load(p, 'lessons.json'))
const lessons = []
for (const m of modules) {
  rawLessons
    .filter((l) => l.moduleId === m.id)
    .sort((a, b) => a.order - b.order)
    .forEach((l, i) => lessons.push({ ...l, order: i + 1 }))
}
if (lessons.length !== rawLessons.length) throw new Error('some lessons reference an unknown module')

const items = parts.flatMap((p) => load(p, 'items.json'))
const cheatsheet = parts.flatMap((p) => load(p, 'cheatsheet.json'))

for (const [label, list] of [['lesson', lessons], ['item', items]]) {
  const seen = new Set()
  for (const x of list) {
    if (seen.has(x.id)) throw new Error(`duplicate ${label} id across halves: ${x.id}`)
    seen.add(x.id)
  }
}

const manifest = {
  schema: 1,
  id: 'ai-devtools-support',
  title: 'Supporting AI and developer tools',
  subtitle: 'Support lifecycle, AI workflows, RAG, inference, builds and failures',
  description:
    'Prepare to support customers who build with AI and developer tools: run the support lifecycle, work with RAG and inference stacks, and read build and runtime failures. Every lesson cites official documentation, and the practice mixes recall, scenarios, diagnosis of real-looking logs and mock-interview questions.',
  goal: 'interview',
  origin: 'builtin',
  capabilities: [],
  accent: '#0d9488',
  icon: 'Cpu',
  createdAt: '2026-12-16T00:00:00.000Z',
  updatedAt: '2026-12-16T00:00:00.000Z',
  version: 1,
  modules
}

const write = (f, v) => writeFileSync(join(outDir, f), JSON.stringify(v, null, 2) + '\n')
write('pack.json', manifest)
write('lessons.json', lessons)
write('items.json', items)
write('cheatsheet.json', cheatsheet)
console.log(`merged: ${modules.length} modules, ${lessons.length} lessons, ${items.length} items, ${cheatsheet.length} cheat entries -> ${outDir}`)
