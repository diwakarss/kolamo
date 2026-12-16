// The registries of the six instruments must agree: every instrument is registered on both sides, has catalog info, a
// prompt guide the model can follow, a valid default config, mock grading and a sample submission for the browser preview,
// a fake-engine item for Pack Studio tests, and at least one item in a mock pack. Guards against merge damage when
// several builders add instruments at once.
import { describe, expect, it } from 'vitest'
import { INSTRUMENT_INFO, NATIVE_INSTRUMENT_IDS } from '../src/shared/instruments'
import { catalog, getInstrument as mainInstrument } from '../src/main/instruments'
import { getInstrument as rendererInstrument, listInstruments } from '../src/renderer/src/instruments'
import { FAKE_INSTRUMENT_ITEMS } from '../src/main/study/fakeLlm'
import { INSTRUMENT_MOCK_PACKS } from '../src/renderer/src/mock/instrumentPacks'
import { AI_CHEATSHEET, AI_ITEMS, AI_LESSONS, AI_MANIFEST } from '../src/renderer/src/mock/aiPack'
import { instrumentsSection } from '../src/main/studio/prompts'
import type { InstrumentItem, Pack } from '../src/shared/pack'

const natives = NATIVE_INSTRUMENT_IDS.filter((i) => i !== 'sql')
const AI_PACK: Pack = { manifest: AI_MANIFEST, lessons: AI_LESSONS, items: AI_ITEMS, cheatsheet: AI_CHEATSHEET, customInstruments: [] }
const mockPacks: Pack[] = [AI_PACK, ...INSTRUMENT_MOCK_PACKS]

describe('every native instrument is wired everywhere', () => {
  it('the id list has no duplicates and sql is info-only', () => {
    expect(new Set(NATIVE_INSTRUMENT_IDS).size).toBe(NATIVE_INSTRUMENT_IDS.length)
    expect(NATIVE_INSTRUMENT_IDS).toHaveLength(6)
    expect(mainInstrument('sql')).toBeDefined()
    expect(rendererInstrument('sql')).toBeUndefined()
    expect(Object.keys(INSTRUMENT_INFO).sort()).toEqual([...NATIVE_INSTRUMENT_IDS].sort())
  })
  it('the registries have no duplicates and match the id list', () => {
    expect(listInstruments().map((i) => i.id).sort()).toEqual([...natives].sort())
    expect(catalog().map((c) => c.id).sort()).toEqual([...NATIVE_INSTRUMENT_IDS].sort())
    expect(new Set(catalog().map((c) => c.id)).size).toBe(catalog().length)
  })
  for (const id of natives) {
    describe(id, () => {
      it('main: info equals the shared catalog entry, a prompt guide with an example, and a valid fake item', () => {
        const m = mainInstrument(id)!
        expect(m).toBeDefined()
        expect(m.info).toEqual(INSTRUMENT_INFO[id])
        expect(m.promptGuide.length).toBeGreaterThan(200)
        expect(m.promptGuide).toContain(`"instrument":"${id}"`) // an example item
        const make = FAKE_INSTRUMENT_ITEMS[id]
        expect(make, 'fakeLlm has an item for it').toBeDefined()
        expect(m.validateConfig(make(1).config, 'x').ok).not.toBeNull()
        expect(INSTRUMENT_INFO[id].goodFor.length).toBeGreaterThan(0)
        expect(INSTRUMENT_INFO[id].description.length).toBeGreaterThan(20)
      })
      it('renderer: runner, editor, default config accepted by the main validator, mock grading and a sample submission', () => {
        const r = rendererInstrument(id)!
        expect(r).toBeDefined()
        expect(r.Runner).toBeDefined()
        expect(r.Editor, 'authoring form').toBeDefined()
        expect(r.title).toBeTruthy()
        expect(r.icon).toBeTruthy()
        const v = mainInstrument(id)!.validateConfig(r.defaultConfig(), 'x')
        // a new drawing item starts without a reference: the editor asks the author to draw it before it can be saved
        if (id === 'canvas') expect(v.issues.every((i) => /reference/.test(i.message))).toBe(true)
        else expect(v.ok).not.toBeNull()
        expect(r.mockGrade, 'the browser preview grades it').toBeDefined()
        expect(r.checkConfig, 'live check in the editor').toBeDefined()
      })
      it('Pack Studio offers it to the model', () => {
        expect(instrumentsSection(catalog())).toContain(`- ${id}:`)
      })
      it('the browser preview has an item of it, and the mock grades the sample submission', () => {
        const items = mockPacks.flatMap((p) => p.items).filter((i): i is InstrumentItem => i.type === 'instrument' && i.instrument === id)
        expect(items.length).toBeGreaterThan(0)
        const r = rendererInstrument(id)!
        if (r.sampleSubmission) {
          for (const it of items.slice(0, 3)) {
            try { r.mockGrade!(it, r.sampleSubmission!(it), 0.8) } catch (e) { expect(String(e), 'only a missing photo may refuse a sample answer').toMatch(/photo/) }
          }
        }
      })
    })
  }
  it('mock packs have unique ids, unique item ids inside each, and list every instrument their items use', () => {
    expect(new Set(mockPacks.map((p) => p.manifest.id)).size).toBe(mockPacks.length)
    for (const p of mockPacks) {
      expect(new Set(p.items.map((i) => i.id)).size, p.manifest.id).toBe(p.items.length)
      const listed = new Set(p.manifest.instruments.map((u) => u.id))
      for (const it of p.items) if (it.type === 'instrument') expect(listed.has(it.instrument), `${p.manifest.id}: ${it.instrument}`).toBe(true)
    }
  })
})
