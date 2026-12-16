// OWNER: CORE. Adapts src/main/corpus/* into the builtin "sql-server" Pack. The corpus files are never modified.
import type { CheatEntry, Pack, PackItem, PackLesson, PackModule, SqlItem } from '../../shared/pack'
import { PACK_SCHEMA_VERSION } from '../../shared/pack'
import type { Exercise, Lesson } from '../../shared/ipc'
import { LESSONS } from '../corpus/lessons'
import { EXERCISES } from '../corpus/exercises'
import { SCENARIOS } from '../corpus/scenarios'
import { CHEATSHEET } from '../corpus/cheatsheet'

export const LEGACY_PACK_ID = 'sql-server'

/** Module summaries, keyed by module id (slug of the title after the leading number). */
const MODULE_SUMMARIES: Record<string, string> = {
  foundations: 'Servers, instances, keys, data types, NULL logic and the logical order a query runs in.',
  'selecting-and-filtering': 'SELECT, WHERE, NULL traps, ordering and limiting rows, and CASE expressions.',
  joins: 'Inner, left, full, cross and self joins, anti joins, filter placement and row fan-out.',
  aggregation: 'GROUP BY, HAVING, conditional aggregates and aggregating after a join.',
  'subqueries-and-ctes': 'Scalar, IN and EXISTS subqueries, correlated queries, CTEs and recursion.',
  'window-functions': 'Ranking, top-N per group, running totals, LAG/LEAD and de-duplication.',
  'modifying-data-safely': 'INSERT, UPDATE and DELETE with care, transactions, OUTPUT and MERGE.',
  'sql-server-specifics': 'T-SQL strings, dates, NULL and casting, temp tables, variables and procedures.',
  'performance-and-troubleshooting': 'Indexes, SARGability, plans and statistics, blocking, isolation and parameter sniffing.',
  'support-engineer-playbook': 'Reproduce, reconcile, find orphans and duplicates, ask what changed, fix safely, explain it.'
}

/** Exercise topic -> module id. Every topic used by the corpus must appear here (a test asserts it). */
export const TOPIC_TO_MODULE: Record<string, string> = {
  select: 'selecting-and-filtering',
  filter: 'selecting-and-filtering',
  case: 'selecting-and-filtering',
  joins: 'joins',
  aggregation: 'aggregation',
  subquery: 'subqueries-and-ctes',
  cte: 'subqueries-and-ctes',
  window: 'window-functions',
  // T-SQL flavoured topics: the lessons for dates, strings and NULL/casting live in "SQL Server specifics".
  dates: 'sql-server-specifics',
  strings: 'sql-server-specifics',
  null: 'sql-server-specifics',
  // Realistic support tickets.
  support: 'support-engineer-playbook'
}

/** First topic of each cheat-sheet group (the corpus has no section field; its source comments name the groups). */
const CHEAT_SECTION_STARTS: Record<string, string> = {
  'Limit rows': 'Row limiting and paging',
  'String concat': 'Strings',
  'Null replacement': 'Nulls',
  'Current date/time': 'Dates',
  Cast: 'Casting',
  'Auto number column': 'Types, identity, booleans',
  'Quote identifiers': 'Identifiers',
  'Temp table': 'Temp tables, variables, control flow',
  'Update with join': 'Data changes',
  Transaction: 'Transactions and errors',
  'List tables': 'Metadata',
  'Find blocking': 'Troubleshooting'
}

function leadingNumber(m: string): number {
  const n = /^\s*(\d+)\./.exec(m)
  return n ? Number(n[1]) : 999
}
function moduleTitle(m: string): string {
  return m.replace(/^\s*\d+\.\s*/, '').trim()
}
function slug(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
}

const clean = (s: string): string =>
  s.replace(/\*\*(.+?)\*\*/g, '$1').replace(/`/g, '').replace(/\s+/g, ' ').replace(/^[-*]\s+|^\d+[.)]\s+/, '').trim()

/** 3-5 takeaways: the first bullet lines of the body, topped up with leading sentences of paragraphs. */
export function deriveKeyPoints(body: string): string[] {
  const lines = body.split('\n')
  const out: string[] = []
  let inCode = false
  const cut = (s: string): string => (s.length > 170 ? `${s.slice(0, 167).trimEnd()}...` : s)
  for (const raw of lines) {
    if (/^```/.test(raw.trim())) inCode = !inCode
    if (inCode) continue
    if (/^\s*(?:[-*]|\d+[.)])\s+\S/.test(raw)) {
      const t = clean(raw)
      if (t.length >= 12) out.push(cut(t))
    }
    if (out.length >= 5) return out
  }
  if (out.length < 3) {
    inCode = false
    for (const raw of lines) {
      const line = raw.trim()
      if (/^```/.test(line)) inCode = !inCode
      if (inCode || !line || /^[|#>-]/.test(line) || /^\d+[.)]\s/.test(line)) continue
      const first = clean(line).split(/(?<=[.!?])\s+/)[0]
      if (first && first.length >= 20 && !out.includes(cut(first))) out.push(cut(first))
      if (out.length >= 3) break
    }
  }
  return out.slice(0, 5)
}

function adaptLesson(l: Lesson, moduleId: string, order: number): PackLesson {
  const words = (l.bodyMd.match(/\S+/g) ?? []).length
  const lesson: PackLesson = {
    id: l.id,
    moduleId,
    order,
    title: l.title,
    minutes: Math.max(2, Math.ceil(words / 200)),
    difficulty: l.level,
    bodyMd: l.bodyMd,
    keyPoints: deriveKeyPoints(l.bodyMd),
    sources: [],
    verified: true
  }
  if (l.examples?.length) lesson.sqlExamples = l.examples.map((e) => ({ ...e }))
  if (l.diagram) lesson.legacyDiagram = l.diagram
  return lesson
}

function adaptExercise(e: Exercise): SqlItem {
  const moduleId = TOPIC_TO_MODULE[e.topic]
  if (!moduleId) throw new Error(`Legacy exercise ${e.id} has unmapped topic "${e.topic}"`)
  return {
    id: e.id,
    moduleId,
    difficulty: e.level,
    tags: [e.topic, e.kind],
    title: e.title,
    type: 'sql',
    kind: e.kind,
    promptMd: e.promptMd,
    hint: e.hint,
    solution: { pglite: e.solution.pglite, mssql: e.solution.mssql },
    orderMatters: e.orderMatters,
    explainMd: e.explainMd
  }
}

let cached: Pack | null = null

/** The built-in SQL Server pack, adapted from the legacy corpus. Returns a fresh deep copy each call. */
export function buildLegacySqlPack(): Pack {
  if (!cached) cached = build()
  return structuredClone(cached)
}
export const buildSqlServerPack = buildLegacySqlPack

function build(): Pack {
  // modules, in order of their leading number
  const byTitle = new Map<string, { id: string; order: number }>()
  for (const l of LESSONS) {
    if (!byTitle.has(l.module)) byTitle.set(l.module, { id: slug(moduleTitle(l.module)), order: leadingNumber(l.module) })
  }
  const modules: PackModule[] = [...byTitle.entries()]
    .sort((a, b) => a[1].order - b[1].order)
    .map(([title, v], i) => ({ id: v.id, title: moduleTitle(title), summary: MODULE_SUMMARIES[v.id] ?? '', order: i + 1 }))

  const lessons: PackLesson[] = []
  for (const m of modules) {
    const own = LESSONS.filter((l) => byTitle.get(l.module)!.id === m.id).sort((a, b) => a.order - b.order)
    own.forEach((l, i) => lessons.push(adaptLesson(l, m.id, i + 1)))
  }

  const items: PackItem[] = [...EXERCISES, ...SCENARIOS].map(adaptExercise)

  let section = 'Row limiting and paging'
  const cheatsheet: CheatEntry[] = CHEATSHEET.map((r) => {
    section = CHEAT_SECTION_STARTS[r.topic] ?? section
    const meaningMd = [
      '| T-SQL | PostgreSQL |',
      '|---|---|',
      `| \`${r.tsql.replace(/\|/g, '\\|')}\` | \`${r.postgres.replace(/\|/g, '\\|')}\` |`,
      ...(r.note ? ['', r.note] : [])
    ].join('\n')
    return { section, term: r.topic, meaningMd, example: r.tsql }
  })

  return {
    manifest: {
      schema: PACK_SCHEMA_VERSION,
      id: LEGACY_PACK_ID,
      title: 'SQL Server for support engineers',
      subtitle: 'T-SQL and PostgreSQL side by side, with a built-in query sandbox',
      description:
        'Learn to read, write and troubleshoot SQL the way a second-line support engineer needs it: joins, aggregation, windows, safe data changes and realistic ERP tickets. Practice runs against a local sandbox.',
      goal: 'skill',
      origin: 'builtin',
      capabilities: ['sql'],
      instruments: [],
      accent: '#3b82f6',
      icon: 'Database',
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
      version: 1,
      modules
    },
    lessons,
    items,
    cheatsheet,
    customInstruments: []
  }
}
