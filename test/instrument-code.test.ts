// The code instrument: comparison helper, config validation, grading (score, malformed submissions), promptGuide example,
// Studio generation with the fake engine, and the trust boundary (results are reported by the renderer).
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import type { InstrumentItem, PackBrief, PackOutline } from '../src/shared/pack'
import type { CodeConfig } from '../src/shared/instruments'
import {
  CODE_MAX_SOURCE_CHARS, describeCall, formatValue, gradeCode, judgeRun, normaliseStdout, numbersEqual, parseCodeSubmission, solutionIssues, valuesEqual, validateCodeConfig, visibleTests
} from '../src/shared/code'
import { configureStore } from '../src/main/services/store'
import { configureStudyPaths } from '../src/main/study/paths'
import { setLlmForTests, type Llm } from '../src/main/study/llm'
import { FAKE_INSTRUMENT_ITEMS, fakeComplete } from '../src/main/study/fakeLlm'
import { resetJobsForTests, waitForJob } from '../src/main/studio/jobs'
import { generatePack } from '../src/main/studio/generator'
import { answer } from '../src/main/study/grading'
import { createEmptyPack, loadPack, saveItem } from '../src/main/study/packStore'
import { validateItems, validatePackData } from '../src/main/study/validate'
import { getInstrument } from '../src/main/instruments'
import { code } from '../src/main/instruments/code'
import { code as rendererCode } from '../src/renderer/src/instruments/code'

const cfg = (over: Partial<CodeConfig> = {}): CodeConfig => ({
  language: 'python',
  starter: 'def add(a, b):\n    pass\n',
  solution: 'def add(a, b):\n    return a + b\n',
  entry: 'add',
  tests: [
    { name: 'small', args: [2, 3], expected: 5 },
    { name: 'negative', args: [-1, 1], expected: 0 },
    { name: 'secret', args: [10, 20], expected: 30, hidden: true },
    { name: 'secret zero', args: [0, 0], expected: 0, hidden: true }
  ],
  ...over
})

const pass = (names: string[]): { name: string; pass: boolean }[] => names.map((name) => ({ name, pass: true }))
const ALL = ['small', 'negative', 'secret', 'secret zero']

// ───────────────────────── comparison ─────────────────────────

describe('code: comparison helper', () => {
  it('compares JSON values deeply: arrays in order, objects by key, strict types', () => {
    expect(valuesEqual([1, [2, 3], { a: 'x' }], [1, [2, 3], { a: 'x' }])).toBe(true)
    expect(valuesEqual([1, 2], [2, 1])).toBe(false)
    expect(valuesEqual([1, 2], [1, 2, 3])).toBe(false)
    expect(valuesEqual({ a: 1, b: 2 }, { b: 2, a: 1 })).toBe(true)
    expect(valuesEqual({ a: 1 }, { a: 1, b: undefined })).toBe(false)
    expect(valuesEqual({ a: 1 }, { b: 1 })).toBe(false)
    expect(valuesEqual('1', 1)).toBe(false)
    expect(valuesEqual(true, 1)).toBe(false)
    expect(valuesEqual(null, 0)).toBe(false)
    expect(valuesEqual([], {})).toBe(false)
    expect(valuesEqual('', null)).toBe(false)
  })
  it('treats undefined as null (a function that returns nothing is None)', () => {
    expect(valuesEqual(undefined, null)).toBe(true)
    expect(valuesEqual(undefined, 0)).toBe(false)
    expect(valuesEqual([undefined], [null])).toBe(true)
  })
  it('floats match within a relative 1e-9; NaN equals NaN; infinities must match', () => {
    expect(valuesEqual(0.1 + 0.2, 0.3)).toBe(true)
    expect(valuesEqual(1e12 + 100, 1e12)).toBe(true) // 1e-10 relative
    expect(valuesEqual(1e12 + 10000, 1e12)).toBe(false) // 1e-8 relative
    expect(numbersEqual(1e12, 1e12 * (1 + 5e-10))).toBe(true)
    expect(numbersEqual(1e12, 1e12 * (1 + 5e-9))).toBe(false)
    expect(numbersEqual(0, 1e-15)).toBe(true)
    expect(numbersEqual(0, 1e-6)).toBe(false)
    expect(numbersEqual(NaN, NaN)).toBe(true)
    expect(numbersEqual(NaN, 1)).toBe(false)
    expect(numbersEqual(Infinity, Infinity)).toBe(true)
    expect(numbersEqual(Infinity, 1e308)).toBe(false)
    expect(valuesEqual([0.1 + 0.2, [1 / 3]], [0.3, [0.3333333333333333]])).toBe(true)
  })
  it('normalises program output: line endings, trailing spaces, trailing blank lines', () => {
    expect(normaliseStdout('a  \r\nb\t\n\n\n')).toBe('a\nb')
    expect(normaliseStdout('')).toBe('')
    expect(normaliseStdout('\n\nx')).toBe('\n\nx') // leading blank lines are significant
    expect(normaliseStdout('a b')).not.toBe(normaliseStdout('a  b')) // inner spaces are significant
    expect(normaliseStdout('x\n')).toBe(normaliseStdout('x'))
  })
  it('shows values in the language notation, short', () => {
    expect(formatValue([1, null, true, 'a'], 'python')).toBe("[1, None, True, 'a']")
    expect(formatValue({ k: [1] }, 'python')).toBe("{'k': [1]}")
    expect(formatValue([1, null, true, 'a'], 'javascript')).toBe('[1, null, true, "a"]')
    expect(formatValue(undefined, 'javascript')).toBe('undefined')
    expect(formatValue("it's", 'python')).toBe('"it\'s"')
    expect(formatValue('x'.repeat(500), 'python', 40).length).toBeLessThanOrEqual(40)
    expect(describeCall(cfg(), { name: 'n', args: [[1, 2], 'x'], expected: 1 })).toBe("add([1, 2], 'x')")
  })
  it('judges one run: returned value, stdout, errors', () => {
    const c = cfg()
    expect(judgeRun(c, c.tests[0], { stdout: '', returned: 5 })).toMatchObject({ name: 'small', pass: true, got: '5' })
    expect(judgeRun(c, c.tests[0], { stdout: '', returned: 6 })).toMatchObject({ pass: false, got: '6' })
    expect(judgeRun(c, c.tests[0], { stdout: '' })).toMatchObject({ pass: false, got: 'None' }) // nothing returned
    expect(judgeRun(c, c.tests[0], { stdout: 'noise', error: 'NameError: x (line 2)' })).toEqual({ name: 'small', pass: false, error: 'NameError: x (line 2)' })
    const prog: CodeConfig = { language: 'python', starter: '', solution: 'print(1)', tests: [{ name: 'p', stdin: '', expected: 'Hi there' }] }
    expect(judgeRun(prog, prog.tests[0], { stdout: 'Hi there  \n\n' })).toMatchObject({ pass: true })
    expect(judgeRun(prog, prog.tests[0], { stdout: 'Hi  there' })).toMatchObject({ pass: false })
    expect(judgeRun(prog, prog.tests[0], { stdout: 'partial', error: 'Time limit exceeded' })).toMatchObject({ pass: false, error: 'Time limit exceeded', got: 'partial' })
  })
  it('lists the failing tests of a solution as issues', () => {
    const c = cfg()
    expect(solutionIssues(c, c.tests.map((t) => ({ name: t.name, pass: true })))).toEqual([])
    const issues = solutionIssues(c, [{ name: 'small', pass: false, got: '6' }, { name: 'negative', pass: true }])
    expect(issues.map((i) => i.severity)).toEqual(['error', 'error', 'error'])
    expect(issues[0].message).toContain('"small"')
    expect(issues[0].message).toContain('got 6')
    expect(issues[1].message).toContain('did not run')
  })
})

// ───────────────────────── validateConfig ─────────────────────────

describe('code: validateConfig', () => {
  it('accepts a good config and returns it cleaned', () => {
    const v = validateCodeConfig(cfg(), 'x')
    expect(v.ok?.tests).toHaveLength(4)
    expect(v.issues.filter((i) => i.severity === 'error')).toEqual([])
    expect(v.ok?.entry).toBe('add')
  })
  it('rejects a missing or unknown language, missing solution, bad entry, no tests', () => {
    const bad = (over: Record<string, unknown>): string => {
      const v = validateCodeConfig({ ...cfg(), ...over }, 'c')
      expect(v.ok).toBeNull()
      return v.issues.map((i) => i.message).join(' | ')
    }
    expect(bad({ language: 'ruby' })).toMatch(/python.*javascript/)
    expect(bad({ language: undefined })).toMatch(/language/)
    expect(bad({ solution: '' })).toMatch(/solution/)
    expect(bad({ solution: 42 })).toMatch(/solution/)
    expect(bad({ starter: 5 })).toMatch(/starter/)
    expect(bad({ entry: 'not a name' })).toMatch(/entry/)
    expect(bad({ entry: 5 })).toMatch(/entry/)
    expect(bad({ tests: [] })).toMatch(/tests/)
    expect(bad({ tests: 'x' })).toMatch(/tests/)
    expect(bad({ solution: 'x'.repeat(30_000) })).toMatch(/at most/)
    expect(validateCodeConfig(null, 'c').ok).toBeNull()
    expect(validateCodeConfig([], 'c').ok).toBeNull()
  })
  it('requires unique, non-empty test names and an expected value', () => {
    const t = (tests: unknown[]): ReturnType<typeof validateCodeConfig> => validateCodeConfig({ ...cfg(), tests }, 'c')
    expect(t([{ name: 'a', args: [], expected: 1 }, { name: ' a ', args: [], expected: 2 }]).issues.map((i) => i.message).join()).toMatch(/two tests are called "a"/)
    expect(t([{ name: '', args: [], expected: 1 }]).ok).toBeNull()
    expect(t([{ name: 'a', args: [] }]).issues.map((i) => i.message).join()).toMatch(/needs "expected"/)
    expect(t([5]).ok).toBeNull()
    expect(t([{ name: 'a', args: 'oops', expected: 1 }]).ok).toBeNull()
    expect(t([{ name: 'x'.repeat(101), args: [], expected: 1 }]).ok).toBeNull()
    expect(t(Array.from({ length: 61 }, (_, i) => ({ name: `t${i}`, args: [], expected: 1 }))).ok).toBeNull()
  })
  it('needs an entry (with args) or stdin (with text output) per test', () => {
    const prog = validateCodeConfig({ language: 'python', starter: '', solution: 'print(input())', tests: [{ name: 'echo', stdin: 'hi\n', expected: 'hi' }, { name: 'num', stdin: '1', expected: 1 }] }, 'c')
    expect(prog.ok?.entry).toBeUndefined()
    expect(prog.ok?.tests[1].expected).toBe('1') // a number is read as the text it prints, with a warning
    expect(prog.issues.some((i) => /read as the text/.test(i.message))).toBe(true)
    expect(validateCodeConfig({ language: 'python', starter: '', solution: 'x', tests: [{ name: 'e', stdin: 1, expected: 'a' }] }, 'c').ok).toBeNull()
    expect(validateCodeConfig({ language: 'python', starter: '', solution: 'x', tests: [{ name: 'e', stdin: '', expected: ['a'] }] }, 'c').ok).toBeNull()
    const noStdin = validateCodeConfig({ language: 'python', starter: '', solution: 'x', tests: [{ name: 'e', expected: 'a' }] }, 'c')
    expect(noStdin.ok?.tests[0].stdin).toBe('')
    expect(noStdin.issues.some((i) => /no "stdin"/.test(i.message))).toBe(true)
    const withBoth = validateCodeConfig({ ...cfg(), tests: [{ name: 'a', args: [1, 2], stdin: 'ignored', expected: 3 }] }, 'c')
    expect(withBoth.ok?.tests[0].stdin).toBeUndefined()
    expect(withBoth.issues.some((i) => /ignored/.test(i.message))).toBe(true)
  })
  it('warns about the lack of hidden or visible tests and an empty starter; clamps the time limit', () => {
    const noHidden = validateCodeConfig({ ...cfg(), tests: cfg().tests.map((t) => ({ ...t, hidden: undefined })) }, 'c')
    expect(noHidden.issues.some((i) => /no hidden tests/.test(i.message))).toBe(true)
    const allHidden = validateCodeConfig({ ...cfg(), tests: cfg().tests.map((t) => ({ ...t, hidden: true })) }, 'c')
    expect(allHidden.ok).not.toBeNull()
    expect(allHidden.issues.some((i) => /every test is hidden/.test(i.message))).toBe(true)
    expect(validateCodeConfig({ ...cfg(), starter: '' }, 'c').issues.some((i) => /no starter/.test(i.message))).toBe(true)
    expect(validateCodeConfig({ ...cfg(), timeLimitMs: 10 }, 'c').ok?.timeLimitMs).toBe(200)
    expect(validateCodeConfig({ ...cfg(), timeLimitMs: 999999 }, 'c').ok?.timeLimitMs).toBe(30000)
    expect(validateCodeConfig({ ...cfg(), timeLimitMs: 2500 }, 'c').ok?.timeLimitMs).toBe(2500)
    expect(validateCodeConfig({ ...cfg(), timeLimitMs: 5000 }, 'c').ok?.timeLimitMs).toBeUndefined()
    expect(validateCodeConfig({ ...cfg(), timeLimitMs: 'soon' }, 'c').issues.some((i) => /timeLimitMs/.test(i.message))).toBe(true)
  })
  it('visibleTests leaves the hidden ones out', () => {
    expect(visibleTests(cfg()).map((t) => t.name)).toEqual(['small', 'negative'])
  })
})

// ───────────────────────── grading ─────────────────────────

describe('code: grading', () => {
  it('scores passed / ALL tests, counting missing results as failed', () => {
    expect(gradeCode(cfg(), { source: 's', results: pass(ALL) })).toMatchObject({ score: 1, allPassed: true })
    const two = gradeCode(cfg(), { source: 's', results: pass(['small', 'negative']) })
    expect(two.score).toBe(0.5) // the two hidden tests never ran: failed
    expect(two.allPassed).toBe(false)
    expect(gradeCode(cfg(), { source: 's', results: [] }).score).toBe(0)
    const mixed = gradeCode(cfg(), { source: 's', results: [{ name: 'small', pass: true }, { name: 'negative', pass: false, got: '1' }, { name: 'secret', pass: true }] })
    expect(mixed.score).toBe(0.5)
    expect(mixed.detail.passed).toBe(2)
    expect(mixed.detail.total).toBe(4)
  })
  it('hidden tests show only pass or fail; visible ones carry the call, expected and got', () => {
    const g = gradeCode(cfg(), { source: 's', results: [{ name: 'small', pass: false, got: '6' }, { name: 'negative', pass: true }, { name: 'secret', pass: false, got: 'LEAK' }, { name: 'secret zero', pass: true }] })
    const small = g.detail.tests.find((t) => t.name === 'small')!
    expect(small).toMatchObject({ call: 'add(2, 3)', expected: '5', got: '6', hidden: false, pass: false })
    const secret = g.detail.tests.find((t) => t.name === 'secret')!
    expect(secret).toEqual({ name: 'secret', hidden: true, pass: false })
    expect(JSON.stringify(g)).not.toContain('LEAK')
    expect(JSON.stringify(g.detail.tests.filter((t) => t.hidden))).not.toMatch(/add\(10/)
  })
  it('feedback: a table, the first failing test with got and expected, and the explanation only on a full pass', () => {
    const fail = gradeCode(cfg(), { source: 's', results: [{ name: 'small', pass: false, got: '6' }, ...pass(['negative', 'secret', 'secret zero'])] }, 'EXPLAIN-ME')
    expect(fail.feedbackMd).toContain('**3 of 4 tests pass.**')
    expect(fail.feedbackMd).toContain('| small | Failed |')
    expect(fail.feedbackMd).toContain('| secret (hidden) | Passed |')
    expect(fail.feedbackMd).toContain('First failing test: small')
    expect(fail.feedbackMd).toContain('Expected: `5`')
    expect(fail.feedbackMd).toContain('Got: `6`')
    expect(fail.feedbackMd).not.toContain('EXPLAIN-ME')
    const ok = gradeCode(cfg(), { source: 's', results: pass(ALL) }, 'EXPLAIN-ME')
    expect(ok.feedbackMd).toContain('**All 4 tests pass.**')
    expect(ok.feedbackMd).toContain('EXPLAIN-ME')
    const hiddenFail = gradeCode(cfg(), { source: 's', results: [...pass(['small', 'negative', 'secret zero']), { name: 'secret', pass: false }] })
    expect(hiddenFail.feedbackMd).toContain('A hidden test failed')
    expect(hiddenFail.feedbackMd).not.toContain('add(10')
    const err = gradeCode(cfg(), { source: 's', results: [{ name: 'small', pass: false, error: 'NameError: x (line 2)' }, ...pass(['negative', 'secret', 'secret zero'])] })
    expect(err.feedbackMd).toContain('Problem: NameError: x (line 2)')
  })
  it('rejects malformed submissions', () => {
    const c = cfg()
    const bad = (s: unknown): string => {
      try { parseCodeSubmission(c, s) } catch (e) { return (e as Error).message }
      return 'NO ERROR'
    }
    expect(bad(null)).toMatch(/needs/)
    expect(bad('code')).toMatch(/needs/)
    expect(bad({ results: [] })).toMatch(/source/)
    expect(bad({ source: 5, results: [] })).toMatch(/source/)
    expect(bad({ source: 's' })).toMatch(/list of test results/)
    expect(bad({ source: 's', results: 'all' })).toMatch(/list/)
    expect(bad({ source: 'x'.repeat(CODE_MAX_SOURCE_CHARS + 1), results: [] })).toMatch(/too long/)
    expect(bad({ source: 's', results: [null] })).toMatch(/object/)
    expect(bad({ source: 's', results: [{ name: 'invented', pass: true }] })).toMatch(/Unknown test "invented"/)
    expect(bad({ source: 's', results: [{ name: 'small', pass: true }, { name: 'small', pass: true }] })).toMatch(/twice/)
    expect(bad({ source: 's', results: [{ name: 'small', pass: 'yes' }] })).toMatch(/true or false/)
    expect(bad({ source: 's', results: [{ name: 'small', pass: true, got: 5 }] })).toMatch(/text/)
    expect(bad({ source: 's', results: [{ name: 'small', pass: true, error: {} }] })).toMatch(/text/)
    expect(bad({ source: 's', results: [...pass(ALL), { name: 'extra', pass: true }] })).toMatch(/More test results/)
    expect(bad({ source: 's', results: pass(ALL) })).toBe('NO ERROR')
  })
  it('trims over-long got and error text', () => {
    const r = parseCodeSubmission(cfg(), { source: 's', results: [{ name: 'small', pass: false, got: 'g'.repeat(9000), error: 'e'.repeat(9000) }] }).results[0]
    expect(r.got!.length).toBeLessThanOrEqual(2000)
    expect(r.error!.length).toBeLessThanOrEqual(2000)
  })
})

// ───────────────────────── through the real services ─────────────────────────

let dir: string
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'code-instr-'))
  configureStudyPaths({ dataDir: dir, builtinDir: mkdtempSync(join(tmpdir(), 'code-instr-b-')) })
  configureStore({ dir })
  setLlmForTests(null)
  resetJobsForTests()
})

const codeItem = (over: Partial<InstrumentItem> = {}): InstrumentItem => ({
  id: 'c1', moduleId: 'getting-started', difficulty: 'basic', tags: [], title: 'Add', type: 'instrument', instrument: 'code', promptMd: 'Add two numbers.', config: cfg(), explainMd: 'Use the plus operator.', ...over
})

describe('code: main-process grader through answer()', () => {
  it('is registered, with a guide and the right metadata', () => {
    expect(getInstrument('code')).toBe(code)
    expect(code.info.grading).toBe('computed')
    expect(code.promptGuide).toContain('"entry"')
  })
  it('records a full pass, a partial score and rejects malformed submissions without recording', async () => {
    const s = await createEmptyPack('Code', 'skill')
    const id = s.manifest.id
    await saveItem(id, codeItem())
    const full = await answer(id, 'c1', { type: 'instrument', instrument: 'code', submission: { source: 'def add(a,b): return a+b', results: pass(ALL) } })
    expect(full).toMatchObject({ score: 1, pass: true, gradedBy: 'auto' })
    expect(full.feedbackMd).toContain('Use the plus operator.')
    const partial = await answer(id, 'c1', { type: 'instrument', instrument: 'code', submission: { source: 'x', results: pass(['small']) } })
    expect(partial.score).toBe(0.25)
    expect(partial.pass).toBe(false)
    // three of four tests: a high score, but not a pass: "Passed" next to a failing test would mislead (the mock says the same)
    const three = await answer(id, 'c1', { type: 'instrument', instrument: 'code', submission: { source: 'x', results: pass(ALL.slice(0, 3)) } })
    expect(three.score).toBe(0.75)
    expect(three.pass).toBe(false)
    expect(rendererCode.mockGrade!(codeItem(), { source: 'x', results: pass(ALL.slice(0, 3)) })).toMatchObject({ score: 0.75, pass: false })
    const before = JSON.stringify(loadPack(id))
    await expect(answer(id, 'c1', { type: 'instrument', instrument: 'code', submission: { source: 'x', results: [{ name: 'nope', pass: true }] } })).rejects.toThrow(/Unknown test/)
    await expect(answer(id, 'c1', { type: 'instrument', instrument: 'code', submission: 'passed' })).rejects.toThrow()
    expect(JSON.stringify(loadPack(id))).toBe(before)
  })
  it('a learner cannot raise the score by claiming results for tests the item does not have, or twice', async () => {
    const s = await createEmptyPack('Code', 'skill')
    await saveItem(s.manifest.id, codeItem())
    const many = Array.from({ length: 10 }, (_, i) => ({ name: `fake ${i}`, pass: true }))
    await expect(answer(s.manifest.id, 'c1', { type: 'instrument', instrument: 'code', submission: { source: 'x', results: many } })).rejects.toThrow()
    await expect(answer(s.manifest.id, 'c1', { type: 'instrument', instrument: 'code', submission: { source: 'x', results: [{ name: 'small', pass: true }, { name: 'small', pass: true }] } })).rejects.toThrow(/twice/)
  })
  it('saveItem refuses an invalid code config and keeps the cleaned one', async () => {
    const s = await createEmptyPack('Code', 'skill')
    await expect(saveItem(s.manifest.id, codeItem({ config: { language: 'ruby' } }))).rejects.toThrow()
    const r = validateItems([codeItem({ id: 'bad', config: { language: 'python', solution: '', tests: [] } })], ['getting-started'], [], 'items')
    expect(r.ok).toHaveLength(0)
    expect(r.issues.some((i) => i.severity === 'error')).toBe(true)
    const good = validateItems([codeItem({ config: { ...cfg(), timeLimitMs: 10 } })], ['getting-started'], [], 'items')
    expect((good.ok[0] as InstrumentItem).config).toMatchObject({ timeLimitMs: 200 })
  })
})

describe('code: prompt guide and Studio generation', () => {
  it('the examples in the guide are valid items', () => {
    const lines = code.promptGuide.split('\n').filter((l) => l.startsWith('{"type":"instrument"'))
    expect(lines).toHaveLength(2)
    const langs: string[] = []
    for (const l of lines) {
      const item = JSON.parse(l) as InstrumentItem
      const v = validateCodeConfig(item.config, 'guide')
      expect(v.issues.filter((i) => i.severity === 'error'), l.slice(0, 60)).toEqual([])
      expect(v.ok).not.toBeNull()
      langs.push(v.ok!.language)
      expect(item.explainMd).toBeTruthy()
    }
    expect(langs.sort()).toEqual(['javascript', 'python'])
  })
  it('the fake engine entry is a valid config', () => {
    const f = FAKE_INSTRUMENT_ITEMS.code(3)
    expect(validateCodeConfig(f.config, 'f').issues.filter((i) => i.severity === 'error')).toEqual([])
  })
  it('Pack Studio writes code items with the fake engine and they validate', async () => {
    setLlmForTests({ available: async () => true, complete: async (s, u) => fakeComplete(s, u) } satisfies Llm)
    const brief: PackBrief = { topic: 'Python', goal: 'skill', material: '', urls: [], level: 'new', depth: 'quick', emphasis: '' }
    const outline: PackOutline = {
      title: 'Py', subtitle: 's', description: 'd', icon: 'Code', accent: '#123456',
      modules: [{ id: 'basics', title: 'Basics', summary: 's', lessons: [{ title: 'Functions', summary: 'f', minutes: 5 }], itemPlan: { 'instrument:code': 2 } }],
      instruments: [{ id: 'code', purpose: 'Write small functions' }], customSpecs: []
    }
    const queued = await generatePack(brief, outline)
    const job = await waitForJob(queued.id)
    expect(job.state).toBe('done')
    const step = job.steps.find((x) => x.key.endsWith(':instrument:code'))!
    expect(step.state).toBe('done')
    const pack = loadPack(queued.packId!)
    const items = pack.items.filter((i): i is InstrumentItem => i.type === 'instrument' && i.instrument === 'code')
    expect(items).toHaveLength(2)
    expect(validatePackData(pack).filter((i) => i.severity === 'error')).toEqual([])
  })
})

describe('code: renderer registration', () => {
  it('is not offered in quick sets, and its sample submission grades as a full pass in the mock', () => {
    expect(rendererCode.quick).toBe(false)
    const item = codeItem()
    const sub = rendererCode.sampleSubmission!(item)
    expect(rendererCode.mockGrade!(item, sub)).toMatchObject({ score: 1, gradedBy: 'auto' })
    expect(() => rendererCode.mockGrade!(item, { nope: 1 })).toThrow()
    expect(rendererCode.checkConfig!(cfg()).filter((i) => i.severity === 'error')).toEqual([])
    expect(rendererCode.checkConfig!({}).some((i) => i.severity === 'error')).toBe(true)
    expect(validateCodeConfig(rendererCode.defaultConfig(), 'd').ok).not.toBeNull()
  })
})
