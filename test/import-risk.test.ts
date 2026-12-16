import { describe, expect, it } from 'vitest'
import { importRisk } from '../src/main/study/importRisk'
import type { Pack } from '../src/shared/pack'

const item = (instrument: string): Pack['items'][number] => ({ id: instrument, type: 'instrument', instrument, moduleId: 'm', difficulty: 'basic', tags: [], title: 't', promptMd: 'p', config: {} }) as never

describe('import warning', () => {
  it('is null for a pack that runs no code', () => {
    expect(importRisk({ items: [item('numeric'), item('canvas'), item('procedure')], customInstruments: [] })).toBeNull()
  })
  it('names custom tools and code exercises and says what to do', () => {
    const r = importRisk({ items: [item('code'), item('code')], customInstruments: [{ id: 'custom:x' } as never] })!
    expect(r.message).toBe('This pack contains 1 custom tool (small programs written by the pack\'s author or an AI) and 2 code exercises.')
    expect(r.detail).toMatch(/test code written by the pack's author/)
    expect(r.detail).toMatch(/Import it only if you trust where it came from/)
  })
  it('code only, tools only', () => {
    expect(importRisk({ items: [item('code')], customInstruments: [] })!.message).toMatch(/^This pack contains 1 code exercise\.$/)
    expect(importRisk({ items: [], customInstruments: [{ id: 'custom:a' } as never, { id: 'custom:b' } as never] })!.message).toMatch(/2 custom tools/)
  })
})
