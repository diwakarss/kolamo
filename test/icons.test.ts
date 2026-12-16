import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { PACK_ICON_NAMES } from '../src/shared/icons'
import { PACK_ICONS } from '../src/renderer/src/lib/icons'
import { ICON_CHOICES } from '../src/renderer/src/pages/studio/common'
import { validateOutline } from '../src/main/study/validate'

describe('pack icons', () => {
  it('the renderer ships exactly the names the shared list allows', () => {
    expect(Object.keys(PACK_ICONS).sort()).toEqual([...PACK_ICON_NAMES].sort())
  })
  it('every built-in pack and editor choice uses an allowed icon', () => {
    const dir = join(__dirname, '../resources/packs')
    for (const d of readdirSync(dir)) expect(PACK_ICON_NAMES).toContain(JSON.parse(readFileSync(join(dir, d, 'pack.json'), 'utf8')).icon)
    for (const n of ICON_CHOICES) expect(PACK_ICON_NAMES).toContain(n)
    expect(PACK_ICON_NAMES).toContain('Database')
  })
  it('an outline with an unknown icon falls back to BookOpen', () => {
    const r = validateOutline({ title: 't', subtitle: '', description: '', icon: 'NoSuchIcon', accent: '#123456', modules: [{ id: 'a', title: 'A', summary: '', lessons: [{ title: 'L', summary: '', minutes: 5 }], itemPlan: { recall: 1 } }] })
    expect(r.ok?.icon).toBe('BookOpen')
  })
})
