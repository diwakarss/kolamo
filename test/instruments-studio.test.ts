// Pack Studio with instruments: the outline prompt and its validation, generic instrument item generation (with the
// one-repair policy), the custom-instrument stub, and the fake engine. Real pack store; scripted engine.
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import type { InstrumentItem, PackBrief, PackOutline, StudioJob } from '../src/shared/pack'
import { configureStore } from '../src/main/services/store'
import { configureStudyPaths } from '../src/main/study/paths'
import { setLlmForTests, type Llm } from '../src/main/study/llm'
import { fakeComplete } from '../src/main/study/fakeLlm'
import { resetJobsForTests, waitForJob } from '../src/main/studio/jobs'
import { draftOutline, generatePack, moreItems } from '../src/main/studio/generator'
import { instrumentsSection } from '../src/main/studio/prompts'
import { catalog } from '../src/main/instruments'
import { createEmptyPack, loadPack, saveItem } from '../src/main/study/packStore'
import { validatePackData } from '../src/main/study/validate'
import { handlers } from '../src/main/study/ipc'

const brief: PackBrief = { topic: 'Bread basics', goal: 'skill', material: '', urls: [], level: 'new', depth: 'quick', emphasis: '' }
const body = '## Heading\n' + 'Real content about the mechanism. '.repeat(40)

class Script implements Llm {
  prompts: string[] = []
  constructor(private respond: (user: string, n: number) => string) {}
  async available(): Promise<boolean> { return true }
  async complete(_s: string, user: string): Promise<string> {
    this.prompts.push(user)
    return this.respond(user, this.prompts.length)
  }
}

const numericItems = (n: number, bad = false): string =>
  JSON.stringify({ items: Array.from({ length: n }, (_, i) => ({ title: `Dough ${i + 1}`, promptMd: `How many grams ${i + 1}?`, config: bad ? { answer: 'lots' } : { answer: 650 + i, tolerance: { abs: 5 }, unit: 'g', workedSolutionMd: 'x' } })) })

beforeEach(() => {
  const dir = mkdtempSync(join(tmpdir(), 'instr-studio-'))
  configureStudyPaths({ dataDir: dir, builtinDir: mkdtempSync(join(tmpdir(), 'instr-studio-b-')) })
  configureStore({ dir })
  resetJobsForTests()
})

const outline = (over: Partial<PackOutline> = {}): PackOutline => ({
  title: 'Bread', subtitle: 's', description: 'd', icon: 'BookOpen', accent: '#123456',
  modules: [{ id: 'dough', title: 'Dough', summary: 's', lessons: [{ title: 'Flour', summary: 'f', minutes: 5 }], itemPlan: { recall: 1, 'instrument:numeric': 3 } }],
  instruments: [{ id: 'numeric', purpose: 'Baker percentages' }], customSpecs: [], ...over
})

const lessonsJson = JSON.stringify({ lessons: [{ title: 'Flour', minutes: 5, difficulty: 'basic', bodyMd: body, keyPoints: ['a', 'b', 'c'], sources: [] }] })
const recallJson = JSON.stringify({ items: [{ type: 'recall', title: 'Flour card', promptMd: 'What is flour?', answerMd: 'Ground grain.' }] })

function respond(user: string, instrumentReply: () => string): string {
  if (user.includes('Write exactly') && user.includes('that use the instrument')) return instrumentReply()
  if (/Write \d+ lessons? for one module/.test(user)) return lessonsJson
  if (/practice items for one module/.test(user)) return recallJson
  if (user.includes('quick-reference')) return JSON.stringify({ entries: [{ section: 'S', term: 'T', meaningMd: 'M' }] })
  return '{}'
}

describe('outline step', () => {
  it('shows the model the catalog (without sql) and stores instruments and plan keys', async () => {
    const llm = new Script(() => JSON.stringify({ title: 'Bread', modules: [{ id: 'm', title: 'M', lessons: [{ title: 'L' }], itemPlan: { 'instrument:numeric': 4, recall: 1 } }], instruments: [{ id: 'numeric', purpose: 'Sums' }], customSpecs: [{ id: 'kneader', title: 'Knead timer', spec: 'times kneading', grading: 'self' }] }))
    setLlmForTests(llm)
    const job = await waitForJob((await draftOutline(brief)).id)
    expect(job.state).toBe('done')
    const prompt = llm.prompts[0]
    expect(prompt).toContain('INSTRUMENTS (tools the learner can work with')
    expect(prompt).toContain('- numeric: Numeric answer.')
    expect(prompt).not.toMatch(/^- sql: /m)
    expect(job.outline?.instruments.map((u) => u.id)).toEqual(['numeric', 'custom:kneader'])
    expect(job.outline?.customSpecs[0].id).toBe('custom:kneader')
    expect(job.outline?.modules[0].itemPlan['instrument:numeric']).toBe(4)
    expect(job.steps.find((s) => s.key === 'outline')?.detail).toMatch(/2 instruments/)
  })

  it('the instruments section is empty when nothing is offered', () => {
    expect(instrumentsSection([])).toBe('')
    expect(instrumentsSection(catalog())).not.toContain('- sql:')
  })

  it('the fake engine drafts an outline with a numeric tool and that outline validates', async () => {
    setLlmForTests({ available: async () => true, complete: async (s, u) => fakeComplete(s, u) })
    const job = await waitForJob((await draftOutline(brief)).id)
    expect(job.outline?.instruments).toEqual([{ id: 'numeric', purpose: 'Check the arithmetic in the exercises.' }])
    expect(job.outline?.modules[1].itemPlan['instrument:numeric']).toBe(2)
  })
})

describe('generation of instrument items', () => {
  it('writes numeric items, validated by the instrument, and lists the tool in the pack', async () => {
    const llm = new Script((u) => respond(u, () => numericItems(3)))
    setLlmForTests(llm)
    const queued = await generatePack(brief, outline())
    const job = await waitForJob(queued.id)
    expect(job.state).toBe('done')
    const step = job.steps.find((s) => s.key.endsWith(':instrument:numeric'))!
    expect(step.state).toBe('done')
    expect(step.detail).toMatch(/3 of 3/)
    const pack = loadPack(queued.packId!)
    const items = pack.items.filter((i): i is InstrumentItem => i.type === 'instrument')
    expect(items).toHaveLength(3)
    expect(items.every((i) => i.instrument === 'numeric' && i.moduleId === 'dough')).toBe(true)
    expect(pack.manifest.instruments).toEqual([{ id: 'numeric', purpose: 'Baker percentages' }])
    expect(validatePackData(pack).filter((i) => i.severity === 'error')).toEqual([])
    // the prompt carried the instrument's guide
    const prompt = llm.prompts.find((p) => p.includes('that use the instrument "numeric"'))!
    expect(prompt).toContain('INSTRUMENT GUIDE')
    expect(prompt).toContain('"workedSolutionMd"')
  })

  it('makes ONE repair call when the configs are invalid, and carries the validator messages', async () => {
    let k = 0
    const llm = new Script((u) => respond(u, () => (++k === 1 ? numericItems(2, true) : numericItems(2))))
    setLlmForTests(llm)
    const job = await waitForJob((await generatePack(brief, outline({ modules: [{ id: 'dough', title: 'Dough', summary: 's', lessons: [{ title: 'Flour', summary: 'f', minutes: 5 }], itemPlan: { 'instrument:numeric': 2 } }] }))).id)
    expect(job.state).toBe('done')
    const calls = llm.prompts.filter((p) => p.includes('that use the instrument "numeric"'))
    expect(calls).toHaveLength(2)
    expect(calls[1]).toContain('REPAIR REQUEST')
    expect(calls[1]).toContain('numeric config needs "answer"')
    const pack = loadPack(job.packId!)
    expect(pack.items.filter((i) => i.type === 'instrument')).toHaveLength(2)
  })

  it('records a failed step (and keeps going) when the repair also fails', async () => {
    const llm = new Script((u) => respond(u, () => numericItems(2, true)))
    setLlmForTests(llm)
    const job = await waitForJob((await generatePack(brief, outline())).id)
    expect(job.state).toBe('done')
    expect(llm.prompts.filter((p) => p.includes('that use the instrument "numeric"'))).toHaveLength(2)
    const step = job.steps.find((s) => s.key.endsWith(':instrument:numeric'))!
    expect(step.state).toBe('failed')
    expect(step.detail).toMatch(/No items written/)
    expect(job.steps.find((s) => s.key === 'validate')?.state).toBe('done')
  })

  it('a custom tool the engine cannot write falls back to standard questions (details in test/custom-tools.test.ts)', async () => {
    const llm = new Script((u) => (u.includes('Write ONE interactive tool') || u.includes('REPAIR REQUEST. Your previous tool') ? 'sorry, no tool' : respond(u, () => numericItems(1))))
    setLlmForTests(llm)
    const o = outline({
      instruments: [{ id: 'custom:kneader', purpose: 'Knead timer' }],
      customSpecs: [{ id: 'custom:kneader', title: 'Knead timer', spec: 'times kneading', grading: 'self' }],
      modules: [{ id: 'dough', title: 'Dough', summary: 's', lessons: [{ title: 'Flour', summary: 'f', minutes: 5 }], itemPlan: { recall: 1, 'instrument:custom:kneader': 2 } }]
    })
    const job = await waitForJob((await generatePack(brief, o)).id)
    expect(job.state).toBe('done')
    expect(job.steps.find((s) => s.key === 'tool:custom:kneader')).toMatchObject({ state: 'failed' })
    const items = job.steps.find((s) => s.key === 'dough:instrument:custom:kneader')!
    expect(items.detail).toMatch(/standard question types/)
    expect(llm.prompts.filter((p) => p.includes('Write ONE interactive tool'))).toHaveLength(2) // the write and its one repair
    expect(llm.prompts.some((p) => p.includes('that use the instrument "custom:kneader"'))).toBe(false) // no model call was wasted on tool items
  })

  it('works end to end with the fake engine, including its numeric items', async () => {
    setLlmForTests({ available: async () => true, complete: async (s, u) => fakeComplete(s, u) })
    const drafted = await waitForJob((await draftOutline(brief)).id)
    const job = await waitForJob((await generatePack(brief, drafted.outline!)).id)
    expect(job.state).toBe('done')
    const pack = loadPack(job.packId!)
    expect(pack.items.filter((i) => i.type === 'instrument')).toHaveLength(2)
    expect(validatePackData(pack).filter((i) => i.severity === 'error')).toEqual([])
  })
})

describe('more items and the custom instrument stub', () => {
  it('moreItems accepts instrument:<id> for a tool the pack uses, rejects others', async () => {
    const s = await createEmptyPack('More', 'skill')
    const id = s.manifest.id
    await saveItem(id, { id: 'n0', moduleId: 'getting-started', difficulty: 'basic', tags: [], title: 'Seed', type: 'instrument', instrument: 'numeric', promptMd: 'q', config: { answer: 1, tolerance: { abs: 0 }, workedSolutionMd: 'w' } })
    await expect(moreItems(id, 'getting-started', 'instrument:code', 3, '')).rejects.toThrow(/does not use the instrument/)
    await expect(moreItems(id, 'getting-started', 'instrument:sql', 3, '')).rejects.toThrow(/does not use the instrument/)
    setLlmForTests(new Script((u) => respond(u, () => numericItems(3))))
    const job = await waitForJob((await moreItems(id, 'getting-started', 'instrument:numeric', 3, 'sums')).id)
    expect(job.state).toBe('done')
    expect(loadPack(id).items.filter((i) => i.type === 'instrument')).toHaveLength(4)
  })

  it('generateInstrument fails clearly when the engine writes no usable tool, and refuses built-in packs', async () => {
    setLlmForTests(new Script(() => 'not a tool'))
    const s = await createEmptyPack('Tools', 'skill')
    const job: StudioJob = await waitForJob((await handlers.generateInstrument(s.manifest.id, 'a symmetry checker')).id)
    expect(job.state).toBe('failed')
    expect(job.error).toMatch(/could not be made to work/)
    expect(job.kind).toBe('instrument')
    await expect(handlers.generateInstrument('sql-server', 'x')).rejects.toThrow(/read-only/)
    await expect(handlers.generateInstrument('missing-pack', 'x')).rejects.toThrow(/not found/)
  })

  it('instrumentCatalog lists the registered native instruments', async () => {
    const list = await handlers.instrumentCatalog()
    expect(list.map((i) => i.id)).toEqual(expect.arrayContaining(['sql', 'numeric']))
    expect(list.every((i) => i.title && i.description && i.goodFor.length)).toBe(true)
  })
})
