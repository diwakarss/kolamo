// Custom tools: the widget SDK, the generation pipeline (write -> scan -> live check -> one repair -> items), amend with
// history and revert, the fallback when a tool cannot be written, structural config checks, removal rules, export/import,
// and the main <-> renderer live-check orchestration. The live check itself is proven in a real browser by
// scripts/verify-sealed-frame.cjs; here it is a scripted verifier.
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { CustomInstrument, InstrumentItem, PackBrief, PackOutline } from '../src/shared/pack'
import { CUSTOM_HISTORY_MAX, CUSTOM_HISTORY_MAX_BYTES, capHistory, configShapeIssues, versionOf } from '../src/shared/customTools'
import { parseFrameMessage, scanCustomInstrumentHtml, validateCustomInstrumentHtml } from '../src/shared/instruments'
import { REFERENCE_TOOLS } from '../src/shared/referenceTools'
import { TOOL_BASE_CSS, TOOL_SDK_JS, TOOL_THEME_VARS, injectToolSdk } from '../src/shared/toolSdk'
import { configureStore } from '../src/main/services/store'
import { configureStudyPaths } from '../src/main/study/paths'
import { setLlmForTests, type Llm } from '../src/main/study/llm'
import { fakeComplete } from '../src/main/study/fakeLlm'
import { resetJobsForTests, waitForJob } from '../src/main/studio/jobs'
import { generatePack, moreItems } from '../src/main/studio/generator'
import { generateInstrument, staticToolProblems } from '../src/main/studio/customInstrument'
import { handleVerifyResponse, liveCheckTool, setToolVerifierForTests } from '../src/main/studio/toolVerifier'
import { approxTokens, parseToolReply, toolPrompt } from '../src/main/studio/toolPrompts'
import { createEmptyPack, deleteCustomInstrument, importPackText, loadPack, parseImportedPack, revertCustomInstrument, saveCustomInstrument, saveItem, serializePack } from '../src/main/study/packStore'
import { validateCustomInstrument, validateItems, validatePackData } from '../src/main/study/validate'
import { handlers } from '../src/main/study/ipc'

const brief: PackBrief = { topic: 'Guitar notes', goal: 'skill', material: '', urls: [], level: 'new', depth: 'quick', emphasis: '' }
const fake: Llm = { available: async () => true, complete: async (s, u) => fakeComplete(s, u) }
const body = '## Heading\n' + 'Real content about the mechanism. '.repeat(40)

beforeEach(() => {
  const dir = mkdtempSync(join(tmpdir(), 'custom-tools-'))
  configureStudyPaths({ dataDir: dir, builtinDir: mkdtempSync(join(tmpdir(), 'custom-tools-b-')) })
  configureStore({ dir })
  resetJobsForTests()
  setToolVerifierForTests(null)
  setLlmForTests(fake)
})

// ───────────────────────── the SDK, run in a stub environment ─────────────────────────

interface Env { posted: any[]; tool: any; root: { attrs: Record<string, string>; vars: Record<string, string> }; fire(type: string, ev?: object): void; message(data: unknown, source?: unknown): void; flush(): void; errors: string[] }

function bootSdk(opts: { theme?: 'light' | 'dark'; accent?: string; grading?: string; height?: number } = {}): Env {
  const posted: any[] = []
  const listeners: Record<string, ((e: any) => void)[]> = {}
  const timers: (() => void)[] = []
  const rafs: (() => void)[] = []
  const root = { attrs: {} as Record<string, string>, vars: {} as Record<string, string> }
  const parent = { postMessage: (m: unknown) => posted.push(m) }
  const body = { getBoundingClientRect: () => ({ height: opts.height ?? 120 }), innerText: 'hello', querySelectorAll: () => [] }
  const document = { readyState: 'loading', body, documentElement: { setAttribute: (k: string, v: string) => (root.attrs[k] = v), style: { setProperty: (k: string, v: string) => (root.vars[k] = v) } }, querySelectorAll: () => [1, 2, 3] }
  const win: Record<string, unknown> = { addEventListener: (t: string, f: (e: any) => void) => (listeners[t] ??= []).push(f) }
  const code = TOOL_SDK_JS.replace('__BOOT__', JSON.stringify({ theme: opts.theme ?? 'light', accent: opts.accent ?? '', grading: opts.grading ?? '' }))
  new Function('window', 'document', 'parent', 'getComputedStyle', 'requestAnimationFrame', 'ResizeObserver', 'setTimeout', 'TextEncoder', code)(
    win, document, parent, () => ({ marginTop: '0', marginBottom: '0' }), (f: () => void) => rafs.push(f), undefined, (f: () => void) => timers.push(f), TextEncoder
  )
  const errors: string[] = []
  return {
    posted, tool: win.tool, root, errors,
    fire: (type, ev = {}) => (listeners[type] ?? []).forEach((f) => f(ev)),
    message: (data, source = parent) => (listeners.message ?? []).forEach((f) => f({ data, source })),
    flush: () => {
      for (let i = 0; i < 5 && (timers.length || rafs.length); i++) {
        timers.splice(0).forEach((f) => f())
        rafs.splice(0).forEach((f) => f())
      }
    }
  }
}

describe('widget SDK', () => {
  it('calls ready by itself after the document loads, once, even when the author also calls it', () => {
    const e = bootSdk()
    e.fire('load')
    e.flush()
    expect(e.posted.filter((m) => m.t === 'ready')).toHaveLength(1)
    const f = bootSdk()
    f.tool.ready()
    f.fire('load')
    f.flush()
    expect(f.posted.filter((m) => m.t === 'ready')).toHaveLength(1)
  })

  it('applies the theme and accent before and after init, and hands init to handlers registered before or after it', () => {
    const e = bootSdk({ theme: 'dark', accent: '#0d9488' })
    expect(e.root.attrs['data-theme']).toBe('dark')
    expect(e.root.vars['--accent']).toBe('#0d9488')
    const seen: any[] = []
    e.tool.onInit((i: any) => seen.push(['early', i.config]))
    e.message({ t: 'init', config: { a: 1 }, theme: 'light', accent: '#c026d3', saved: { x: 2 } })
    e.tool.onInit((i: any) => seen.push(['late', i.saved]))
    expect(seen).toEqual([['early', { a: 1 }], ['late', { x: 2 }]])
    expect(e.root.attrs['data-theme']).toBe('light')
    expect(e.root.vars['--accent']).toBe('#c026d3')
    expect(e.root.vars['--on-accent']).toBe('#ffffff')
    expect(e.tool.config).toEqual({ a: 1 })
  })

  it('ignores messages that do not come from the parent and rejects a hostile accent', () => {
    const e = bootSdk()
    let called = 0
    e.tool.onInit(() => called++)
    e.message({ t: 'init', config: {}, theme: 'dark', accent: 'red; background:url(http://x)' }, { not: 'parent' })
    expect(called).toBe(0)
    e.message({ t: 'init', config: {}, theme: 'dark', accent: 'red; background:url(http://x)' })
    expect(called).toBe(1)
    expect(e.root.vars['--accent']).toBeUndefined()
  })

  it('caps saved state at 50 KB and posts small state', () => {
    const e = bootSdk()
    e.tool.saveState({ ok: true })
    expect(e.posted).toContainEqual({ t: 'state', state: { ok: true } })
    expect(() => e.tool.saveState({ big: 'x'.repeat(60_000) })).toThrow(/50 KB/)
    expect(() => e.tool.saveState(() => 1)).toThrow(/plain JSON/)
    expect(e.posted.filter((m) => m.t === 'state')).toHaveLength(1)
  })

  it('validates tool.submit: summary text, score 0..1, required score for computed tools, and what it posts is a valid frame message', () => {
    const e = bootSdk({ grading: 'computed' })
    expect(() => e.tool.submit({ submission: {}, score: 1 })).toThrow(/summary/)
    expect(() => e.tool.submit({ submission: {}, summary: 'x', score: 2 })).toThrow(/0 to 1/)
    expect(() => e.tool.submit({ submission: {}, summary: 'x', score: NaN })).toThrow(/0 to 1/)
    expect(() => e.tool.submit({ submission: {}, summary: 'x' })).toThrow(/score/)
    expect(() => e.tool.submit({ submission: () => 1, summary: 'x', score: 1 })).toThrow(/plain JSON/)
    expect(() => e.tool.submit(null)).toThrow()
    e.tool.submit({ submission: { a: 1 }, score: 0.5, summary: 'Half right' })
    const sent = e.posted.find((m) => m.t === 'submit')
    expect(parseFrameMessage(sent)).toEqual({ t: 'submit', submission: { a: 1 }, score: 0.5, summary: 'Half right' })
    const j = bootSdk({ grading: 'judged' })
    j.tool.submit({ submission: null, summary: 'Sorted cards' })
    expect(parseFrameMessage(j.posted.find((m) => m.t === 'submit'))).toEqual({ t: 'submit', submission: null, summary: 'Sorted cards' })
  })

  it('resizes on its own after ready and on tool.resize(), without repeating the same height', () => {
    const e = bootSdk({ height: 240 })
    e.fire('load')
    e.flush()
    expect(e.posted.filter((m) => m.t === 'resize')).toEqual([{ t: 'resize', height: 240 }])
    e.tool.resize()
    e.flush()
    expect(e.posted.filter((m) => m.t === 'resize')).toHaveLength(1)
  })

  it('reports uncaught errors and answers the live check probe and selfTest', async () => {
    const e = bootSdk()
    e.fire('error', { message: 'x is not defined', lineno: 7 })
    expect(e.posted).toContainEqual({ t: 'error', message: 'x is not defined (line 7)' })
    e.message({ t: 'probe' })
    const probe = e.posted.find((m) => m.t === 'probe-result')
    expect(parseFrameMessage(probe)).toMatchObject({ t: 'probe-result', height: 120, text: 5, controls: 3, errors: 1 })
    e.message({ t: 'selftest' })
    await Promise.resolve()
    expect(parseFrameMessage(e.posted.find((m) => m.t === 'selftest-result'))).toMatchObject({ ok: true, absent: true })
    e.tool.selfTest = () => ({ ok: false, message: 'wrong scoring' })
    e.message({ t: 'selftest' })
    await new Promise((r) => setTimeout(r, 0))
    expect(parseFrameMessage(e.posted.filter((m) => m.t === 'selftest-result')[1])).toMatchObject({ ok: false, message: 'wrong scoring' })
  })

  it('a selfTest cannot submit or save for real', async () => {
    const e = bootSdk({ grading: 'computed' })
    e.tool.selfTest = () => {
      const m = e.tool.submit({ submission: {}, score: 1, summary: 's' })
      e.tool.saveState({ a: 1 })
      return { ok: m.score === 1 }
    }
    e.message({ t: 'selftest' })
    await new Promise((r) => setTimeout(r, 0))
    expect(e.posted.some((m) => m.t === 'submit' || m.t === 'state')).toBe(false)
    expect(e.posted.find((m) => m.t === 'selftest-result')).toMatchObject({ ok: true })
  })

  it('injects before the author code, in the head, for full documents, fragments and head-less documents', () => {
    const full = injectToolSdk('<!doctype html><html><head><title>x</title></head><body><script>tool.onInit(function(){})</script></body></html>', { theme: 'dark', accent: '#123456', grading: 'computed' })
    expect(full.indexOf('id="tool-sdk"')).toBeLessThan(full.indexOf('tool.onInit'))
    expect(full.indexOf('<head>')).toBeLessThan(full.indexOf('id="tool-sdk-css"'))
    expect(full).toContain('"theme":"dark"')
    expect(full).toContain('"grading":"computed"')
    const noHead = injectToolSdk('<!doctype html><html><body>hi</body></html>')
    expect(noHead).toMatch(/<html><head><meta charset="utf-8"><style id="tool-sdk-css">/)
    const fragment = injectToolSdk('<div id="a">hi</div><script>1</script>')
    expect(fragment.startsWith('<head>')).toBe(true)
    expect(fragment.endsWith('<div id="a">hi</div><script>1</script>')).toBe(true)
    // a hostile accent cannot break out of the boot JSON
    expect(injectToolSdk('<html></html>', { accent: '</script><script>alert(1)</script>' })).not.toContain('</script><script>alert')
  })

  it('documents the theme variables it defines, and the SDK itself passes the safety scan', () => {
    for (const v of TOOL_THEME_VARS) expect(TOOL_BASE_CSS).toContain(`${v}:`)
    expect(TOOL_SDK_JS).not.toMatch(/<\/script/i)
    expect(scanCustomInstrumentHtml(injectToolSdk('<!doctype html><html><body>x</body></html>'))).toEqual([])
  })

  it('the safety scan also rejects eval, new Function and string timers (they cannot run in the sealed frame anyway)', () => {
    for (const bad of ['eval("1")', 'new Function("return 1")', 'setTimeout("go()", 10)', 'window.eval("1")']) expect(scanCustomInstrumentHtml(`<script>${bad}</script>`).length, bad).toBeGreaterThan(0)
    for (const ok of ['retrieval(1)', 'evaluate(1)', 'setTimeout(function(){}, 10)', 'var medieval = 1', 'x.evalue(1)']) expect(scanCustomInstrumentHtml(`<script>${ok}</script>`), ok).toEqual([])
  })

  it('new frame messages are validated strictly', () => {
    expect(parseFrameMessage({ t: 'error', message: 'x'.repeat(900) })).toEqual({ t: 'error', message: 'x'.repeat(300) })
    expect(parseFrameMessage({ t: 'error', message: 1 })).toBeNull()
    expect(parseFrameMessage({ t: 'error', message: 'x', extra: 1 })).toBeNull()
    expect(parseFrameMessage({ t: 'probe-result', height: -1, text: 0, controls: 0, errors: 0 })).toBeNull()
    expect(parseFrameMessage({ t: 'selftest-result', ok: 'yes', absent: false, message: '' })).toBeNull()
  })
})

// ───────────────────────── reference tools ─────────────────────────

describe('reference tools', () => {
  const fixture = (f: string): string => readFileSync(join(__dirname, 'fixtures', 'tools', f), 'utf8')
  it('the generated module matches the fixtures (run node scripts/gen-reference-tools.cjs when this fails)', () => {
    expect(REFERENCE_TOOLS.fretboard.html).toBe(fixture('fretboard-note.html'))
    expect(REFERENCE_TOOLS.sort.html).toBe(fixture('sort-cards.html'))
    expect(REFERENCE_TOOLS.ratio.html).toBe(fixture('ratio-explorer.html'))
  })
  it('all three pass the validator, the static tool checks and use the SDK only', () => {
    for (const t of Object.values(REFERENCE_TOOLS)) {
      expect(validateCustomInstrumentHtml(t.html).filter((i) => i.severity === 'error'), t.id).toEqual([])
      expect(validateCustomInstrument(t, t.id).issues.filter((i) => i.severity === 'error'), t.id).toEqual([])
      expect(staticToolProblems({ title: t.title, description: t.description, configGuide: t.configGuide!, exampleConfigs: t.exampleConfigs!, html: t.html }, t.grading), t.id).toEqual([])
      expect(t.html).not.toMatch(/postMessage/)
      expect(t.html.length).toBeLessThan(12_000)
      for (const c of t.exampleConfigs ?? []) expect(configShapeIssues(c, t.exampleConfigs), t.id).toEqual([])
    }
  })
  it('cover the three grading modes', () => {
    expect(Object.values(REFERENCE_TOOLS).map((t) => t.grading).sort()).toEqual(['computed', 'judged', 'self'])
  })
})

// ───────────────────────── prompt ─────────────────────────

describe('generation prompt', () => {
  it('carries the SDK, the theme variables, the hard rules, the grading mode, the topic, the config contract and one full example', () => {
    const p = toolPrompt({ topic: 'Guitar notes', title: 'Fretboard', spec: 'name the note', grading: 'computed' })
    for (const must of ['tool.onInit', 'tool.submit', 'tool.selfTest', '--accent', '--good', 'GRADING MODE: computed', 'Guitar notes', 'exampleConfigs', 'configGuide', 'No network', 'Keyboard operable', 'Deterministic scoring', 'ONE tool, MANY items', '360 px to 900 px']) expect(p.user, must).toContain(must)
    expect(p.user).toContain(REFERENCE_TOOLS.fretboard.html.trim()) // one in full
    expect(p.user).not.toContain(REFERENCE_TOOLS.sort.html.trim()) // the others in words
    expect(p.user).toContain(REFERENCE_TOOLS.ratio.description)
    expect(p.user).toContain('<<<TOOL BRIEF') // the brief is untrusted data
    // reported in the build summary
    expect(approxTokens(p)).toBeGreaterThan(3000)
    expect(approxTokens(p)).toBeLessThan(7000)
  })
  it('parses the delimited reply and the JSON fallback, and explains what is wrong', () => {
    const ok = parseToolReply('===META===\n{"title":"T","description":"d","configGuide":"g","exampleConfigs":[{"a":1}]}\n===HTML===\n<!doctype html><p>x</p>\n===END===')
    expect(ok).toMatchObject({ title: 'T', configGuide: 'g', exampleConfigs: [{ a: 1 }], html: '<!doctype html><p>x</p>' })
    expect(parseToolReply('{"title":"T","html":"<p>x</p>","exampleConfigs":[{}]}').html).toBe('<p>x</p>')
    expect(() => parseToolReply('hello')).toThrow(/format/)
    expect(() => parseToolReply('===HTML===\n<p/>\n===END===')).toThrow(/META/)
    expect(() => parseToolReply('===META===\n{oops\n===HTML===\n<p/>\n===END===')).toThrow(/not valid JSON/)
  })
})

// ───────────────────────── generation ─────────────────────────

const okLive = (): void => setToolVerifierForTests(async (r) => ({ available: true, ok: true, failures: [], notes: [`Loaded with ${r.configs.length} configs; no errors`, 'selfTest passed'] }))
/** A scripted verifier that fails documents containing "boom" the way the real live check would. */
const realisticLive = (): { calls: number } => {
  const st = { calls: 0 }
  setToolVerifierForTests(async (r) => {
    st.calls++
    return r.html.includes('boom') ? { available: true, ok: false, failures: ['config 1 {"string":3,"fret":5} (360 px, light): the tool reported an error: boom: the tool crashes while starting'], notes: [] } : { available: true, ok: true, failures: [], notes: ['Loaded with configs; no errors; rendered; selfTest passed'] }
  })
  return st
}

class Spy implements Llm {
  prompts: string[] = []
  async available(): Promise<boolean> { return true }
  async complete(s: string, u: string): Promise<string> {
    this.prompts.push(u)
    return fakeComplete(s, u)
  }
  get tools(): string[] { return this.prompts.filter((p) => p.includes('Write ONE interactive tool') || p.includes('Change an existing interactive tool')) }
}

const toolOutline = (spec = 'Show a marked fretboard position; the learner names the note.', over: Partial<PackOutline> = {}): PackOutline => ({
  title: 'Guitar', subtitle: 's', description: 'd', icon: 'Music', accent: '#0d9488',
  modules: [{ id: 'neck', title: 'The neck', summary: 's', lessons: [{ title: 'Strings', summary: 'f', minutes: 5 }], itemPlan: { recall: 2, 'instrument:custom:fretboard': 3 } }],
  instruments: [{ id: 'custom:fretboard', purpose: 'Name notes on the neck' }],
  customSpecs: [{ id: 'custom:fretboard', title: 'Fretboard note finder', spec, grading: 'computed' }], ...over
})
const lessonsJson = JSON.stringify({ lessons: [{ title: 'Strings', minutes: 5, difficulty: 'basic', bodyMd: body, keyPoints: ['a', 'b', 'c'], sources: [] }] })

/** The fake engine for the knowledge parts, scripted tool replies from fakeComplete. */
class Mixed extends Spy {
  async complete(s: string, u: string): Promise<string> {
    this.prompts.push(u)
    if (/Write \d+ lessons? for one module/.test(u)) return lessonsJson
    return fakeComplete(s, u)
  }
}

describe('generating a tool for a pack', () => {
  it('happy path: write, scan, live check, then practice items that reuse ONE tool with different configs', async () => {
    const llm = new Mixed()
    setLlmForTests(llm)
    okLive()
    const job = await waitForJob((await generatePack(brief, toolOutline())).id)
    expect(job.state).toBe('done')
    expect(llm.tools).toHaveLength(1) // no repair needed: one call per tool
    const get = (k: string) => job.steps.find((s) => s.key === k)!
    expect(get('tool:custom:fretboard').state).toBe('done')
    expect(get('tool:custom:fretboard:write').state).toBe('done')
    expect(get('tool:custom:fretboard:scan').state).toBe('done')
    expect(get('tool:custom:fretboard:live').state).toBe('done')
    expect(get('tool:custom:fretboard:repair')).toMatchObject({ state: 'done', detail: 'Not needed' })
    expect(get('neck:instrument:custom:fretboard').state).toBe('done')
    const pack = loadPack(job.packId!)
    const tool = pack.customInstruments[0]
    expect(tool).toMatchObject({ id: 'custom:fretboard', origin: 'generated', grading: 'computed' })
    expect(tool.configGuide).toMatch(/string/)
    expect(tool.exampleConfigs).toHaveLength(3)
    expect(tool.verified).toMatchObject({ ok: true })
    const items = pack.items.filter((i): i is InstrumentItem => i.type === 'instrument')
    expect(items).toHaveLength(3)
    expect(items.every((i) => i.instrument === 'custom:fretboard' && configShapeIssues(i.config, tool.exampleConfigs).length === 0)).toBe(true)
    expect(new Set(items.map((i) => JSON.stringify(i.config))).size).toBeGreaterThan(1) // different configs
    expect(validatePackData(pack).filter((i) => i.severity === 'error')).toEqual([])
    // the item prompt carried the config contract
    const itemPrompt = llm.prompts.find((p) => p.includes('that use the instrument "custom:fretboard"'))!
    expect(itemPrompt).toContain('CONFIG (a JSON object')
    expect(itemPrompt).toContain('EXAMPLE CONFIGS')
  })

  it('the live check receives every example config', async () => {
    okLive()
    let seen: unknown[] = []
    setToolVerifierForTests(async (r) => { seen = r.configs; return { available: true, ok: true, failures: [], notes: ['ok'] } })
    const job = await waitForJob((await generatePack(brief, toolOutline())).id)
    expect(job.state).toBe('done')
    expect(seen).toEqual(REFERENCE_TOOLS.fretboard.exampleConfigs)
  })

  it('a static-scan failure feeds ONE repair attempt with the precise failure text, and the repaired tool is saved', async () => {
    const llm = new Mixed()
    setLlmForTests(llm)
    const live = realisticLive()
    const job = await waitForJob((await generatePack(brief, toolOutline('Name the note. [fake:scan-fail]'))).id)
    expect(job.state).toBe('done')
    expect(llm.tools).toHaveLength(2)
    expect(llm.tools[1]).toContain('REPAIR REQUEST')
    expect(llm.tools[1]).toMatch(/uses fetch\(\): custom instruments cannot use the network/)
    expect(llm.tools[1]).toMatch(/html:line \d+/) // where
    expect(live.calls).toBe(1) // the live check ran only for the document that passed the scan
    expect(job.steps.find((s) => s.key === 'tool:custom:fretboard:repair')).toMatchObject({ state: 'done', detail: 'The corrected version passed' })
    expect(job.steps.find((s) => s.key === 'tool:custom:fretboard:scan')?.state).toBe('done')
    expect(loadPack(job.packId!).customInstruments[0].html).not.toContain('fetch(')
  })

  it('a live-check failure feeds ONE repair attempt carrying the browser failure text', async () => {
    const llm = new Mixed()
    setLlmForTests(llm)
    const live = realisticLive()
    const job = await waitForJob((await generatePack(brief, toolOutline('Name the note. [fake:live-fail]'))).id)
    expect(job.state).toBe('done')
    expect(live.calls).toBe(2)
    expect(llm.tools).toHaveLength(2)
    expect(llm.tools[1]).toContain('Live check: config 1')
    expect(llm.tools[1]).toContain('boom: the tool crashes while starting')
    expect(loadPack(job.packId!).customInstruments[0].html).not.toContain('boom')
    expect(loadPack(job.packId!).customInstruments[0].verified?.ok).toBe(true)
  })

  it('double failure: the pack is not left with a hole. Its planned items become explain and recall items, the tool is not listed, and the steps say so', async () => {
    const llm = new Mixed()
    setLlmForTests(llm)
    okLive()
    const job = await waitForJob((await generatePack(brief, toolOutline('Name the note. [fake:always-fail]'))).id)
    expect(job.state).toBe('done')
    expect(llm.tools).toHaveLength(2) // the write and exactly one repair
    const get = (k: string) => job.steps.find((s) => s.key === k)!
    expect(get('tool:custom:fretboard').state).toBe('failed')
    expect(get('tool:custom:fretboard').detail).toMatch(/standard question types instead/)
    expect(get('tool:custom:fretboard:scan').state).toBe('failed')
    expect(get('tool:custom:fretboard:repair').state).toBe('failed')
    expect(get('neck:instrument:custom:fretboard')).toMatchObject({ state: 'done' })
    expect(get('neck:instrument:custom:fretboard').detail).toMatch(/standard question types instead/)
    const pack = loadPack(job.packId!)
    expect(pack.customInstruments).toEqual([])
    expect(pack.manifest.instruments.some((u) => u.id.startsWith('custom:'))).toBe(false)
    const types = pack.items.map((i) => i.type)
    expect(types.filter((t) => t === 'instrument')).toHaveLength(0)
    expect(types.length).toBeGreaterThanOrEqual(3) // recall 2 planned + the 3 replaced
    expect(types).toContain('explain')
    expect(llm.prompts.some((p) => p.includes('that use the instrument "custom:fretboard"'))).toBe(false)
    expect(validatePackData(pack).filter((i) => i.severity === 'error')).toEqual([])
    expect(job.steps.find((s) => s.key === 'validate')?.state).toBe('done')
  })

  it('with no window to run the live check in, the tool is saved as unverified and the step says it could not be live-checked', async () => {
    const llm = new Mixed()
    setLlmForTests(llm)
    // default verifier: no Electron window in tests
    const job = await waitForJob((await generatePack(brief, toolOutline())).id)
    expect(job.state).toBe('done')
    expect(job.steps.find((s) => s.key === 'tool:custom:fretboard:live')?.detail).toMatch(/Could not be live-checked.*saved as unverified/)
    const tool = loadPack(job.packId!).customInstruments[0]
    expect(tool.verified).toBeUndefined()
    expect(job.steps.find((s) => s.key === 'tool:custom:fretboard')?.detail).toMatch(/not live-checked|Could not be live-checked/)
  })

  it('items that do not follow the tool\'s config contract are dropped, with one repair that shows the contract', async () => {
    okLive()
    const llm = new Mixed()
    let item = 0
    llm.complete = async (s: string, u: string) => {
      llm.prompts.push(u)
      if (/Write \d+ lessons? for one module/.test(u)) return lessonsJson
      if (u.includes('that use the instrument "custom:fretboard"')) {
        item++
        const config = item === 1 ? { note: 'C' } : { string: 2, fret: item }
        return JSON.stringify({ items: [{ title: `Find it ${item}`, promptMd: 'Name the note', config }] })
      }
      return fakeComplete(s, u)
    }
    setLlmForTests(llm)
    const job = await waitForJob((await generatePack(brief, toolOutline('x', { modules: [{ id: 'neck', title: 'The neck', summary: 's', lessons: [{ title: 'Strings', summary: 'f', minutes: 5 }], itemPlan: { 'instrument:custom:fretboard': 1 } }] }))).id)
    expect(job.state).toBe('done')
    const calls = llm.prompts.filter((p) => p.includes('that use the instrument "custom:fretboard"'))
    expect(calls).toHaveLength(2)
    expect(calls[1]).toMatch(/Every config must follow the tool's config guide/)
    const items = loadPack(job.packId!).items.filter((i): i is InstrumentItem => i.type === 'instrument')
    expect(items).toHaveLength(1)
    expect(items[0].config).toMatchObject({ string: 2 })
  })

  it('"More practice" for a custom tool writes items from its config guide', async () => {
    okLive()
    setLlmForTests(new Mixed())
    const made = await waitForJob((await generatePack(brief, toolOutline())).id)
    const before = loadPack(made.packId!).items.length
    const job = await waitForJob((await moreItems(made.packId!, 'neck', 'instrument:custom:fretboard', 2, 'high strings')).id)
    expect(job.state).toBe('done')
    expect(loadPack(made.packId!).items.length).toBe(before + 2)
  })
})

describe('with a real engine the requested spec is what drives generation (the fake engine ignores it, by design)', () => {
  const html = '<!doctype html><html><head><title>Zebra clock</title><style>body{font-family:sans-serif}</style></head><body><p id="zq">ZEBRA-MARKER</p><button id="go">Done</button><script>tool.onInit(function(i){document.getElementById("go").onclick=function(){tool.submit({submission:{ok:true},summary:"read the clock"})}});tool.selfTest=function(){return {ok:true}}</script></body></html>'
  const reply = `===META===\n${JSON.stringify({ title: 'Zebra clock', description: 'Read a striped clock.', configGuide: 'Fields: "hour" (number)', exampleConfigs: [{ hour: 1 }, { hour: 2 }, { hour: 3 }] })}\n===HTML===\n${html}\n===END===`
  it('the prompt carries the learner\'s description, the title, the topic and the grading mode, and two different specs give different prompts', () => {
    const a = toolPrompt({ topic: 'Telling time', title: 'Clock reader', spec: 'a striped analogue clock where the learner sets the hands', grading: 'judged' })
    const b = toolPrompt({ topic: 'Telling time', title: 'Clock reader', spec: 'a sundial the learner rotates to the sun', grading: 'judged' })
    expect(a.user).toContain('a striped analogue clock where the learner sets the hands')
    expect(a.user).toContain('Clock reader')
    expect(a.user).toContain('Telling time')
    expect(a.user).toContain('GRADING MODE: judged')
    expect(a.user).not.toContain('sundial')
    expect(b.user).toContain('sundial')
    expect(a.user).not.toBe(b.user)
  })
  it('generateInstrument sends the spec to the engine and saves what the ENGINE wrote, not a reference tool', async () => {
    okLive()
    const seen: string[] = []
    setLlmForTests({ available: async () => true, complete: async (_s, u) => { seen.push(u); return reply } })
    const s = await createEmptyPack('Clocks', 'skill')
    const job = await waitForJob((await generateInstrument(s.manifest.id, 'A striped analogue clock where the learner sets the hands', undefined, { title: 'Zebra clock', grading: 'judged' })).id)
    expect(job.state).toBe('done')
    expect(seen).toHaveLength(1)
    expect(seen[0]).toContain('A striped analogue clock where the learner sets the hands')
    expect(seen[0]).toContain('GRADING MODE: judged')
    const tool = loadPack(s.manifest.id).customInstruments[0]
    expect(tool.html).toContain('ZEBRA-MARKER')
    expect(tool.html).not.toContain(REFERENCE_TOOLS.fretboard.html.slice(200, 400))
    expect(tool).toMatchObject({ title: 'Zebra clock', grading: 'judged', origin: 'generated' })
    expect(tool.spec).toContain('striped analogue clock')
  })
  it('when the engine returns something that is not a tool, nothing is saved and nothing falls back to a reference tool', async () => {
    okLive()
    setLlmForTests({ available: async () => true, complete: async () => 'Sorry, I cannot do that.' })
    const s = await createEmptyPack('Clocks', 'skill')
    const job = await waitForJob((await generateInstrument(s.manifest.id, 'A clock', undefined, { title: 'Clock', grading: 'computed' })).id)
    expect(job.state).toBe('failed')
    expect(loadPack(s.manifest.id).customInstruments).toHaveLength(0)
  })
})

describe('generateInstrument (StudyApi): new tool, preview, amend', () => {
  it('a new tool is saved with its description as the purpose; preview mode returns it without saving', async () => {
    okLive()
    const s = await createEmptyPack('Tools', 'skill')
    const id = s.manifest.id
    const job = await waitForJob((await generateInstrument(id, 'A tool to name notes on a fretboard', undefined, { title: 'Fretboard drill', grading: 'computed' })).id)
    expect(job.state).toBe('done')
    const pack = loadPack(id)
    expect(pack.customInstruments).toHaveLength(1)
    expect(pack.customInstruments[0]).toMatchObject({ id: 'custom:fretboard-drill', title: 'Fretboard note finder'.length ? expect.any(String) : '' })
    expect(pack.manifest.instruments.find((u) => u.id === 'custom:fretboard-drill')?.purpose).toBe(pack.customInstruments[0].description)

    const p2 = await waitForJob((await generateInstrument(id, 'A card sorter', undefined, { title: 'Sorter', grading: 'judged', preview: true })).id)
    expect(p2.state).toBe('done')
    expect(p2.instrument).toMatchObject({ grading: 'judged', origin: 'generated' })
    expect(loadPack(id).customInstruments).toHaveLength(1) // not saved
    expect(p2.steps.at(-1)?.label).toBe('Prepare the preview')
  })

  it('amend: sends the current source and the note, returns a full replacement that passes the same checks, keeps the old version', async () => {
    okLive()
    const llm = new Spy()
    setLlmForTests(llm)
    const s = await createEmptyPack('Tools', 'skill')
    const id = s.manifest.id
    await waitForJob((await generateInstrument(id, 'note finder', undefined, { title: 'Finder', grading: 'computed' })).id)
    const v1 = loadPack(id).customInstruments[0]
    // an item that uses it
    await saveItem(id, { id: 'it1', moduleId: 'getting-started', difficulty: 'basic', tags: [], title: 'One', type: 'instrument', instrument: v1.id, promptMd: 'Name it', config: { string: 3, fret: 5 } })
    let configsSeen: unknown[] = []
    setToolVerifierForTests(async (r) => { configsSeen = r.configs; return { available: true, ok: true, failures: [], notes: ['ok'] } })
    const job = await waitForJob((await generateInstrument(id, 'The buttons are too small', v1.id)).id)
    expect(job.state).toBe('done')
    const amendPrompt = llm.tools.at(-1)!
    expect(amendPrompt).toContain('Change an existing interactive tool')
    expect(amendPrompt).toContain('The buttons are too small')
    expect(amendPrompt).toContain(v1.html.slice(0, 200))
    expect(configsSeen).toEqual(expect.arrayContaining([{ string: 3, fret: 5 }])) // the existing item's config is live-checked too
    const v2 = loadPack(id).customInstruments[0]
    expect(v2.html).not.toBe(v1.html)
    expect(v2.html).toContain('<!-- amended: The buttons are too small -->')
    expect(v2.id).toBe(v1.id)
    expect(v2.history).toHaveLength(1)
    expect(v2.history![0]).toMatchObject({ html: v1.html, note: 'Changed: The buttons are too small' })
  })

  it('an amend that fails the checks twice changes nothing', async () => {
    realisticLive()
    setLlmForTests(new Spy())
    const s = await createEmptyPack('Tools', 'skill')
    await waitForJob((await generateInstrument(s.manifest.id, 'finder', undefined, { title: 'Finder', grading: 'computed' })).id)
    const v1 = loadPack(s.manifest.id).customInstruments[0]
    const job = await waitForJob((await generateInstrument(s.manifest.id, 'make it better [fake:always-fail]', v1.id)).id)
    expect(job.state).toBe('failed')
    expect(job.error).toMatch(/could not be made to work/)
    expect(loadPack(s.manifest.id).customInstruments[0]).toEqual(v1)
  })

  it('refuses an unknown tool, an empty request and built-in packs', async () => {
    const s = await createEmptyPack('Tools', 'skill')
    await expect(generateInstrument(s.manifest.id, 'x', 'custom:nope')).rejects.toThrow(/Tool not found/)
    await expect(generateInstrument(s.manifest.id, '   ')).rejects.toThrow(/Describe/)
    await expect(generateInstrument('sql-server', 'x')).rejects.toThrow(/read-only/)
  })
})

// ───────────────────────── history, revert, removal, export ─────────────────────────

const tool = (n: number, over: Partial<CustomInstrument> = {}): CustomInstrument => ({
  ...REFERENCE_TOOLS.fretboard, id: 'custom:fretboard-note', origin: 'manual', html: REFERENCE_TOOLS.fretboard.html.replace('</body>', `<!-- v${n} --></body>`), ...over
})

describe('history and revert', () => {
  it('keeps at most 3 previous versions, newest first; the store owns history', async () => {
    const s = await createEmptyPack('H', 'skill')
    const id = s.manifest.id
    for (let n = 1; n <= 6; n++) await saveCustomInstrument(id, { ...tool(n), history: [{ at: 'x', title: 'forged', description: '', html: '<p>forged</p>', grading: 'self' }] as never })
    const t = loadPack(id).customInstruments[0]
    expect(t.html).toContain('<!-- v6 -->')
    expect(t.history).toHaveLength(CUSTOM_HISTORY_MAX)
    expect(t.history!.map((h) => /<!-- (v\d) -->/.exec(h.html)![1])).toEqual(['v5', 'v4', 'v3'])
    expect(JSON.stringify(t.history)).not.toContain('forged')
  })

  it('saving the same document again does not add a version', async () => {
    const s = await createEmptyPack('H', 'skill')
    await saveCustomInstrument(s.manifest.id, tool(1))
    await saveCustomInstrument(s.manifest.id, { ...tool(1), description: 'another description' })
    expect(loadPack(s.manifest.id).customInstruments[0].history).toBeUndefined()
  })

  it('revert restores the newest previous version and walks back; with none it says so', async () => {
    const s = await createEmptyPack('H', 'skill')
    const id = s.manifest.id
    await expect(revertCustomInstrument(id, 'custom:fretboard-note')).rejects.toThrow(/not found/)
    for (let n = 1; n <= 3; n++) await saveCustomInstrument(id, tool(n))
    let p = await revertCustomInstrument(id, 'custom:fretboard-note')
    expect(p.customInstruments[0].html).toContain('<!-- v2 -->')
    expect(p.customInstruments[0].history).toHaveLength(1)
    p = await revertCustomInstrument(id, 'custom:fretboard-note')
    expect(p.customInstruments[0].html).toContain('<!-- v1 -->')
    expect(p.customInstruments[0].history).toBeUndefined()
    await expect(revertCustomInstrument(id, 'custom:fretboard-note')).rejects.toThrow(/no previous version/)
  })

  it('history is capped in size as well as in count', () => {
    const big = (n: number) => versionOf({ ...tool(n), html: `<p>${'x'.repeat(180_000)}</p>` }, 'big')
    const kept = capHistory([big(1), big(2), big(3)])
    expect(kept.length).toBeLessThan(3)
    expect(kept.reduce((a, v) => a + v.html.length, 0)).toBeLessThanOrEqual(CUSTOM_HISTORY_MAX_BYTES)
  })

  it('malformed or unsafe history entries are dropped on import with a warning', () => {
    const r = validateCustomInstrument({ ...tool(1), history: [{ at: 'a', title: 'ok', description: '', html: '<p>fine</p><script>1</script>', grading: 'self' }, { at: 'b', title: 'bad', description: '', html: '<script>fetch("x")</script>', grading: 'self' }, 'junk'] }, 'w')
    expect(r.ok?.history).toHaveLength(1)
    expect(r.issues.filter((i) => i.severity === 'warning')).toHaveLength(2)
  })
})

describe('removal', () => {
  it('is blocked while items use the tool, listing them; deleting the items with it is an explicit option', async () => {
    const s = await createEmptyPack('R', 'skill')
    const id = s.manifest.id
    await saveCustomInstrument(id, tool(1))
    for (const [i, c] of [{ string: 1, fret: 1 }, { string: 2, fret: 2 }].entries()) await saveItem(id, { id: `u${i}`, moduleId: 'getting-started', difficulty: 'basic', tags: [], title: `Use ${i}`, type: 'instrument', instrument: 'custom:fretboard-note', promptMd: 'Name it', config: c })
    await expect(deleteCustomInstrument(id, 'custom:fretboard-note')).rejects.toThrow(/2 items use it \("Use 0", "Use 1"\)/)
    expect(loadPack(id).customInstruments).toHaveLength(1)
    const p = await deleteCustomInstrument(id, 'custom:fretboard-note', true)
    expect(p.customInstruments).toEqual([])
    expect(p.items.filter((i) => i.type === 'instrument')).toHaveLength(0)
    expect(p.manifest.instruments.some((u) => u.id === 'custom:fretboard-note')).toBe(false)
    expect(validatePackData(p).filter((i) => i.severity === 'error')).toEqual([])
  })
  it('an unused tool is simply removed', async () => {
    const s = await createEmptyPack('R', 'skill')
    await saveCustomInstrument(s.manifest.id, tool(1))
    expect((await deleteCustomInstrument(s.manifest.id, 'custom:fretboard-note')).customInstruments).toEqual([])
  })
})

describe('config structure', () => {
  const ex = [{ string: 3, fret: 5 }, { string: 1, fret: 3 }]
  it('same top-level keys and value types as the examples', () => {
    expect(configShapeIssues({ string: 2, fret: 7 }, ex)).toEqual([])
    expect(configShapeIssues({ string: 2 }, ex)[0]).toMatch(/missing "fret"/)
    expect(configShapeIssues({ string: 2, fret: 'x' }, ex)[0]).toMatch(/config.fret should be number, not string/)
    expect(configShapeIssues({ string: 2, fret: 1, extra: 1 }, ex)[0]).toMatch(/"extra".*known fields: string, fret/)
    expect(configShapeIssues([1], ex)[0]).toMatch(/JSON object/)
    expect(configShapeIssues('x', ex)[0]).toMatch(/JSON object/)
  })
  it('optional keys (in some examples only) may be absent; null in an example means any type; no examples means no check', () => {
    const e = [{ a: 1, hint: 'x' }, { a: 2 }, { a: 3, free: null }]
    expect(configShapeIssues({ a: 5 }, e)).toEqual([])
    expect(configShapeIssues({ a: 5, hint: 'y', free: [1] }, e)).toEqual([])
    expect(configShapeIssues({ a: 5, hint: 9 }, e)[0]).toMatch(/hint should be string/)
    expect(configShapeIssues({ anything: 1 }, undefined)).toEqual([])
    expect(configShapeIssues({ anything: 1 }, [])).toEqual([])
  })
  it('the pack validator warns (never fails a pack) when an item config does not fit', async () => {
    const s = await createEmptyPack('C', 'skill')
    const id = s.manifest.id
    await saveCustomInstrument(id, tool(1))
    await saveItem(id, { id: 'bad', moduleId: 'getting-started', difficulty: 'basic', tags: [], title: 'Bad', type: 'instrument', instrument: 'custom:fretboard-note', promptMd: 'x', config: { note: 'C' } })
    const issues = validatePackData(loadPack(id))
    expect(issues.filter((i) => i.severity === 'error')).toEqual([])
    expect(issues.some((i) => i.severity === 'warning' && /missing "string"/.test(i.message))).toBe(true)
  })
  it('old tools without examples stay valid', () => {
    const { configGuide, exampleConfigs, ...old } = tool(1)
    void configGuide
    void exampleConfigs
    expect(validateCustomInstrument(old, 'w').ok).toMatchObject({ id: 'custom:fretboard-note' })
  })
  it('validateItems still accepts free config for a tool with no examples', () => {
    const r = validateItems([{ id: 'a', type: 'instrument', instrument: 'custom:x', moduleId: 'm', title: 't', promptMd: 'p', difficulty: 'basic', tags: [], config: { anything: 1 } }], ['m'], [], 'items', { customIds: ['custom:x'] })
    expect(r.ok).toHaveLength(1)
  })
})

describe('export and import', () => {
  it('a round trip keeps tools, their contract, verification and history', async () => {
    const s = await createEmptyPack('Round trip', 'skill')
    const id = s.manifest.id
    for (let n = 1; n <= 3; n++) await saveCustomInstrument(id, tool(n, { verified: { at: '2026-12-01T00:00:00.000Z', ok: true, notes: ['n'] } }))
    await saveItem(id, { id: 'u0', moduleId: 'getting-started', difficulty: 'basic', tags: [], title: 'Use', type: 'instrument', instrument: 'custom:fretboard-note', promptMd: 'x', config: { string: 1, fret: 1 } })
    const before = loadPack(id)
    const text = serializePack(before)
    expect(JSON.parse(text).customInstruments[0].history).toHaveLength(2)
    const { pack, issues } = parseImportedPack(text)
    expect(issues.filter((i) => i.severity === 'error')).toEqual([])
    expect(pack.customInstruments).toEqual(before.customInstruments)
    expect(pack.items.filter((i) => i.type === 'instrument')).toHaveLength(1)
    const imported = importPackText(text)
    expect(loadPack(imported.summary.manifest.id).customInstruments[0].history).toHaveLength(2)
  })
})

// ───────────────────────── main <-> renderer orchestration ─────────────────────────

describe('the live check request', () => {
  it('without a window it reports unavailable, with a reason', async () => {
    const r = await liveCheckTool({ html: '<p/>', configs: [{}], grading: 'self' })
    expect(r).toMatchObject({ available: false, reason: expect.stringMatching(/window/) })
  })

  it('asks a window over study:verify-tool, waits for the ack, and resolves with the renderer\'s answer', async () => {
    vi.resetModules()
    const sent: { channel: string; req: { id: string; html: string } }[] = []
    vi.doMock('electron', () => ({
      BrowserWindow: { getAllWindows: () => [{ isDestroyed: () => false, webContents: { send: (channel: string, req: { id: string; html: string }) => {
        sent.push({ channel, req })
        setTimeout(() => {
          void import('../src/main/studio/toolVerifier').then((m) => {
            m.handleVerifyResponse({ id: req.id, ack: true })
            m.handleVerifyResponse({ id: 'someone-else', result: { ok: true, notes: [], failures: [] } }) // unknown ids are ignored
            m.handleVerifyResponse({ id: req.id, result: { ok: false, notes: ['a'], failures: ['config 1: no height'] } })
          })
        }, 5)
      } } }] }
    }))
    const mod = await import('../src/main/studio/toolVerifier')
    const r = await mod.liveCheckTool({ html: '<p>x</p>', configs: [{ a: 1 }], grading: 'computed' })
    expect(sent[0].channel).toBe('study:verify-tool')
    expect(sent[0].req.html).toBe('<p>x</p>')
    expect(r).toEqual({ available: true, ok: false, notes: ['a'], failures: ['config 1: no height'] })
    vi.doUnmock('electron')
    vi.resetModules()
  })

  it('a window that never answers means unavailable, not a hang', async () => {
    vi.resetModules()
    vi.doMock('electron', () => ({ BrowserWindow: { getAllWindows: () => [{ isDestroyed: () => false, webContents: { send: () => undefined } }] } }))
    const mod = await import('../src/main/studio/toolVerifier')
    mod.setAckTimeoutForTests(60)
    const r = await mod.liveCheckTool({ html: '<p/>', configs: [{}], grading: 'self' })
    expect(r).toMatchObject({ available: false, reason: expect.stringMatching(/did not answer/) })
    mod.setAckTimeoutForTests(4000)
    vi.doUnmock('electron')
    vi.resetModules()
  })

  it('handleVerifyResponse ignores garbage', () => {
    expect(() => handleVerifyResponse(null as never)).not.toThrow()
    expect(() => handleVerifyResponse({ id: 5 } as never)).not.toThrow()
  })
})

describe('fake engine', () => {
  it('writes each grading mode from the reference tools and amends from the current source', async () => {
    for (const [g, id] of [['computed', 'custom:fretboard-note'], ['judged', 'custom:sort-cards'], ['self', 'custom:ratio-explorer']] as const) {
      const tp = toolPrompt({ topic: 'T', title: 'x', spec: 'y', grading: g })
      const reply = await fake.complete(tp.system, tp.user)
      const parsed = parseToolReply(reply)
      expect(parsed.html).toBe(Object.values(REFERENCE_TOOLS).find((t) => t.id === id)!.html.trim())
      expect(parsed.exampleConfigs.length).toBeGreaterThanOrEqual(2)
    }
  })
})

// ───────────────────────── mock parity ─────────────────────────

describe('browser-preview mock behaves like the real store for tools', () => {
  it('history cap, revert, removal rules and the preview job give the same results', async () => {
    vi.stubGlobal('window', globalThis)
    const mock = (await import('../src/renderer/src/mock/study')).studyMock
    const real = handlers
    const outcome = async (api: typeof real | typeof mock, title: string) => {
      const made = await api.createEmptyPack(title, 'skill')
      const id = made.manifest.id
      for (let n = 1; n <= 6; n++) await api.saveCustomInstrument(id, tool(n))
      let p = await api.getPack(id)
      const hist = p.customInstruments[0].history!.map((h) => /<!-- (v\d) -->/.exec(h.html)![1])
      await api.saveItem(id, { id: 'u1', moduleId: p.manifest.modules[0].id, difficulty: 'basic', tags: [], title: 'Use', type: 'instrument', instrument: 'custom:fretboard-note', promptMd: 'x', config: { string: 1, fret: 1 } })
      const blocked = await api.deleteCustomInstrument(id, 'custom:fretboard-note').then(() => 'removed', (e: Error) => /1 item use it/.test(e.message) ? 'blocked' : e.message)
      p = await api.revertCustomInstrument(id, 'custom:fretboard-note')
      const afterRevert = { html: /<!-- (v\d) -->/.exec(p.customInstruments[0].html)![1], history: p.customInstruments[0].history!.length }
      await expect(api.revertCustomInstrument(id, 'custom:nope')).rejects.toThrow(/not found/)
      p = await api.deleteCustomInstrument(id, 'custom:fretboard-note', true)
      return { hist, blocked, afterRevert, left: { tools: p.customInstruments.length, items: p.items.length, listed: p.manifest.instruments.some((u) => u.id === 'custom:fretboard-note') } }
    }
    const a = await outcome(real, 'Parity real')
    const b = await outcome(mock, 'Parity mock')
    expect(b).toEqual(a)
    expect(a.hist).toEqual(['v5', 'v4', 'v3'])
    // the mock's scripted job saves a tool through the same rules, and preview mode returns it unsaved
    const made = await mock.createEmptyPack('Mock gen', 'skill')
    const job = await mock.generateInstrument(made.manifest.id, 'Name the note', undefined, { title: 'Mock note', grading: 'computed', preview: true })
    let done = job
    for (let i = 0; i < 100 && done.state !== 'done' && done.state !== 'failed'; i++) { await new Promise((r) => setTimeout(r, 100)); done = (await mock.listJobs()).find((j) => j.id === job.id) ?? done }
    expect(done.state).toBe('done')
    expect(done.instrument?.id).toBe('custom:mock-note')
    expect((await mock.getPack(made.manifest.id)).customInstruments).toHaveLength(0)
    vi.unstubAllGlobals()
  })
})
