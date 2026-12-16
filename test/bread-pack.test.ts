// The built-in "Bread basics" pack: it validates, its numbers are recomputed independently, and its recipe is internally consistent.
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import type { InstrumentItem, Pack, PackItem } from '../src/shared/pack'
import type { NumericConfig, ProcedureConfig } from '../src/shared/instruments'
import { packInstruments } from '../src/shared/instruments'
import { bakersPercentages, totalTimedSeconds, validateProcedureConfig } from '../src/shared/procedure'
import { validatePracticeLogConfig } from '../src/shared/practiceLog'
import { checkNumeric } from '../src/shared/numeric'
import { configureStore } from '../src/main/services/store'
import { configureStudyPaths } from '../src/main/study/paths'
import { setLlmForTests } from '../src/main/study/llm'
import { answer } from '../src/main/study/grading'
import { loadPack, validatePack } from '../src/main/study/packStore'
import { listPracticeLog } from '../src/main/study/practice'

let pack: Pack
beforeAll(() => {
  const dir = mkdtempSync(join(tmpdir(), 'bread-'))
  configureStudyPaths({ dataDir: dir, builtinDir: join(__dirname, '..', 'resources', 'packs') })
  configureStore({ dir })
  setLlmForTests(null)
  pack = loadPack('bread-basics')
})

const byId = (id: string): PackItem => pack.items.find((i) => i.id === id) as PackItem

// Independent recomputation of every numeric answer from the numbers in the question text.
const FORMULA = { flour: 500, water: 350, salt: 10, yeast: 5 }
const EXPECTED: Record<string, () => number> = {
  'n-water-500': () => 0.7 * 500,
  'n-salt-500': () => 0.02 * 500,
  'n-hyd-650': () => (455 / 650) * 100,
  'n-yeast-800': () => 0.01 * 800,
  'n-total-loaf': () => FORMULA.flour + FORMULA.water + FORMULA.salt + FORMULA.yeast,
  'n-two-loaves-water': () => 0.7 * (2 * FORMULA.flour),
  'n-water-60': () => 0.6 * 750,
  'n-flour-for-1000': () => 1000 / ((100 + 70 + 2 + 1) / 100),
  'n-kaf-77': () => (425 / 550) * 100,
  'n-starter': () => ((280 + 50) / (400 + 50)) * 100,
  'n-flour-from-water': () => 280 / 0.7
}

describe('bread-basics', () => {
  it('validates with no errors and has the promised shape', async () => {
    const issues = await validatePack('bread-basics')
    expect(issues.filter((i) => i.severity === 'error')).toEqual([])
    expect(pack.manifest).toMatchObject({ title: 'Bread basics', goal: 'skill', origin: 'builtin' })
    expect(packInstruments(pack).sort()).toEqual(['numeric', 'practice-log', 'procedure'])
    expect(pack.manifest.modules.map((m) => m.title)).toEqual(["Baker's percentages", 'A basic lean loaf', 'Judging the result'])
    expect(pack.lessons).toHaveLength(9)
    const count = (f: (i: PackItem) => boolean): number => pack.items.filter(f).length
    expect(count((i) => i.type === 'instrument' && i.instrument === 'numeric')).toBeGreaterThanOrEqual(10)
    expect(count((i) => i.type === 'instrument' && i.instrument === 'procedure')).toBe(2)
    expect(count((i) => i.type === 'instrument' && i.instrument === 'practice-log')).toBe(3)
    expect(count((i) => ['recall', 'mcq', 'sequence'].includes(i.type))).toBeGreaterThanOrEqual(14)
    expect(pack.manifest.subtitle.toLowerCase()).toMatch(/starter|not a full course/)
  })

  it('every numeric answer is recomputed and matches, and the worked solution reaches it', () => {
    const numerics = pack.items.filter((i): i is InstrumentItem => i.type === 'instrument' && i.instrument === 'numeric')
    expect(numerics.map((n) => n.id).sort()).toEqual(Object.keys(EXPECTED).sort())
    for (const n of numerics) {
      const cfg = n.config as NumericConfig
      const want = EXPECTED[n.id]()
      expect(checkNumeric(cfg, want).ok, `${n.id}: recomputed ${want} vs stored ${cfg.answer} (±${JSON.stringify(cfg.tolerance)})`).toBe(true)
      expect(Math.abs(cfg.answer - want), n.id).toBeLessThan(1e-3)
      expect(cfg.workedSolutionMd, n.id).toBeTruthy()
      const shown = Math.round(want * 10) / 10
      expect(cfg.workedSolutionMd!.replace(/,/g, ''), `${n.id} worked solution should show ${shown}`).toMatch(new RegExp(`(?<![\\d.])${String(Math.round(want)).replace('.', '\\.')}(?![\\d])|${String(shown).replace('.', '\\.')}`))
      expect(cfg.tolerance.abs ?? 0, n.id).toBeLessThanOrEqual(1) // tight enough to be a real check
    }
  })

  it('numeric items grade as correct with the recomputed answer and as wrong with a slip', async () => {
    for (const id of ['n-water-500', 'n-flour-for-1000', 'n-starter']) {
      const ok = await answer('bread-basics', id, { type: 'instrument', instrument: 'numeric', submission: { value: Math.round(EXPECTED[id]() * 10) / 10 } })
      expect(ok.score, id).toBe(1)
      const bad = await answer('bread-basics', id, { type: 'instrument', instrument: 'numeric', submission: { value: EXPECTED[id]() * 1.2 } })
      expect(bad.score, id).toBe(0)
    }
  })

  it('the loaf recipe is a lean dough in conservative ranges: 70% water, 2% salt, 1% instant yeast', () => {
    const cfg = validateProcedureConfig((byId('p-loaf') as InstrumentItem).config, 'loaf').ok as ProcedureConfig
    expect(cfg).toBeTruthy()
    const t = bakersPercentages(cfg.ingredients)!
    expect(t.baseGrams).toBe(500)
    expect(t.rows.slice(0, 4).map((r) => r.pct)).toEqual([100, 70, 2, 1])
    expect(t.hydration).toBe(70)
    expect(t.hydration!).toBeGreaterThanOrEqual(60)
    expect(t.hydration!).toBeLessThanOrEqual(75)
    expect(t.rows[2].pct!).toBeGreaterThanOrEqual(1.8)
    expect(t.rows[2].pct!).toBeLessThanOrEqual(2.2)
    // every step with judgement has a checkpoint; timers are the ones the lessons name (6 min knead, 1 h rise, 45 min proof, 20 min bake, 5 min rest)
    expect(cfg.steps.filter((s) => s.timerSeconds).map((s) => s.timerSeconds)).toEqual([360, 3600, 2700, 1200, 300])
    expect(totalTimedSeconds(cfg.steps)).toBe(8160)
    for (const s of cfg.steps.filter((s) => s.timerSeconds && !/Turn the oven off/.test(s.text))) expect(s.checkpoint, s.text).toBeTruthy()
    expect(cfg.steps.map((s) => s.text).join(' ')).toMatch(/gloves|stand back/i)
    expect(cfg.steps.map((s) => s.text).join(' ')).toMatch(/raw dough|taste/i)
  })

  it('the two-loaf weigh-out item matches the scaled formula and its checkpoints', () => {
    const cfg = validateProcedureConfig((byId('p-weigh') as InstrumentItem).config, 'w').ok as ProcedureConfig
    const t = bakersPercentages(cfg.ingredients)!
    expect(t.baseGrams).toBe(1000)
    expect(t.rows.map((r) => r.pct)).toEqual([100, 70, 2, 1])
    expect(cfg.ingredients!.reduce((a, i) => a + i.qty, 0)).toBe(1730)
    expect(cfg.steps.map((s) => s.checkpoint).join(' ')).toContain('1730 g')
  })

  it('practice-log items have configs and rubrics a photo can answer', () => {
    const logs = pack.items.filter((i): i is InstrumentItem => i.type === 'instrument' && i.instrument === 'practice-log')
    expect(logs).toHaveLength(3)
    for (const l of logs) {
      expect(validatePracticeLogConfig(l.config, l.id).ok, l.id).toBeTruthy()
      expect(l.rubric!.length, l.id).toBeGreaterThanOrEqual(2)
      expect(l.rubric!.map((r) => r.point).join(' '), l.id).not.toMatch(/\btaste|smell|flavour\b/i)
    }
    expect(logs[0].title).toBe('Bake the loaf and photograph the cut crumb')
    expect(logs.every((l) => l.moduleId === 'm-judge')).toBe(true)
  })

  it('lessons are unverified, sourced from pages that were read, and embed only things that exist', () => {
    const allowed = new Set([
      'https://www.kingarthurbaking.com/blog/2022/04/28/what-is-bakers-math-and-how-can-i-use-it-in-my-everyday-bread-baking',
      'https://www.kingarthurbaking.com/blog/2023/01/11/bread-hydration',
      'https://www.kingarthurbaking.com/yeast-bread-primer',
      'https://kingarthurbaking.com/recipes/the-easiest-loaf-of-bread-youll-ever-bake-recipe',
      'https://www.rrc.k-state.edu/doc/judging/Key%20Breadmaking%20Temperatures.pdf',
      'https://archive.cdc.gov/www_cdc_gov/ecoli/2019/flour-05-19/index.html'
    ])
    for (const l of pack.lessons) {
      expect(l.verified, l.id).toBe(false)
      expect(l.sources.length, l.id).toBeGreaterThan(0)
      for (const s of l.sources) expect(allowed.has(s.url), s.url).toBe(true)
      expect(l.keyPoints.length, l.id).toBeGreaterThanOrEqual(3)
      for (const m of l.bodyMd.matchAll(/```instrument\n([\s\S]*?)\n```/g)) {
        const block = JSON.parse(m[1]) as { instrument: string; config: { itemId?: string } }
        if (block.config.itemId) expect(byId(block.config.itemId)?.type, block.config.itemId).toBe('instrument')
      }
    }
    // the safety notes are there
    const text = pack.lessons.map((l) => l.bodyMd).join('\n')
    expect(text).toMatch(/never tasting raw dough|Do not taste/i)
    expect(text).toMatch(/oven gloves/i)
    expect(text).toMatch(/scalding/i)
  })

  it('does not state times or temperatures that are not in the sources it read', () => {
    const text = pack.lessons.map((l) => l.bodyMd).join('\n') + JSON.stringify((byId('p-loaf') as InstrumentItem).config)
    // temperatures: 450 F / 230 C oven, 190 F / 88 C inside, 135 F / 57 C yeast killed, 90-110 F water, 75-85 F rising, 65 F cool kitchen, 205 F top of the K-State range
    const temps = [...text.matchAll(/(\d{2,3})\s?°\s?([FC])/g)].map((m) => `${m[1]}${m[2]}`)
    const ok = new Set(['450F', '230C', '190F', '88C', '135F', '57C', '90F', '110F', '32C', '43C', '75F', '85F', '24C', '29C', '65F', '18C', '205F', '96C', '80F'])
    for (const t of temps) expect(ok.has(t), `unsourced temperature ${t}`).toBe(true)
  })

  it('a finished loaf run is recorded in the practice log', async () => {
    const o = await answer('bread-basics', 'p-weigh', { type: 'instrument', instrument: 'procedure', submission: { scale: 1, completedSteps: [0, 1, 2, 3, 4], notes: 'ok', durationSeconds: 300 } })
    expect(o.score).toBe(1)
    expect((await listPracticeLog('bread-basics'))[0].itemId).toBe('p-weigh')
  })
})
