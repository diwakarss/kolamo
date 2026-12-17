// Older exports must keep importing: a pack written by the app before instruments existed ("phase 3": no manifest.instruments,
// no customInstruments) and one written by the first instrument build ("phase 4a": numeric + a hand-written tool, none of
// the later tool fields configGuide / exampleConfigs / verified / history). Both must import without errors, keep their
// content and run through the real answer() path.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { configureStore } from '../src/main/services/store'
import { configureStudyPaths } from '../src/main/study/paths'
import { answer } from '../src/main/study/grading'
import { getPack, importPackText, serializePack, loadPack } from '../src/main/study/packStore'
import { allTabs, packTabs } from '../src/shared/tabs'
import { validateOutline } from '../src/main/study/validate'

let dir: string
beforeAll(() => { dir = mkdtempSync(join(tmpdir(), 'packcompat-')); configureStudyPaths({ dataDir: dir, builtinDir: mkdtempSync(join(tmpdir(), 'packcompat-b-')) }); configureStore({ dir }) })
afterAll(() => rmSync(dir, { recursive: true, force: true }))

const fixture = (name: string): string => readFileSync(join(__dirname, 'fixtures', 'packs', name), 'utf8')

describe('older pack exports import cleanly', () => {
  it('phase 3 (no instruments, no tools): zero errors, defaults applied, every item type still answers, and it re-exports without new fields', async () => {
    const raw = JSON.parse(fixture('phase3-export.studypack.json'))
    expect(raw.manifest.instruments).toBeUndefined()
    expect(raw.customInstruments).toBeUndefined()
    const r = importPackText(fixture('phase3-export.studypack.json'))
    expect(r.issues.filter((i) => i.severity === 'error')).toEqual([])
    expect(r.summary.manifest.origin).toBe('imported')
    const p = await getPack(r.summary.manifest.id)
    expect(p.manifest.instruments).toEqual([])
    expect(p.customInstruments).toEqual([])
    expect(p.items.length).toBe(raw.items.length)
    expect(new Set(p.items.map((i) => i.type))).toEqual(new Set(['recall', 'mcq', 'explain', 'diagnose', 'sequence']))
    const mcq = p.items.find((i) => i.type === 'mcq')!
    const o = await answer(p.manifest.id, mcq.id, { type: 'mcq', selected: mcq.type === 'mcq' ? mcq.correct : [] })
    expect(o.pass).toBe(true)
    const out = JSON.parse(serializePack(loadPack(p.manifest.id)))
    expect(out.customInstruments).toBeUndefined() // unchanged packs export exactly as before
  })

  it('phase 4a (numeric + a hand-written tool without configGuide, examples, verification or history): imports and grades', async () => {
    const r = importPackText(fixture('phase4a-export.studypack.json'))
    expect(r.issues.filter((i) => i.severity === 'error')).toEqual([])
    const id = r.summary.manifest.id
    const p = await getPack(id)
    expect(p.customInstruments).toHaveLength(1)
    const t = p.customInstruments[0]
    expect(t).toMatchObject({ id: 'custom:counter', grading: 'computed', origin: 'manual' })
    expect(t.configGuide).toBeUndefined()
    expect(t.exampleConfigs).toBeUndefined()
    expect(t.verified).toBeUndefined() // shown as "unverified" in the trust panel
    expect(p.items).toHaveLength(2)
    const num = await answer(id, 'n1', { type: 'instrument', instrument: 'numeric', submission: { value: 65 } })
    expect(num).toMatchObject({ pass: true, score: 1 })
    const cust = await answer(id, 'c1', { type: 'instrument', instrument: 'custom:counter', submission: { submission: { n: 3 }, score: 1, summary: 'clicked 3' } })
    expect(cust).toMatchObject({ pass: true })
    // a re-export keeps the tool and does not invent the later fields
    const back = JSON.parse(serializePack(loadPack(id)))
    expect(back.customInstruments[0].id).toBe('custom:counter')
    expect(back.customInstruments[0].history).toBeUndefined()
  })
})


describe('packs without tabs or pages (everything written before them)', () => {
  it.each(['phase3-export.studypack.json', 'phase4a-export.studypack.json'])('%s: no tabs, no pages, the usual tab bar, and the export stays free of both', async (name) => {
    expect(JSON.parse(fixture(name)).pages).toBeUndefined()
    expect(JSON.parse(fixture(name)).manifest.tabs).toBeUndefined()
    const r = importPackText(fixture(name))
    expect(r.issues.filter((i) => i.severity === 'error')).toEqual([])
    const p = await getPack(r.summary.manifest.id)
    expect(p.pages).toBeUndefined()
    expect(p.manifest.tabs).toBeUndefined()
    const shown = packTabs(p).map((t) => t.id)
    expect(shown.slice(0, 3)).toEqual(['learn', 'practise', 'review'])
    expect(shown[shown.length - 1]).toBe('notes')
    expect(shown.includes('interview')).toBe(p.manifest.goal === 'interview' && p.items.some((i) => i.type === 'explain' || i.type === 'diagnose')) // the old rule
    expect(allTabs(p).map((t) => t.id)).toEqual(['learn', 'practise', 'review', 'interview', 'reference', 'notes', 'sandbox'])
    const out = JSON.parse(serializePack(loadPack(p.manifest.id)))
    expect(Object.keys(out)).not.toContain('pages')
    expect(out.manifest.tabs).toBeUndefined()
    expect(r.issues.filter((i) => /page|tab/i.test(i.where))).toEqual([])
  })

  it('an outline written before tabs validates exactly as before: no tabs field', () => {
    const r = validateOutline({ title: 'T', modules: [{ title: 'A', lessons: [{ title: 'L' }], itemPlan: { recall: 3 } }], instruments: [], customSpecs: [] })
    expect(r.ok).not.toBeNull()
    expect(Object.keys(r.ok!)).not.toContain('tabs')
    expect(r.issues).toEqual([])
  })
})
