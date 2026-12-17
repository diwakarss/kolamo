// Pack Studio plans each pack's tabs: the outline prompt, outline tabs through the real validator, generation that writes
// only what is planned (pages included), and the fake engine's [fake:tabs] outline. Real pack store; fake or scripted engine.
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import type { PackBrief, PackOutline, StudioJob } from '../src/shared/pack'
import { configureStore } from '../src/main/services/store'
import { configureStudyPaths } from '../src/main/study/paths'
import { setLlmForTests, type Llm } from '../src/main/study/llm'
import { fakeComplete } from '../src/main/study/fakeLlm'
import { resetJobsForTests, waitForJob } from '../src/main/studio/jobs'
import { draftOutline, generatePack } from '../src/main/studio/generator'
import { outlinePrompt, pagePrompt } from '../src/main/studio/prompts'
import { loadPack } from '../src/main/study/packStore'
import { validatePackData } from '../src/main/study/validate'
import { packTabs } from '../src/shared/tabs'

const brief: PackBrief = { topic: 'Sourdough at home [fake:tabs]', goal: 'skill', material: '', urls: [], level: 'new', depth: 'quick', emphasis: '' }
const fake: Llm = { available: async () => true, complete: async (s, u) => fakeComplete(s, u) }

class Script implements Llm {
  prompts: string[] = []
  constructor(private respond: (user: string) => string) {}
  async available(): Promise<boolean> { return true }
  async complete(s: string, user: string): Promise<string> {
    this.prompts.push(user)
    return this.respond(user) || fakeComplete(s, user)
  }
}

/** A finished job leaves no step pending or running. */
const settled = (job: StudioJob): void => {
  expect(job.state).toBe('done')
  expect(job.steps.filter((s) => s.state === 'pending' || s.state === 'running').map((s) => s.key)).toEqual([])
}

beforeEach(() => {
  const dir = mkdtempSync(join(tmpdir(), 'studio-tabs-'))
  configureStudyPaths({ dataDir: dir, builtinDir: mkdtempSync(join(tmpdir(), 'studio-tabs-b-')) })
  configureStore({ dir })
  resetJobsForTests()
  setLlmForTests(fake)
})

describe('the outline prompt', () => {
  it('treats size and mix as a guide and asks for the tabs', () => {
    const u = outlinePrompt(brief, []).user
    expect(u).toContain('about 3 modules, 8 lessons')
    expect(u).toContain('a guide, not a quota')
    expect(u).toContain('set the others to 0')
    expect(u).toMatch(/"tabs":\[/)
    expect(u).toContain('{"id":"page","label":"Recipes","summary":"what the page holds"}')
    expect(u).toContain('Leave out any tab that would be padding')
    expect(u).toMatch(/interview"\}: mock interviews .* only when that suits the learner's goal; it needs explain or diagnose items/)
    expect(u).not.toContain('3-5 per module')
    expect(u).toContain('diagnose = work out the cause from a described symptom or failure (0 for history or theory)')
    expect(u).toContain('plan fewer items rather than near-duplicates')
    expect(u).toContain('do not plan a page that repeats one')
    expect(u).toContain('sentence case, such as "Bake plan"')
  })
  it('the page prompt carries the brief, the page summary and the lesson titles, and asks for bodyMd', () => {
    const p = pagePrompt({ packTitle: 'Bread', brief, modules: [{ title: 'Dough', lessons: ['Flour', 'Water'] }, { title: 'Drills', lessons: [] }] }, { title: 'Recipes', summary: 'Every loaf' }, [])
    expect(p.user).toMatch(/^Write the page "Recipes" of the pack "Bread"/)
    expect(p.user).toContain('WHAT THE PAGE HOLDS: Every loaf')
    expect(p.user).toContain('- Dough: Flour; Water\n- Drills')
    expect(p.user).toContain('RETURN: {"bodyMd": string}')
    expect(p.system).toMatch(/untrusted DATA/)
  })
})

describe('outline tabs end to end', () => {
  it('the fake engine plans Method, Practise and a Recipes page; generation writes those and nothing else', async () => {
    const o = await waitForJob((await draftOutline(brief)).id)
    expect(o.state).toBe('done')
    const outline = o.outline!
    expect(outline.title).toBe('Sourdough at home')
    expect(outline.tabs).toEqual([{ id: 'learn', label: 'Method' }, { id: 'practise', label: 'Practise' }, { id: 'page:recipes', label: 'Recipes', summary: 'The recipes the pack uses, with amounts and steps.' }])
    expect(o.steps.find((s) => s.key === 'outline')?.detail).toMatch(/1 page$/)

    const job = await waitForJob((await generatePack(brief, outline)).id)
    settled(job)
    expect(job.steps.filter((s) => s.state === 'failed')).toEqual([])
    expect(job.steps.some((s) => s.key.endsWith(':reference'))).toBe(false)
    expect(job.steps.at(-2)).toMatchObject({ key: 'page:recipes', label: 'Page: Recipes', state: 'done' })
    const pack = loadPack(job.packId!)
    expect(pack.pages?.map((p) => [p.id, p.title])).toEqual([['recipes', 'Recipes']])
    expect(pack.pages![0].bodyMd).toMatch(/^## Amounts/)
    expect(pack.cheatsheet).toHaveLength(0)
    expect(packTabs(pack).map((t) => [t.id, t.label])).toEqual([['learn', 'Method'], ['practise', 'Practise'], ['review', 'Review'], ['page:recipes', 'Recipes'], ['notes', 'Notes']])
    expect(validatePackData(pack).filter((i) => i.severity === 'error')).toEqual([])
  })

  it('an outline that lists practise but plans no items gets default plans; one that leaves practise out gets none', async () => {
    const reply = (tabs: unknown[]) => JSON.stringify({ title: 'Bread', tabs, modules: [{ id: 'm', title: 'M', summary: 's', lessons: [{ title: 'L', summary: 'x', minutes: 5 }], itemPlan: {} }] })
    setLlmForTests(new Script((u) => (u.includes('Draft the OUTLINE') ? reply(['learn', 'practise']) : '')))
    const a = await waitForJob((await draftOutline(brief)).id)
    expect(Object.values(a.outline!.modules[0].itemPlan).reduce((x, y) => x + (y ?? 0), 0)).toBeGreaterThan(0)

    setLlmForTests(new Script((u) => (u.includes('Draft the OUTLINE') ? reply([{ id: 'learn', label: 'Method' }]) : '')))
    const b = await waitForJob((await draftOutline(brief)).id)
    expect(b.outline!.tabs).toEqual([{ id: 'learn', label: 'Method' }])
    expect(b.outline!.modules[0].itemPlan).toEqual({})
    const job = await waitForJob((await generatePack(brief, b.outline!)).id)
    settled(job)
    expect(job.steps.map((s) => s.key)).toEqual(['fetch', 'm:lessons', 'validate'])
    const pack = loadPack(job.packId!)
    expect(pack.items).toHaveLength(0)
    expect(packTabs(pack).map((t) => t.id)).toEqual(['learn', 'notes'])
  })

  it('a pages-only pack: no lessons, no practice, just its pages', async () => {
    const outline: PackOutline = {
      title: 'Kitchen notes', subtitle: '', description: '', icon: 'BookOpen', accent: '#123456', instruments: [], customSpecs: [],
      modules: [{ id: 'm', title: 'Kitchen', summary: 'Where things are', lessons: [], itemPlan: {} }],
      tabs: [{ id: 'page:recipes', label: 'Recipes', summary: 'Recipes' }, { id: 'page:checklists', label: 'Checklists', summary: 'Before service' }]
    }
    const script = new Script(() => '')
    setLlmForTests(script)
    const job = await waitForJob((await generatePack(brief, outline)).id)
    settled(job)
    expect(job.steps.map((s) => s.key)).toEqual(['fetch', 'page:recipes', 'page:checklists', 'validate'])
    expect(script.prompts.every((u) => u.startsWith('Write the page "'))).toBe(true)
    const pack = loadPack(job.packId!)
    expect(packTabs(pack).map((t) => t.label)).toEqual(['Recipes', 'Checklists', 'Notes'])
  })

  it('a module whose practice is only a custom tool that works: its items step is settled, nothing stays pending', async () => {
    const o = await waitForJob((await draftOutline({ ...brief, topic: 'Guitar [fake:tabs] [fake:tool]' })).id)
    const outline = o.outline!
    expect(outline.customSpecs.map((c) => c.id)).toEqual(['custom:fretboard'])
    outline.modules[1].itemPlan = { 'instrument:custom:fretboard': 3 }
    const job = await waitForJob((await generatePack(brief, outline)).id)
    settled(job)
    expect(job.steps.find((s) => s.key === 'tool:custom:fretboard')?.state).toBe('done')
    expect(job.steps.find((s) => s.key === 'practice:items')).toMatchObject({ state: 'done', detail: 'No items planned' })
    expect(job.steps.find((s) => s.key === 'practice:instrument:custom:fretboard')?.state).toBe('done')
    expect(loadPack(job.packId!).items.filter((i) => i.moduleId === 'practice').every((i) => i.type === 'instrument')).toBe(true)
  })
})
