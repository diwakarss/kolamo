import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Pack } from '../src/shared/pack'
import { validatePackData } from '../src/main/study/validate'

const dir = join(__dirname, '..', 'resources', 'packs', 'ai-devtools-support')
const read = (f: string): never => JSON.parse(readFileSync(join(dir, f), 'utf8'))
const pack: Pack = { manifest: read('pack.json'), lessons: read('lessons.json'), items: read('items.json'), cheatsheet: read('cheatsheet.json') }

describe('merged ai-devtools-support pack', () => {
  it('has the expected size', () => {
    expect(pack.manifest.modules).toHaveLength(9)
    expect(pack.manifest.modules.map((m) => m.order)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9])
    expect(pack.lessons).toHaveLength(36)
    expect(pack.items).toHaveLength(206)
    expect(pack.manifest).toMatchObject({ id: 'ai-devtools-support', origin: 'builtin', goal: 'interview', capabilities: [], icon: 'Cpu', schema: 1 })
  })
  it('validates with zero errors', () => {
    const errors = validatePackData(pack).filter((i) => i.severity === 'error')
    expect(errors).toEqual([])
  })
  it('numbers lessons 1..n within each module and every lesson cites sources', () => {
    for (const m of pack.manifest.modules) {
      const orders = pack.lessons.filter((l) => l.moduleId === m.id).map((l) => l.order).sort((a, b) => a - b)
      expect(orders).toEqual(orders.map((_, i) => i + 1))
    }
    expect(pack.lessons.every((l) => l.sources.length > 0)).toBe(true)
  })
})
