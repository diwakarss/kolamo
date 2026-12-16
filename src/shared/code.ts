// Pure code of the `code` instrument, shared by the main-process grader, the renderer (runner, editor, embed), the browser
// mock and the tests. No imports from main or renderer, no DOM, no Node.
//
// TRUST MODEL (read this before changing anything): the learner's code runs in the RENDERER (a Web Worker for JavaScript,
// Pyodide in a Web Worker for Python), never in the main process and never with Node access. The renderer then sends
// `{ source, results }` and main computes the score. Main cannot re-run the code, so it trusts the pass/fail flags the
// renderer reports. That is acceptable here: Payirchi is a local, single-user study app, the only person who could forge a
// result is the learner on their own machine, and the only thing they would cheat is their own progress record. What main
// DOES enforce: the score is passed / (all tests in the item config), a missing result counts as failed, result names
// must match the config exactly, and malformed or oversized submissions are rejected. Do not use this instrument for
// anything where the grade is evidence for somebody else.
import type { ValidationIssue } from './pack'
import type { CodeConfig, CodeSubmission } from './instruments'

export type CodeLanguage = CodeConfig['language']
export type CodeTest = CodeConfig['tests'][number]
export type CodeTestResult = CodeSubmission['results'][number]

export const CODE_DEFAULT_TIME_LIMIT_MS = 5000
export const CODE_MIN_TIME_LIMIT_MS = 200
export const CODE_MAX_TIME_LIMIT_MS = 30_000
export const CODE_MAX_TESTS = 60
export const CODE_MAX_SOURCE_CHARS = 50_000 // learner source
export const CODE_MAX_CONFIG_SOURCE_CHARS = 20_000 // starter / solution in a pack
export const CODE_MAX_TEXT = 2000 // got / error text kept per test
export const CODE_MAX_OUTPUT_CHARS = 20_000 // console output kept per run
export const CODE_FLOAT_REL_TOL = 1e-9

const isRec = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const err = (where: string, message: string): ValidationIssue => ({ severity: 'error', where, message })
const warn = (where: string, message: string): ValidationIssue => ({ severity: 'warning', where, message })
const IDENT = /^[A-Za-z_$][\w$]*$/

export const timeLimitOf = (cfg: Pick<CodeConfig, 'timeLimitMs'>): number => cfg.timeLimitMs ?? CODE_DEFAULT_TIME_LIMIT_MS
export const usesEntry = (cfg: Pick<CodeConfig, 'entry'>): boolean => typeof cfg.entry === 'string' && cfg.entry !== ''
export const visibleTests = (cfg: Pick<CodeConfig, 'tests'>): CodeTest[] => cfg.tests.filter((t) => !t.hidden)

// ───────────────────────── comparison ─────────────────────────

/** Numbers match within a relative tolerance of 1e-9 (with a tiny absolute floor so 0 vs 1e-15 matches); NaN equals NaN. */
export function numbersEqual(a: number, b: number): boolean {
  if (Number.isNaN(a) || Number.isNaN(b)) return Number.isNaN(a) && Number.isNaN(b)
  if (a === b) return true
  if (!Number.isFinite(a) || !Number.isFinite(b)) return false
  return Math.abs(a - b) <= Math.max(1e-12, CODE_FLOAT_REL_TOL * Math.max(Math.abs(a), Math.abs(b)))
}

/**
 * Deep equality on JSON-comparable values: null, booleans, numbers (float tolerance), strings, arrays (order matters) and
 * plain objects (key order does not). `undefined` is treated as null (a function that returns nothing is "None").
 * A boolean never equals a number.
 */
export function valuesEqual(a: unknown, b: unknown): boolean {
  if (a === undefined) a = null
  if (b === undefined) b = null
  if (typeof a === 'number' && typeof b === 'number') return numbersEqual(a, b)
  if (a === null || b === null) return a === b
  if (typeof a !== typeof b) return false
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false
    for (let i = 0; i < a.length; i++) if (!valuesEqual(a[i], b[i])) return false
    return true
  }
  if (isRec(a) && isRec(b)) {
    const ka = Object.keys(a)
    const kb = Object.keys(b)
    if (ka.length !== kb.length) return false
    for (const k of ka) if (!Object.prototype.hasOwnProperty.call(b, k) || !valuesEqual(a[k], b[k])) return false
    return true
  }
  return a === b
}

/** Program output as compared: CRLF to LF, trailing whitespace removed from every line, trailing blank lines removed. */
export function normaliseStdout(s: string): string {
  return String(s ?? '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((l) => l.replace(/[ \t\f\v]+$/, ''))
    .join('\n')
    .replace(/\n+$/, '')
}

const clip = (s: string, n: number): string => (s.length > n ? s.slice(0, n - 1) + '…' : s)

const pyStr = (s: string): string => {
  const q = s.includes("'") && !s.includes('"') ? '"' : "'"
  return q + s.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/\t/g, '\\t').replace(/\r/g, '\\r').split(q).join('\\' + q) + q
}

/** A readable one-line form of a JSON value in the language's own notation (Python: None, True, 'text'). Truncated. */
export function formatValue(v: unknown, language: CodeLanguage, max = 160): string {
  const py = language === 'python'
  const f = (x: unknown, depth: number): string => {
    if (x === undefined) return py ? 'None' : 'undefined'
    if (x === null) return py ? 'None' : 'null'
    if (typeof x === 'boolean') return py ? (x ? 'True' : 'False') : String(x)
    if (typeof x === 'number') return Number.isNaN(x) ? (py ? 'nan' : 'NaN') : !Number.isFinite(x) ? (py ? (x > 0 ? 'inf' : '-inf') : String(x)) : String(x)
    if (typeof x === 'string') return py ? pyStr(x) : JSON.stringify(x)
    if (depth > 6) return '…'
    if (Array.isArray(x)) return '[' + x.map((e) => f(e, depth + 1)).join(', ') + ']'
    if (isRec(x)) {
      const ks = Object.keys(x)
      return '{' + ks.map((k) => (py ? pyStr(k) : JSON.stringify(k)) + ': ' + f(x[k], depth + 1)).join(', ') + '}'
    }
    return String(x)
  }
  return clip(f(v, 0), max)
}

/** `add(2, 3)` or `main()` with stdin: how a test is shown to the learner. */
export function describeCall(cfg: Pick<CodeConfig, 'entry' | 'language'>, test: CodeTest): string {
  if (usesEntry(cfg)) return `${cfg.entry}(${(test.args ?? []).map((a) => formatValue(a, cfg.language, 60)).join(', ')})`
  return test.stdin ? `input: ${clip(test.stdin.replace(/\n/g, '\\n'), 80)}` : 'no input'
}

/** What one execution of the learner's code produced. `returned` is a JSON value (entry mode); `stdout` is the program output. */
export interface RawRun {
  returned?: unknown
  stdout: string
  stderr?: string
  /** A readable error: syntax error, exception, missing function, time limit. */
  error?: string
  timedOut?: boolean
}

/** Turn one run into the test result. Pure; the same function is used by the renderer, the pack test and the checks. */
export function judgeRun(cfg: Pick<CodeConfig, 'entry' | 'language'>, test: CodeTest, run: RawRun): CodeTestResult {
  if (run.error) {
    const out = usesEntry(cfg) ? '' : normaliseStdout(run.stdout)
    return { name: test.name, pass: false, error: clip(run.error, CODE_MAX_TEXT), ...(out ? { got: clip(out, CODE_MAX_TEXT) } : {}) }
  }
  if (usesEntry(cfg)) {
    const pass = valuesEqual(run.returned, test.expected)
    return { name: test.name, pass, got: formatValue(run.returned, cfg.language, CODE_MAX_TEXT) }
  }
  const got = normaliseStdout(run.stdout)
  const pass = got === normaliseStdout(String(test.expected ?? ''))
  return { name: test.name, pass, got: clip(got, CODE_MAX_TEXT) }
}

/** The expected value as the learner sees it. */
export function describeExpected(cfg: Pick<CodeConfig, 'entry' | 'language'>, test: CodeTest): string {
  return usesEntry(cfg) ? formatValue(test.expected, cfg.language, CODE_MAX_TEXT) : clip(normaliseStdout(String(test.expected ?? '')), CODE_MAX_TEXT)
}

// ───────────────────────── validation ─────────────────────────

const jsonOk = (v: unknown): boolean => {
  try {
    return JSON.stringify(v) !== undefined
  } catch {
    return false
  }
}

/** Validate and clean a code item's config. The solution-passes-its-tests check needs to run code, so it lives in the renderer (engine.checkSolution). */
export function validateCodeConfig(config: unknown, where: string): { ok: CodeConfig | null; issues: ValidationIssue[] } {
  const issues: ValidationIssue[] = []
  if (!isRec(config)) return { ok: null, issues: [err(where, 'code config must be an object with language, solution and tests')] }
  const language = config.language
  if (language !== 'python' && language !== 'javascript') return { ok: null, issues: [err(where, 'code config needs "language": "python" or "javascript"')] }
  if (config.starter !== undefined && typeof config.starter !== 'string') return { ok: null, issues: [err(where, '"starter" must be text')] }
  if (typeof config.solution !== 'string' || !config.solution.trim()) return { ok: null, issues: [err(where, 'code config needs "solution": the reference code that passes every test')] }
  const starter = typeof config.starter === 'string' ? config.starter : ''
  if (config.solution.length > CODE_MAX_CONFIG_SOURCE_CHARS || starter.length > CODE_MAX_CONFIG_SOURCE_CHARS) return { ok: null, issues: [err(where, `starter and solution may each be at most ${CODE_MAX_CONFIG_SOURCE_CHARS} characters`)] }
  let entry: string | undefined
  if (config.entry !== undefined && config.entry !== null && config.entry !== '') {
    if (typeof config.entry !== 'string' || !IDENT.test(config.entry.trim())) return { ok: null, issues: [err(where, '"entry" must be the name of a function, such as "add"')] }
    entry = config.entry.trim()
  }
  if (!Array.isArray(config.tests) || config.tests.length === 0) return { ok: null, issues: [err(where, 'code config needs "tests": a non-empty list')] }
  if (config.tests.length > CODE_MAX_TESTS) return { ok: null, issues: [err(where, `at most ${CODE_MAX_TESTS} tests are allowed`)] }
  const tests: CodeTest[] = []
  const seen = new Set<string>()
  let bad = false
  config.tests.forEach((raw, i) => {
    const w = `${where}.tests[${i}]`
    if (!isRec(raw)) {
      issues.push(err(w, 'a test must be an object with name and expected'))
      bad = true
      return
    }
    const name = typeof raw.name === 'string' ? raw.name.trim() : ''
    if (!name) {
      issues.push(err(w, 'a test needs a "name"'))
      bad = true
      return
    }
    if (name.length > 100) {
      issues.push(err(w, `test name "${name.slice(0, 20)}…" is longer than 100 characters`))
      bad = true
      return
    }
    if (seen.has(name)) {
      issues.push(err(w, `two tests are called "${name}": names must be unique`))
      bad = true
      return
    }
    seen.add(name)
    if (!('expected' in raw) || raw.expected === undefined) {
      issues.push(err(w, `test "${name}" needs "expected"`))
      bad = true
      return
    }
    const t: CodeTest = { name, expected: raw.expected }
    if (entry) {
      const args = raw.args === undefined || raw.args === null ? [] : raw.args
      if (!Array.isArray(args)) {
        issues.push(err(w, `test "${name}": "args" must be a list of arguments, e.g. [2, 3]`))
        bad = true
        return
      }
      if (!jsonOk(args) || !jsonOk(raw.expected)) {
        issues.push(err(w, `test "${name}": args and expected must be plain JSON values`))
        bad = true
        return
      }
      if (raw.stdin !== undefined && raw.stdin !== null && raw.stdin !== '') issues.push(warn(w, `test "${name}": "stdin" is ignored because the item has an entry function`))
      t.args = args
    } else {
      let stdin = ''
      if (raw.stdin === undefined || raw.stdin === null) issues.push(warn(w, `test "${name}" has no "stdin": the program runs with empty input`))
      else if (typeof raw.stdin !== 'string') {
        issues.push(err(w, `test "${name}": "stdin" must be text`))
        bad = true
        return
      } else stdin = raw.stdin
      let expected = raw.expected
      if (typeof expected === 'number' || typeof expected === 'boolean') {
        expected = String(expected)
        issues.push(warn(w, `test "${name}": expected output was a ${typeof raw.expected}; it was read as the text "${expected}"`))
      }
      if (typeof expected !== 'string') {
        issues.push(err(w, `test "${name}": without an entry function, "expected" is the exact text the program prints`))
        bad = true
        return
      }
      t.stdin = stdin
      t.expected = expected
    }
    if (raw.hidden !== undefined && typeof raw.hidden !== 'boolean') issues.push(warn(w, `test "${name}": "hidden" should be true or false; it was ignored`))
    else if (raw.hidden === true) t.hidden = true
    tests.push(t)
  })
  if (bad) return { ok: null, issues }
  if (!tests.some((t) => !t.hidden)) issues.push(warn(where, 'every test is hidden: the learner has nothing to run before submitting; make at least one visible'))
  if (!tests.some((t) => t.hidden)) issues.push(warn(where, 'no hidden tests: consider hiding one or two edge cases so the answer cannot be written just for the visible examples'))
  if (!starter.trim()) issues.push(warn(where, 'no starter code: the learner begins with an empty editor'))
  const ok: CodeConfig = { language, starter, solution: config.solution, ...(entry ? { entry } : {}), tests }
  if (config.timeLimitMs !== undefined && config.timeLimitMs !== null) {
    const n = typeof config.timeLimitMs === 'number' ? config.timeLimitMs : Number(config.timeLimitMs)
    if (!Number.isFinite(n) || n <= 0) issues.push(warn(where, 'timeLimitMs must be a number of milliseconds; the default of 5000 is used'))
    else {
      const c = Math.round(Math.max(CODE_MIN_TIME_LIMIT_MS, Math.min(CODE_MAX_TIME_LIMIT_MS, n)))
      if (c !== n) issues.push(warn(where, `timeLimitMs was adjusted to ${c} (allowed ${CODE_MIN_TIME_LIMIT_MS} to ${CODE_MAX_TIME_LIMIT_MS})`))
      if (c !== CODE_DEFAULT_TIME_LIMIT_MS) ok.timeLimitMs = c
    }
  }
  return { ok, issues }
}

/** Failures of "the solution passes its own tests" as validation issues (used by the pack editor and the tests). */
export function solutionIssues(cfg: CodeConfig, results: CodeTestResult[], where = 'config'): ValidationIssue[] {
  const out: ValidationIssue[] = []
  for (const t of cfg.tests) {
    const r = results.find((x) => x.name === t.name)
    if (r?.pass) continue
    out.push(err(`${where}.tests`, `The solution fails test "${t.name}": ${r?.error ? r.error : r ? `got ${r.got ?? '(nothing)'} but expected ${describeExpected(cfg, t)}` : 'it did not run'}`))
  }
  return out
}

// ───────────────────────── grading (main process and mock) ─────────────────────────

export interface CodeDetailTest {
  name: string
  hidden: boolean
  pass: boolean
  /** Visible tests only. */
  call?: string
  expected?: string
  got?: string
  error?: string
}
export interface CodeDetail {
  language: CodeLanguage
  passed: number
  total: number
  source: string
  solution: string
  tests: CodeDetailTest[]
}

/**
 * Strictly parse a submission. Throws Error (the answer call rejects and nothing is recorded) when it is not exactly
 * `{ source: string, results: { name, pass, got?, error? }[] }` with names that exist in the config and appear once.
 */
export function parseCodeSubmission(cfg: Pick<CodeConfig, 'tests'>, raw: unknown): { source: string; results: CodeTestResult[] } {
  if (!isRec(raw)) throw new Error('A code submission needs { source, results }')
  if (typeof raw.source !== 'string') throw new Error('A code submission needs the source code as text')
  if (raw.source.length > CODE_MAX_SOURCE_CHARS) throw new Error(`The code is too long (at most ${CODE_MAX_SOURCE_CHARS} characters)`)
  if (!Array.isArray(raw.results)) throw new Error('A code submission needs a list of test results')
  if (raw.results.length > cfg.tests.length) throw new Error('More test results than the item has tests')
  const names = new Set(cfg.tests.map((t) => t.name))
  const seen = new Set<string>()
  const results: CodeTestResult[] = []
  for (const r of raw.results) {
    if (!isRec(r)) throw new Error('Each test result must be an object')
    if (typeof r.name !== 'string' || !names.has(r.name)) throw new Error(`Unknown test "${String(r.name).slice(0, 40)}": result names must match the item's tests`)
    if (seen.has(r.name)) throw new Error(`Test "${r.name}" appears twice`)
    seen.add(r.name)
    if (typeof r.pass !== 'boolean') throw new Error(`Test "${r.name}": "pass" must be true or false`)
    if (r.got !== undefined && typeof r.got !== 'string') throw new Error(`Test "${r.name}": "got" must be text`)
    if (r.error !== undefined && typeof r.error !== 'string') throw new Error(`Test "${r.name}": "error" must be text`)
    results.push({ name: r.name, pass: r.pass, ...(r.got !== undefined ? { got: clip(r.got, CODE_MAX_TEXT) } : {}), ...(r.error !== undefined ? { error: clip(r.error, CODE_MAX_TEXT) } : {}) })
  }
  return { source: raw.source, results }
}

/** The whole code grade: score = passed / ALL tests (a missing result is a failure), feedback table, detail for the Result view. */
export function gradeCode(cfg: CodeConfig, submission: unknown, referenceMd = ''): { score: number; allPassed: boolean; feedbackMd: string; detail: CodeDetail } {
  const sub = parseCodeSubmission(cfg, submission)
  const byName = new Map(sub.results.map((r) => [r.name, r]))
  const tests: CodeDetailTest[] = cfg.tests.map((t) => {
    const r = byName.get(t.name)
    const pass = r?.pass === true
    if (t.hidden) return { name: t.name, hidden: true, pass }
    return {
      name: t.name,
      hidden: false,
      pass,
      call: describeCall(cfg, t),
      expected: describeExpected(cfg, t),
      ...(r?.got !== undefined ? { got: r.got } : {}),
      ...(r?.error ? { error: r.error } : !r ? { error: 'This test did not run.' } : {})
    }
  })
  const passed = tests.filter((t) => t.pass).length
  const total = tests.length
  const score = total === 0 ? 0 : passed / total
  const lines: string[] = [passed === total ? `**All ${total} tests pass.**` : `**${passed} of ${total} tests pass.**`, '', '| Test | Result |', '|---|---|']
  for (const t of tests) lines.push(`| ${t.hidden ? `${md(t.name)} (hidden)` : md(t.name)} | ${t.pass ? 'Passed' : 'Failed'} |`)
  const first = tests.find((t) => !t.pass)
  if (first) {
    lines.push('')
    if (first.hidden) {
      lines.push(`A hidden test failed (**${md(first.name)}**). Its input is not shown: think about edge cases such as empty input, a single item, negative numbers or repeated values.`)
    } else {
      lines.push(`**First failing test: ${md(first.name)}**`, '', `- Ran: \`${tick(first.call ?? '')}\``, `- Expected: \`${tick(first.expected ?? '')}\``)
      if (first.error) lines.push(`- Problem: ${first.error.split('\n')[0]}`)
      else lines.push(`- Got: \`${tick(first.got ?? '')}\``)
    }
  } else if (referenceMd) lines.push('', referenceMd)
  return { score, allPassed: passed === total, feedbackMd: lines.join('\n'), detail: { language: cfg.language, passed, total, source: sub.source, solution: cfg.solution, tests } }
}

const md = (s: string): string => s.replace(/[|\\]/g, '\\$&').replace(/\n/g, ' ')
const tick = (s: string): string => s.replace(/`/g, "'").replace(/\n/g, ' ')

// ───────────────────────── prompt guide ─────────────────────────

export const CODE_PROMPT_GUIDE = `Instrument "code": the learner writes Python or JavaScript in an editor and runs it against tests, offline, in the app. The machine grades it: score = tests passed / all tests.
config: { "language": "python" | "javascript", "starter": string, "solution": string, "entry"?: string, "tests": [{ "name": string, "args"?: any[], "stdin"?: string, "expected": any, "hidden"?: boolean }], "timeLimitMs"?: number }
- Function mode (preferred): "entry" is the name of a function the learner must define. Each test calls entry(*args) and the returned value is compared with "expected" by deep equality on JSON values (lists in order, objects by key, numbers within 1e-9 relative). Python tuples and sets are returned as lists (sets sorted); dict keys are strings. "args" is a list of JSON values.
- Program mode (no "entry"): the code reads input and prints. Each test gives "stdin" (text) and "expected" (the exact stdout; trailing spaces and blank lines at the end are ignored). Python reads with input(); JavaScript gets readLine() (next line or null) and readAll().
- "starter" is what the learner sees first: a function signature with a docstring or comment and "pass" / "// your code" where the answer goes. It must FAIL at least one test.
- "solution" is a correct reference that PASSES EVERY test; the app runs it against the tests and rejects the item if it does not. Check by hand before you write "expected".
- Rules: pure functions only; deterministic tests (no randomness, no clock, no dict-order or set-order surprises: return sorted lists); no file access, no network, no third-party imports (Python: the standard library only; JavaScript: plain language, no require or import). Each test runs in under a second. Python 3 and modern JavaScript.
- Use 3 to 6 tests with unique names; make at least one "hidden": true (an edge case: empty input, one element, negatives, duplicates) and keep at least one visible. Test names say what is checked ("empty list"), not the answer.
- promptMd states the exact function name, its arguments and what it returns, with one worked example. "explainMd" explains the idea and common mistakes.
Example item (Python, function mode):
{"type":"instrument","instrument":"code","title":"Sum of even numbers","difficulty":"basic","tags":["python","loops"],"promptMd":"Write a function \`sum_even(numbers)\` that returns the sum of the even numbers in a list. For example \`sum_even([1, 2, 3, 4])\` returns \`6\`.","config":{"language":"python","starter":"def sum_even(numbers):\\n    # return the sum of the even numbers\\n    pass\\n","solution":"def sum_even(numbers):\\n    return sum(n for n in numbers if n % 2 == 0)\\n","entry":"sum_even","tests":[{"name":"mixed numbers","args":[[1,2,3,4]],"expected":6},{"name":"no even numbers","args":[[1,3,5]],"expected":0},{"name":"empty list","args":[[]],"expected":0,"hidden":true},{"name":"negative evens","args":[[-2,-3,4]],"expected":2,"hidden":true}]},"explainMd":"Loop over the list and add a number only when \`n % 2 == 0\`. Remember that an empty list sums to 0."}
Example item (JavaScript, program mode):
{"type":"instrument","instrument":"code","title":"Greet by name","difficulty":"basic","tags":["javascript","input"],"promptMd":"Read one line containing a name and print \`Hello, <name>!\`.","config":{"language":"javascript","starter":"const name = readLine()\\n// print the greeting with console.log\\n","solution":"const name = readLine()\\nconsole.log('Hello, ' + name + '!')\\n","tests":[{"name":"simple name","stdin":"Asha\\n","expected":"Hello, Asha!"},{"name":"name with a space","stdin":"Mary Ann\\n","expected":"Hello, Mary Ann!","hidden":true}]},"explainMd":"readLine() returns the next line of input without the newline."}`
