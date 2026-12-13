import type { Dialect, GradeResult, QueryResult } from '../../shared/ipc'
import { EXERCISES } from '../corpus/exercises'
import { SCENARIOS } from '../corpus/scenarios'
import { activeDialect, runQuery } from '../db/registry'

const TOLERANCE = 0.005

export interface Comparison {
  pass: boolean
  message: string
}

const NUMERIC = /^-?\d+(\.\d+)?$/

function asNumber(v: unknown): number | null {
  if (typeof v === 'number') return v
  if (typeof v === 'boolean') return v ? 1 : 0
  if (typeof v === 'bigint') return Number(v)
  if (typeof v === 'string' && NUMERIC.test(v.trim())) return Number(v)
  return null
}

function cellEqual(a: unknown, b: unknown): boolean {
  if (a === null || a === undefined) return b === null || b === undefined
  if (b === null || b === undefined) return false
  const an = asNumber(a)
  const bn = asNumber(b)
  if (an !== null && bn !== null && (typeof a !== 'string' || typeof b !== 'string' || a !== b)) {
    return Math.abs(an - bn) <= TOLERANCE + 1e-9
  }
  return String(a).trim() === String(b).trim()
}

function rowEqual(a: unknown[], b: unknown[]): boolean {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) if (!cellEqual(a[i], b[i])) return false
  return true
}

function show(row: unknown[]): string {
  const s = JSON.stringify(row, (_k, v) => (typeof v === 'bigint' ? Number(v) : v))
  return s.length > 200 ? s.slice(0, 197) + '...' : s
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`
}

/** Pure comparison of two results: column count, row count, then row values (order only when orderMatters). */
export function compareResults(expected: QueryResult, actual: QueryResult, orderMatters: boolean): Comparison {
  if (actual.error) return { pass: false, message: `Your query failed: ${actual.error}` }
  if (expected.error) return { pass: false, message: `The reference solution failed on this engine: ${expected.error}` }

  const ec = expected.columns.length
  const ac = actual.columns.length
  if (ec !== ac) {
    return {
      pass: false,
      message: `Wrong number of columns: your query returns ${plural(ac, 'column')} (${actual.columns.join(', ') || 'none'}) but the expected result has ${ec} (${expected.columns.join(', ')}).`
    }
  }

  const er = expected.rows.length
  const ar = actual.rows.length
  if (er !== ar) {
    const hint = ar > er ? 'Check your WHERE / JOIN conditions, or whether you need DISTINCT or GROUP BY.' : 'A filter or INNER JOIN may be dropping rows.'
    return { pass: false, message: `Wrong number of rows: expected ${plural(er, 'row')} but your query returned ${ar}. ${hint}` }
  }

  let unordered = true
  const used = new Array<boolean>(ar).fill(false)
  let missing: unknown[] | null = null
  for (const row of expected.rows) {
    let found = -1
    for (let i = 0; i < ar; i++) {
      if (!used[i] && rowEqual(row, actual.rows[i])) {
        found = i
        break
      }
    }
    if (found === -1) {
      missing = row
      unordered = false
      break
    }
    used[found] = true
  }

  if (!unordered) {
    // report the first row-by-row difference when possible, which is the most useful clue
    let idx = 0
    for (; idx < er; idx++) if (!rowEqual(expected.rows[idx], actual.rows[idx])) break
    const detail = idx < er ? `First difference at row ${idx + 1}: expected ${show(expected.rows[idx])} but got ${show(actual.rows[idx])}.` : ''
    return {
      pass: false,
      message: `The values do not match. ${detail} No row in your result matches expected row ${show(missing ?? [])}.`.replace(/\s+/g, ' ')
    }
  }

  if (orderMatters) {
    for (let i = 0; i < er; i++) {
      if (!rowEqual(expected.rows[i], actual.rows[i])) {
        return {
          pass: false,
          message: `Right rows, wrong order: row ${i + 1} should be ${show(expected.rows[i])} but is ${show(actual.rows[i])}. Check your ORDER BY.`
        }
      }
    }
  }

  const lower = (cols: string[]): string => cols.map((c) => c.toLowerCase()).join('|')
  const note = lower(expected.columns) !== lower(actual.columns) ? ` (Note: expected column names were ${expected.columns.join(', ')}.)` : ''
  return { pass: true, message: `Correct! ${plural(ar, 'row')} match the expected result.${note}` }
}

// ---------------------------------------------------------------- statement validation

/** Removes comments and replaces string literal contents so keyword checks cannot be fooled. */
function stripForInspection(sql: string): string {
  let out = ''
  let i = 0
  while (i < sql.length) {
    const ch = sql[i]
    const next = sql[i + 1]
    if (ch === '-' && next === '-') {
      while (i < sql.length && sql[i] !== '\n') i++
    } else if (ch === '/' && next === '*') {
      i += 2
      while (i < sql.length && !(sql[i] === '*' && sql[i + 1] === '/')) i++
      i += 2
      out += ' '
    } else if (ch === "'") {
      i++
      while (i < sql.length) {
        if (sql[i] === "'" && sql[i + 1] === "'") i += 2
        else if (sql[i] === "'") break
        else i++
      }
      i++
      out += "''"
    } else {
      out += ch
      i++
    }
  }
  return out
}

/** Returns an explanation when the SQL is not gradable, or null when it is a single SELECT/WITH. */
export function checkGradable(sql: string): string | null {
  if (/^[ \t]*GO[ \t]*\r?$/im.test(sql)) return 'Grading runs a single query: remove the GO batch separator.'
  // T-SQL habit: a leading ';' before WITH is harmless, so allow it (and trailing ';').
  const code = stripForInspection(sql).trim().replace(/^;+\s*/, '').replace(/;+\s*$/, '').trim()
  if (code.length === 0) return 'Write a SELECT query first.'
  if (code.includes(';')) return 'Grading needs a single statement: remove the extra semicolon-separated statements.'
  if (!/^(select|with)\b/i.test(code)) return 'Only a single SELECT (or WITH ... SELECT) query can be graded.'
  if (/\b(insert|update|delete|merge|drop|alter|create|truncate|into|grant|exec|execute)\b/i.test(code))
    return 'Graded queries must only read data: remove INSERT/UPDATE/DELETE/DDL/INTO/EXEC keywords.'
  return null
}

function empty(dialect: Dialect, error?: string): QueryResult {
  return { columns: [], rows: [], rowCount: 0, durationMs: 0, dialect, error }
}

export async function grade(exerciseId: string, sql: string): Promise<GradeResult> {
  const dialect = activeDialect()
  const ex = [...EXERCISES, ...SCENARIOS].find((e) => e.id === exerciseId)
  if (!ex) {
    return { pass: false, message: `Unknown exercise "${exerciseId}".`, expected: empty(dialect), actual: empty(dialect) }
  }
  const problem = checkGradable(sql)
  if (problem) return { pass: false, message: problem, expected: empty(dialect), actual: empty(dialect) }

  const [expectedAll, actualAll] = await Promise.all([runQuery(ex.solution[dialect]), runQuery(sql)])
  const expected = expectedAll[0] ?? empty(dialect, 'Reference solution returned no result.')
  const actual = actualAll[0] ?? empty(dialect, 'Your query returned no result set.')
  const cmp = compareResults(expected, actual, ex.orderMatters)
  return { pass: cmp.pass, message: cmp.message, expected, actual }
}
