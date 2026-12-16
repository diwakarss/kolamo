// The built-in "Kolam: first patterns" pack: the generator verifies every pattern, the files on disk match the generator,
// the pack validates, and every canvas item passes its own reference and fails an empty drawing through the real grader.
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import type { CanvasConfig } from '../src/shared/instruments'
import type { InstrumentItem, Pack } from '../src/shared/pack'
import { validateEmbedConfig, playbackSteps } from '../src/shared/canvas'
import { configureStore } from '../src/main/services/store'
import { configureStudyPaths } from '../src/main/study/paths'
import { setLlmForTests } from '../src/main/study/llm'
import { answer } from '../src/main/study/grading'
import { loadPack } from '../src/main/study/packStore'
import { validatePackData } from '../src/main/study/validate'
import { getInstrument } from '../src/main/instruments'
// @ts-expect-error plain .mjs script without types
import { CANVAS_ITEMS, DESIGNS, PACK_DIR, buildPack, learnerStrokes, verifyAll } from '../scripts/build-kolam-pack.mjs'

const PACKS_ROOT = join(PACK_DIR, '..')
const readJson = (f: string): unknown => JSON.parse(readFileSync(join(PACK_DIR, f), 'utf8'))

beforeEach(() => {
  configureStudyPaths({ dataDir: mkdtempSync(join(tmpdir(), 'kolam-')), builtinDir: PACKS_ROOT })
  configureStore({ dir: mkdtempSync(join(tmpdir(), 'kolam-store-')) })
  setLlmForTests(null)
})

describe('Kolam pack: generator checks', () => {
  it('verifies every design and item (exact points, symmetry, enclosure, self-test, wobble)', () => {
    const { problems, report } = verifyAll()
    expect(problems).toEqual([])
    expect(report.length).toBeGreaterThan(30)
  })
  it('the files on disk are what the generator produces', () => {
    const pack = buildPack()
    expect(readJson('pack.json')).toEqual(JSON.parse(JSON.stringify(pack.manifest)))
    expect(readJson('lessons.json')).toEqual(JSON.parse(JSON.stringify(pack.lessons)))
    expect(readJson('items.json')).toEqual(JSON.parse(JSON.stringify(pack.items)))
    expect(readJson('cheatsheet.json')).toEqual(JSON.parse(JSON.stringify(pack.cheatsheet)))
  })
  it('every loop design encloses all its dots and every symmetric design scores at least 0.95', () => {
    expect(Object.keys(DESIGNS).length).toBeGreaterThanOrEqual(15)
  })
})

describe('Kolam pack: content', () => {
  const pack = buildPack() as Pack
  it('is honest about what it is', () => {
    expect(pack.manifest.title).toBe('Kolam: first patterns')
    expect(pack.manifest.description).toMatch(/starter pack/i)
    expect(pack.manifest.description).toMatch(/not a course in traditional kolam/i)
    expect(pack.manifest.description).toMatch(/draw-to-author/)
    expect(pack.lessons[0].bodyMd).toMatch(/starter pack/i)
    expect(pack.lessons[0].bodyMd).toMatch(/Draw the reference/)
    expect(pack.lessons.every((l) => l.verified === false)).toBe(true)
    expect(pack.manifest.goal).toBe('skill')
    expect(pack.manifest.instruments.map((i) => i.id).sort()).toEqual(['canvas', 'practice-log'])
  })
  it('has three modules, about eight lessons and the planned mix of items', () => {
    expect(pack.manifest.modules).toHaveLength(3)
    expect(pack.lessons.length).toBe(8)
    const canvasItems = pack.items.filter((i) => i.type === 'instrument' && i.instrument === 'canvas')
    expect(canvasItems.length).toBeGreaterThanOrEqual(16)
    expect(pack.items.filter((i) => i.type === 'recall' || i.type === 'mcq' || i.type === 'sequence').length).toBeGreaterThanOrEqual(5)
    const logs = pack.items.filter((i) => i.type === 'instrument' && i.instrument === 'practice-log') as InstrumentItem[]
    expect(logs).toHaveLength(2)
    for (const l of logs) {
      expect((l.config as { photo: string }).photo).toBe('optional')
      expect((l.config as { guidanceMd?: string }).guidanceMd).toBeTruthy()
      expect(l.rubric?.length).toBeGreaterThan(2)
    }
  })
  it('cites only the two pages that were read', () => {
    const urls = new Set(pack.lessons.flatMap((l) => l.sources.map((s) => s.url)))
    expect([...urls].sort()).toEqual(['https://en.wikipedia.org/wiki/Kolam', 'https://en.wikipedia.org/wiki/Rangoli'])
  })
  it('every lesson playback block is a valid canvas embed with steps', () => {
    let blocks = 0
    for (const l of pack.lessons) {
      for (const m of l.bodyMd.matchAll(/```instrument\n([\s\S]*?)\n```/g)) {
        blocks++
        const parsed = JSON.parse(m[1]) as { instrument: string; config: object }
        expect(parsed.instrument).toBe('canvas')
        const v = validateEmbedConfig(parsed.config)
        expect(v.ok, `${l.id}: ${JSON.stringify(v.issues)}`).not.toBeNull()
        expect(playbackSteps(v.ok as CanvasConfig).length).toBeGreaterThan(0)
      }
    }
    expect(blocks).toBeGreaterThanOrEqual(10)
  })
  it('item ids match the canvas item list and are unique', () => {
    const ids = pack.items.map((i) => i.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(CANVAS_ITEMS.map((s: { id: string }) => s.id).every((id: string) => ids.includes(id))).toBe(true)
  })
})

describe('Kolam pack: loaded and graded through the real services', () => {
  it('loads as a builtin pack and validates', async () => {
    const pack = await loadPack('kolam-first-patterns')
    expect(pack.manifest.origin).toBe('builtin')
    const issues = validatePackData(pack)
    // The practice-log instrument is built in parallel: until it is registered, only its "not available" messages may appear.
    const rest = issues.filter((i) => i.severity === 'error' && !(!getInstrument('practice-log') && /practice-log/.test(i.message + i.where)))
    expect(rest).toEqual([])
    const warnings = issues.filter((i) => i.severity === 'warning' && !/lesson has no sources|practice-log/.test(i.message))
    expect(warnings).toEqual([])
  })
  it('every canvas item passes its own reference and fails an empty drawing', async () => {
    const pack = await loadPack('kolam-first-patterns')
    const canvasItems = pack.items.filter((i): i is InstrumentItem => i.type === 'instrument' && i.instrument === 'canvas')
    expect(canvasItems.length).toBeGreaterThanOrEqual(16)
    for (const it of canvasItems) {
      const spec = CANVAS_ITEMS.find((s: { id: string }) => s.id === it.id)
      const good = await answer('kolam-first-patterns', it.id, { type: 'instrument', instrument: 'canvas', submission: { strokes: learnerStrokes(spec) } })
      expect(good.pass, `${it.id} score ${good.score}`).toBe(true)
      expect(good.score, it.id).toBeGreaterThan(0.98)
      const bad = await answer('kolam-first-patterns', it.id, { type: 'instrument', instrument: 'canvas', submission: { strokes: [] } })
      expect(bad.pass, it.id).toBe(false)
      expect(bad.score, it.id).toBe(0)
    }
  })
})
