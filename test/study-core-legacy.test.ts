import { describe, it, expect } from 'vitest'
import { buildLegacySqlPack, deriveKeyPoints, TOPIC_TO_MODULE } from '../src/main/study/legacySqlPack'
import { validatePackData } from '../src/main/study/validate'
import { LESSONS } from '../src/main/corpus/lessons'
import { EXERCISES } from '../src/main/corpus/exercises'
import { SCENARIOS } from '../src/main/corpus/scenarios'
import { CHEATSHEET } from '../src/main/corpus/cheatsheet'

describe('legacy SQL pack adapter', () => {
  const pack = buildLegacySqlPack()
  it('has the agreed manifest', () => {
    expect(pack.manifest).toMatchObject({ id: 'sql-server', title: 'SQL Server for support engineers', capabilities: ['sql'], icon: 'Database', origin: 'builtin', schema: 1 })
    expect(pack.manifest.accent).toMatch(/^#/)
    expect(pack.manifest.modules.map((m) => m.order)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
    expect(pack.manifest.modules[0]).toMatchObject({ id: 'foundations', title: 'Foundations' })
    expect(pack.manifest.modules.every((m) => m.summary.length > 10)).toBe(true)
  })
  it('counts equal the corpus', () => {
    expect(pack.lessons).toHaveLength(LESSONS.length)
    expect(pack.items).toHaveLength(EXERCISES.length + SCENARIOS.length)
    expect(pack.cheatsheet).toHaveLength(CHEATSHEET.length)
    expect(pack.items.every((i) => i.type === 'sql')).toBe(true)
  })
  it('preserves ids and every reference resolves', () => {
    expect(new Set(pack.items.map((i) => i.id))).toEqual(new Set([...EXERCISES, ...SCENARIOS].map((e) => e.id)))
    expect(new Set(pack.lessons.map((l) => l.id))).toEqual(new Set(LESSONS.map((l) => l.id)))
    const mods = new Set(pack.manifest.modules.map((m) => m.id))
    expect(pack.items.every((i) => mods.has(i.moduleId))).toBe(true)
    expect(pack.lessons.every((l) => mods.has(l.moduleId))).toBe(true)
  })
  it('maps every exercise topic to a module', () => {
    const mods = new Set(pack.manifest.modules.map((m) => m.id))
    for (const e of [...EXERCISES, ...SCENARIOS]) {
      expect(TOPIC_TO_MODULE[e.topic], `${e.id} topic ${e.topic}`).toBeTruthy()
      expect(mods.has(TOPIC_TO_MODULE[e.topic])).toBe(true)
    }
  })
  it('adapts lessons: examples, diagram, key points, minutes, verified', () => {
    for (const l of pack.lessons) {
      expect(l.verified).toBe(true)
      expect(l.sources).toEqual([])
      expect(l.minutes).toBeGreaterThanOrEqual(2)
      expect(l.keyPoints.length).toBeGreaterThanOrEqual(3)
      expect(l.keyPoints.length).toBeLessThanOrEqual(5)
    }
    const first = pack.lessons.find((l) => l.id === 'found-server-instance')!
    expect(first.sqlExamples).toHaveLength(3)
    expect(first.bodyMd).toBe(LESSONS.find((l) => l.id === 'found-server-instance')!.bodyMd)
    expect(pack.lessons.filter((l) => l.legacyDiagram).length).toBe(LESSONS.filter((l) => l.diagram).length)
  })
  it('adapts items and cheat rows', () => {
    const ex = pack.items.find((i) => i.id === 'ex-select-01')!
    expect(ex).toMatchObject({ type: 'sql', kind: 'exercise', moduleId: 'selecting-and-filtering', orderMatters: true })
    expect(pack.items.find((i) => i.id === 'sc-sync-01')).toMatchObject({ kind: 'scenario', moduleId: 'support-engineer-playbook' })
    const row = pack.cheatsheet[0]
    expect(row.term).toBe(CHEATSHEET[0].topic)
    expect(row.meaningMd).toContain(CHEATSHEET[0].tsql)
    expect(row.meaningMd).toContain(CHEATSHEET[0].postgres)
    expect(row.example).toBe(CHEATSHEET[0].tsql)
    expect(new Set(pack.cheatsheet.map((c) => c.section)).size).toBe(12)
  })
  it('validates with no errors, and returns independent copies', () => {
    expect(validatePackData(pack).filter((i) => i.severity === 'error')).toEqual([])
    pack.lessons[0].title = 'mutated'
    expect(buildLegacySqlPack().lessons[0].title).not.toBe('mutated')
  })
  it('deriveKeyPoints prefers bullets and falls back to sentences', () => {
    expect(deriveKeyPoints('- first point is here\n- second point is here\n- third point is here\n- fourth point is here')).toHaveLength(4)
    const kp = deriveKeyPoints('Plain prose sentence number one. And a second sentence follows.\n\nAnother paragraph that is long enough. More text.\n\nThird paragraph is also long enough here.')
    expect(kp.length).toBe(3)
  })
})
