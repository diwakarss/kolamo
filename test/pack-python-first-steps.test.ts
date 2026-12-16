// The built-in "Python: first steps" pack. Loads it through the real pack loader, validates it, and RUNS every code item:
// every solution must pass all of its tests and every starter must fail at least one.
// Execution: Pyodide in Node (the same CPython build and the same Python test harness the app's worker uses, src/shared/codeHarness.ts),
// and the same pure comparison code (src/shared/code.ts judgeRun) that the renderer uses.
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import type { InstrumentItem, Pack } from '../src/shared/pack'
import { PY_HARNESS } from '../src/shared/codeHarness'
import { judgeRun, validateCodeConfig, usesEntry, type CodeTest, type RawRun } from '../src/shared/code'
import type { CodeConfig } from '../src/shared/instruments'
import { configureStore } from '../src/main/services/store'
import { configureStudyPaths } from '../src/main/study/paths'
import { loadPack } from '../src/main/study/packStore'
import { validatePackData } from '../src/main/study/validate'
import { gradeCode } from '../src/shared/code'

type RunCase = (json: string) => string
let run: RunCase
let pack: Pack

beforeAll(async () => {
  configureStudyPaths({ dataDir: mkdtempSync(join(tmpdir(), 'pfs-')), builtinDir: resolve(__dirname, '..', 'resources', 'packs') })
  configureStore({ dir: mkdtempSync(join(tmpdir(), 'pfs-s-')) })
  pack = loadPack('python-first-steps')
  const { loadPyodide } = await import('pyodide')
  const py = await loadPyodide({ indexURL: resolve(__dirname, '..', 'node_modules', 'pyodide') + '/' })
  py.runPython(PY_HARNESS)
  const fn = py.globals.get('__payirchi_run') as (s: string) => string
  run = (j) => String(fn(j))
}, 120_000)

function runTest(cfg: CodeConfig, source: string, t: CodeTest): ReturnType<typeof judgeRun> {
  const out = JSON.parse(run(JSON.stringify({ source, entry: usesEntry(cfg) ? cfg.entry : null, args: t.args ?? [], stdin: t.stdin ?? '', maxOut: 20000 }))) as { stdout: string; stderr: string; error: string | null; hasReturn: boolean; returned: unknown }
  const raw: RawRun = { stdout: out.stdout, stderr: out.stderr, ...(out.error ? { error: out.error } : {}), ...(out.hasReturn ? { returned: out.returned } : {}) }
  return judgeRun(cfg, t, raw)
}

const codeItems = (): InstrumentItem[] => pack.items.filter((i): i is InstrumentItem => i.type === 'instrument' && i.instrument === 'code')

describe('python-first-steps: structure', () => {
  it('loads as a built-in skill pack that uses the code instrument', () => {
    expect(pack.manifest).toMatchObject({ id: 'python-first-steps', title: 'Python: first steps', goal: 'skill', origin: 'builtin' })
    expect(pack.manifest.instruments.map((i) => i.id)).toEqual(['code'])
    expect(pack.manifest.modules.map((m) => m.id)).toEqual(['values-functions', 'lists-loops', 'dicts-strings'])
  })
  it('has 9 lessons with sources, a live example each, 12 code items and about 15 recall and mcq items', () => {
    expect(pack.lessons).toHaveLength(9)
    for (const l of pack.lessons) {
      expect(l.sources.length, l.id).toBeGreaterThan(0)
      expect(l.sources.every((s) => s.url.startsWith('https://docs.python.org/3/')), l.id).toBe(true)
      expect(l.bodyMd, l.id).toContain('```instrument')
      expect(l.verified).toBe(false)
    }
    expect(codeItems()).toHaveLength(12)
    const other = pack.items.filter((i) => i.type === 'recall' || i.type === 'mcq')
    expect(other.length).toBeGreaterThanOrEqual(14)
    expect(other.length).toBeLessThanOrEqual(16)
  })
  it('passes the pack validator without errors', () => {
    expect(validatePackData(pack).filter((i) => i.severity === 'error')).toEqual([])
  })
  it('every live example in a lesson is a valid embed config that runs without an error', () => {
    for (const l of pack.lessons) {
      const blocks = [...l.bodyMd.matchAll(/```instrument\n([\s\S]*?)\n```/g)].map((m) => JSON.parse(m[1]) as { instrument: string; config: { language: string; code: string } })
      expect(blocks.length, l.id).toBeGreaterThan(0)
      for (const b of blocks) {
        expect(b.instrument).toBe('code')
        const out = JSON.parse(run(JSON.stringify({ source: b.config.code, entry: null, args: [], stdin: '', maxOut: 20000 }))) as { error: string | null; stdout: string }
        expect(out.error, `${l.id}: ${b.config.code.slice(0, 40)}`).toBeNull()
        expect(out.stdout.length, l.id).toBeGreaterThan(0)
      }
    }
  })
})

describe('python-first-steps: every code item', () => {
  it('has 3 to 6 tests, at least one hidden and one visible, starter, solution and an explanation', () => {
    for (const it of codeItems()) {
      const v = validateCodeConfig(it.config, it.id)
      expect(v.ok, it.id).not.toBeNull()
      expect(v.issues.filter((i) => i.severity === 'error'), it.id).toEqual([])
      const cfg = v.ok!
      expect(cfg.tests.length, it.id).toBeGreaterThanOrEqual(3)
      expect(cfg.tests.length, it.id).toBeLessThanOrEqual(6)
      expect(cfg.tests.some((t) => t.hidden), it.id).toBe(true)
      expect(cfg.tests.some((t) => !t.hidden), it.id).toBe(true)
      expect(cfg.starter.trim().length, it.id).toBeGreaterThan(0)
      expect(it.explainMd?.trim(), it.id).toBeTruthy()
    }
  })
  it('difficulty ramps up across the pack', () => {
    const order = ['basic', 'intermediate', 'advanced', 'expert']
    const ranks = codeItems().map((i) => order.indexOf(i.difficulty))
    expect(ranks[0]).toBe(0)
    expect(Math.max(...ranks)).toBeGreaterThanOrEqual(2)
  })
  it('every SOLUTION passes ALL of its tests (each run through the real harness)', () => {
    const failures: string[] = []
    for (const it of codeItems()) {
      const cfg = validateCodeConfig(it.config, it.id).ok!
      for (const t of cfg.tests) {
        const r = runTest(cfg, cfg.solution, t)
        if (!r.pass) failures.push(`${it.id} / ${t.name}: ${r.error ?? `got ${r.got}`}`)
      }
      // and the grader agrees: a submission built from those results scores 1
      const results = cfg.tests.map((t) => runTest(cfg, cfg.solution, t))
      expect(gradeCode(cfg, { source: cfg.solution, results }).score, it.id).toBe(1)
    }
    expect(failures).toEqual([])
  })
  it('every STARTER fails at least one test, and none of them crashes the harness', () => {
    for (const it of codeItems()) {
      const cfg = validateCodeConfig(it.config, it.id).ok!
      const results = cfg.tests.map((t) => runTest(cfg, cfg.starter, t))
      expect(results.some((r) => !r.pass), `${it.id} starter must fail something`).toBe(true)
      // a starter is meant to be incomplete, not broken: it should not be a syntax error
      expect(results.every((r) => !/SyntaxError|IndentationError/.test(r.error ?? '')), `${it.id} starter has a syntax error`).toBe(true)
    }
  })
})

describe('python test harness', () => {
  const cfg: CodeConfig = { language: 'python', starter: '', solution: '', entry: 'f', tests: [{ name: 't', args: [], expected: 1 }] }
  const go = (source: string, over: Partial<{ entry: string | null; args: unknown[]; stdin: string }> = {}): { stdout: string; stderr: string; error: string | null; hasReturn: boolean; returned: unknown } =>
    JSON.parse(run(JSON.stringify({ source, entry: 'f', args: [], stdin: '', maxOut: 20000, ...over })))
  it('returns values as JSON: tuples and sets become lists, dict keys become strings, nan and inf become text', () => {
    expect(go('def f():\n    return (1, 2)').returned).toEqual([1, 2])
    expect(go('def f():\n    return {3, 1, 2}').returned).toEqual([1, 2, 3])
    expect(go('def f():\n    return {1: "a"}').returned).toEqual({ '1': 'a' })
    expect(go('def f():\n    return float("nan")').returned).toBe('nan')
    expect(go('def f():\n    return None').hasReturn).toBe(true)
    expect(go('def f():\n    return None').returned).toBeNull()
  })
  it('captures stdout and stderr and feeds stdin', () => {
    const r = go('import sys\nprint(input().upper())\nprint("oops", file=sys.stderr)', { entry: null, stdin: 'hello\n' })
    expect(r.stdout).toBe('HELLO\n')
    expect(r.stderr).toBe('oops\n')
    expect(r.error).toBeNull()
  })
  it('reports readable errors with the line number', () => {
    expect(go('def f():\n    return x + 1').error).toBe("NameError: name 'x' is not defined (line 2)")
    expect(go('def f(:\n    pass').error).toMatch(/^SyntaxError: .* \(line 1\)$/)
    expect(go('x = 1\n  y = 2').error).toMatch(/^IndentationError|^SyntaxError/)
    expect(go('def g():\n    pass').error).toBe('Your code must define a function called f(...).')
    expect(go('def f():\n    return 1 / 0').error).toBe('ZeroDivisionError: division by zero (line 2)')
  })
  it('runs a program with __name__ == "__main__" but a function module without it', () => {
    expect(go('if __name__ == "__main__":\n    print("main")', { entry: null }).stdout).toBe('main\n')
    expect(go('print("loaded")\ndef f():\n    return 1').stdout).toBe('loaded\n')
    expect(go('if __name__ == "__main__":\n    print("main")\ndef f():\n    return 1').stdout).toBe('')
  })
  it('keeps every run in a fresh namespace', () => {
    go('counter = 5\ndef f():\n    return counter', {})
    expect(go('def f():\n    return counter').error).toMatch(/NameError/)
  })
  it('exit() ends a program quietly and output is capped', () => {
    expect(go('print("a")\nexit()', { entry: null }).error).toBeNull()
    expect(go('print("x" * 100000)', { entry: null }).stdout.length).toBe(20000)
  })
  it('judgeRun on top of it', () => {
    const r = go('def f():\n    return 1.0')
    expect(judgeRun(cfg, cfg.tests[0], { stdout: r.stdout, returned: r.returned }).pass).toBe(true)
  })
})
