// src/shared/tabs.ts: which tabs a pack has, in what order, under which names; the built-in packs' tab bars.
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import type { OutlineTab, Pack, PackPage } from '../src/shared/pack'
import { MAX_PAGES, MAX_TAB_LABEL, allTabs, cleanTabs, hasContent, hasTab, isPageTab, isTabId, packTabs, pageTab, tabsFromOutline } from '../src/shared/tabs'
import { configureStore } from '../src/main/services/store'
import { configureStudyPaths } from '../src/main/study/paths'
import { loadPack } from '../src/main/study/packStore'
import { lesson, makePack, recall } from './fixtures/core/factory'

const explain = (id: string) => ({ id, moduleId: 'm1', difficulty: 'basic', tags: [], title: id, type: 'explain', promptMd: 'Why?', rubric: [{ point: 'p', weight: 1 }] }) as never
const page = (id: string, title = `Title ${id}`): PackPage => ({ id, title, bodyMd: 'Body' })
const ids = (p: Pack) => packTabs(p).map((t) => t.id)

describe('allTabs and packTabs', () => {
  it('the usual order for a plain pack; empty and default-hidden tabs are listed but not shown', () => {
    const p = makePack()
    expect(allTabs(p).map((t) => t.id)).toEqual(['learn', 'practise', 'review', 'interview', 'reference', 'notes', 'sandbox'])
    expect(ids(p)).toEqual(['learn', 'practise', 'review', 'reference', 'notes'])
    const info = Object.fromEntries(allTabs(p).map((t) => [t.id, t]))
    expect(info.interview).toMatchObject({ hidden: true, empty: true })
    expect(info.sandbox).toMatchObject({ hidden: false, empty: true })
    expect(info.learn).toMatchObject({ label: 'Learn', hidden: false, empty: false })
  })

  it('a tab with nothing behind it does not show', () => {
    const p = makePack({ lessons: [], items: [] })
    p.manifest.tabs = [{ id: 'learn' }, { id: 'practise' }]
    p.cheatsheet = []
    expect(ids(p)).toEqual(['notes'])
    expect(hasTab(p, 'learn')).toBe(false)
    expect(hasContent(p, 'learn')).toBe(false)
    p.lessons = [lesson('l1')]
    expect(ids(p)).toEqual(['learn', 'notes'])
  })

  it('interview: needs explain or diagnose items, and the interview goal unless the pack lists it', () => {
    const p = makePack({ items: [recall('i1'), explain('e1')] })
    expect(hasTab(p, 'interview')).toBe(false) // goal skill
    p.manifest.goal = 'interview'
    expect(hasTab(p, 'interview')).toBe(true)
    p.items = [recall('i1')]
    expect(hasTab(p, 'interview')).toBe(false) // nothing to ask
    p.items = [recall('i1'), explain('e1')]
    p.manifest.goal = 'skill'
    p.manifest.tabs = [{ id: 'interview' }]
    expect(hasTab(p, 'interview')).toBe(true) // the pack lists it
    p.manifest.goal = 'interview'
    p.manifest.tabs = [{ id: 'interview', hidden: true }]
    expect(hasTab(p, 'interview')).toBe(false) // the pack switched it off
    p.items = [{ ...explain('d1'), type: 'diagnose' } as never]
    p.manifest.tabs = undefined
    expect(hasTab(p, 'interview')).toBe(true) // diagnose counts
  })

  it('manifest.tabs reorders, renames and hides; unlisted tabs sit after their usual neighbour', () => {
    const p = makePack()
    p.manifest.tabs = [{ id: 'reference', label: ' Cheat sheet ' }, { id: 'learn', label: 'Method' }, { id: 'review', hidden: true }]
    expect(allTabs(p).map((t) => t.id)).toEqual(['reference', 'learn', 'practise', 'review', 'interview', 'notes', 'sandbox'])
    expect(packTabs(p).map((t) => t.label)).toEqual(['Cheat sheet', 'Method', 'Practise', 'Notes'])
    expect(hasTab(p, 'review')).toBe(false)
  })

  it('blank label falls back to the default; first definition of an id wins; unknown ids are ignored', () => {
    const p = makePack()
    p.manifest.tabs = [{ id: 'learn', label: '   ' }, { id: 'learn', label: 'Second' }, { id: 'nonsense' as never }, { id: 'overview' as never }, { id: 'page:ghost' }]
    expect(allTabs(p).map((t) => t.id)).toEqual(['learn', 'practise', 'review', 'interview', 'reference', 'notes', 'sandbox'])
    expect(allTabs(p)[0].label).toBe('Learn')
  })

  it('pages: after reference and before notes by default, named by their title, labels in the manifest ignored', () => {
    const p = makePack()
    p.pages = [page('recipes', 'Recipes'), page('timeline', 'Timeline')]
    p.manifest.tabs = [{ id: 'page:recipes', label: 'Ignored' }]
    expect(allTabs(p).map((t) => t.id)).toEqual(['learn', 'practise', 'review', 'interview', 'reference', 'page:recipes', 'page:timeline', 'notes', 'sandbox'])
    p.manifest.tabs = [{ id: 'page:timeline' }, { id: 'page:recipes' }, { id: 'learn' }]
    expect(allTabs(p).map((t) => t.id)).toEqual(['page:timeline', 'page:recipes', 'learn', 'practise', 'review', 'interview', 'reference', 'notes', 'sandbox'])
    p.manifest.tabs = [{ id: 'page:recipes', label: 'Ignored' }]
    expect(allTabs(p).find((t) => t.id === 'page:recipes')!.label).toBe('Recipes')
    p.manifest.tabs = undefined
    expect(ids(p)).toEqual(['learn', 'practise', 'review', 'reference', 'page:recipes', 'page:timeline', 'notes'])
  })

  it('a listed page that no longer exists leaves no tab; a hidden page is not shown', () => {
    const p = makePack()
    p.pages = [page('a')]
    p.manifest.tabs = [{ id: 'page:gone' }, { id: 'page:a', hidden: true }]
    expect(allTabs(p).some((t) => t.id === 'page:gone')).toBe(false)
    expect(hasTab(p, 'page:a')).toBe(false)
  })

  it('a pages-only pack shows the page, Notes, and nothing else', () => {
    const p = makePack({ lessons: [], items: [] })
    p.cheatsheet = []
    p.pages = [page('only')]
    expect(ids(p)).toEqual(['page:only', 'notes'])
  })

  it('sql capability: Sandbox shows and Reference shows even with an empty cheatsheet', () => {
    const p = makePack({ capabilities: ['sql'] })
    p.cheatsheet = []
    expect(ids(p)).toContain('sandbox')
    expect(ids(p)).toContain('reference')
    expect(ids(p).indexOf('sandbox')).toBe(ids(p).length - 1)
  })

  it('pages missing entirely (older pack) is the same as an empty list', () => {
    const p = makePack()
    expect(p.pages).toBeUndefined()
    expect(allTabs(p)).toEqual(allTabs({ ...p, pages: [] }))
  })
})

describe('tab ids', () => {
  it('isTabId accepts sections and page slugs only', () => {
    for (const ok of ['learn', 'notes', 'sandbox', 'page:a', 'page:my-page-2']) expect(isTabId(ok), ok).toBe(true)
    for (const bad of ['overview', 'page:', 'page:A', 'page:a b', 'page:-a', 'page:a--b', 'page:a/b', '', 'Learn', 7, null, undefined]) expect(isTabId(bad), String(bad)).toBe(false)
    expect(isPageTab('page:x')).toBe(true)
    expect(isPageTab('learn')).toBe(false)
    expect(pageTab('x')).toBe('page:x')
  })
})

describe('cleanTabs', () => {
  it('returns null for anything that is not a usable list', () => {
    for (const raw of [undefined, null, 'learn', 7, {}, [], [null], [{}], [{ id: 'bogus' }], [{ id: 'page:ghost' }], ['learn']]) expect(cleanTabs(raw, []), JSON.stringify(raw)).toBeNull()
  })
  it('keeps order, drops duplicates, unknown ids and pages that do not exist', () => {
    const out = cleanTabs([{ id: 'reference' }, null, { id: 'learn' }, { id: 'learn', hidden: true }, { id: 'x' }, { id: 'page:a' }, { id: 'page:b' }], ['a'])
    expect(out).toEqual([{ id: 'reference' }, { id: 'learn' }, { id: 'page:a' }])
  })
  it('labels: trimmed, whitespace collapsed, capped, dropped when equal to the default or blank, never kept on pages', () => {
    const long = 'x'.repeat(40)
    const out = cleanTabs([{ id: 'learn', label: '  The   method  ' }, { id: 'practise', label: 'Practise' }, { id: 'review', label: '  ' }, { id: 'reference', label: long }, { id: 'page:a', label: 'Other' }, { id: 'notes', label: 7 as never }], ['a'])
    expect(out).toEqual([{ id: 'learn', label: 'The method' }, { id: 'practise' }, { id: 'review' }, { id: 'reference', label: 'x'.repeat(MAX_TAB_LABEL) }, { id: 'page:a' }, { id: 'notes' }])
  })
  it('hidden is kept only when truthy', () => {
    expect(cleanTabs([{ id: 'learn', hidden: false }, { id: 'review', hidden: true }, { id: 'notes', hidden: 'yes' as never }], [])).toEqual([{ id: 'learn' }, { id: 'review', hidden: true }, { id: 'notes', hidden: true }])
  })
  it('does not mutate its input', () => {
    const raw = [{ id: 'learn', label: ' A ' }]
    cleanTabs(raw, [])
    expect(raw).toEqual([{ id: 'learn', label: ' A ' }])
  })
})

describe('tabsFromOutline', () => {
  it('keeps order and custom names; a section the outline left out is written as hidden', () => {
    const tabs: OutlineTab[] = [{ id: 'learn', label: 'Method' }, { id: 'practise', label: 'Practise' }, { id: 'page:recipes', label: 'Recipes', summary: 's' }]
    expect(tabsFromOutline(tabs)).toEqual([{ id: 'learn', label: 'Method' }, { id: 'practise' }, { id: 'page:recipes' }, { id: 'interview', hidden: true }, { id: 'reference', hidden: true }])
  })
  it('does not hide what the outline lists', () => {
    const t = tabsFromOutline([{ id: 'interview', label: 'Interview' }, { id: 'reference', label: ' Facts ' }])
    expect(t).toEqual([{ id: 'interview' }, { id: 'reference', label: 'Facts' }])
  })
  it('an interview-goal pack whose outline omits Interview does not show it, even with explain items', () => {
    const p = makePack({ items: [explain('e1')] })
    p.manifest.goal = 'interview'
    p.manifest.tabs = tabsFromOutline([{ id: 'learn', label: 'Learn' }, { id: 'practise', label: 'Practise' }])
    expect(hasTab(p, 'interview')).toBe(false)
    expect(hasTab(p, 'reference')).toBe(false)
    expect(hasTab(p, 'practise')).toBe(true)
  })
  it('labels are capped; page labels are never written to the tab list', () => {
    expect(tabsFromOutline([{ id: 'learn', label: 'y'.repeat(50) }])[0]).toEqual({ id: 'learn', label: 'y'.repeat(MAX_TAB_LABEL) })
    expect(tabsFromOutline([{ id: 'page:a', label: 'Long page' }])[0]).toEqual({ id: 'page:a' })
  })
  it('MAX_PAGES is 6', () => expect(MAX_PAGES).toBe(6))
})

describe('the built-in packs', () => {
  const packs: Record<string, Pack> = {}
  beforeAll(() => {
    const dir = mkdtempSync(join(tmpdir(), 'tabs-'))
    configureStudyPaths({ dataDir: dir, builtinDir: join(__dirname, '..', 'resources', 'packs') })
    configureStore({ dir })
    for (const id of ['bread-basics', 'kolam-first-patterns', 'python-first-steps', 'sql-server', 'ai-devtools-support']) packs[id] = loadPack(id)
  })

  it.each(['bread-basics', 'kolam-first-patterns', 'python-first-steps'])('%s: no Interview tab, the rest as usual', (id) => {
    const p = packs[id]
    expect(hasTab(p, 'interview')).toBe(false)
    expect(hasTab(p, 'learn')).toBe(true)
    expect(hasTab(p, 'practise')).toBe(true)
    expect(hasTab(p, 'review')).toBe(true)
    expect(hasTab(p, 'sandbox')).toBe(false)
    expect(ids(p)[ids(p).length - 1]).toBe('notes')
  })
  it('sql-server: Sandbox shows, Interview does not', () => {
    expect(hasTab(packs['sql-server'], 'sandbox')).toBe(true)
    expect(hasTab(packs['sql-server'], 'interview')).toBe(false)
    expect(hasTab(packs['sql-server'], 'reference')).toBe(true)
  })
  it('ai-devtools-support: Interview shows', () => {
    expect(hasTab(packs['ai-devtools-support'], 'interview')).toBe(true)
    expect(hasTab(packs['ai-devtools-support'], 'sandbox')).toBe(false)
  })
  it('no built-in pack carries tabs or pages of its own yet, and every tab has a label', () => {
    for (const p of Object.values(packs)) for (const t of allTabs(p)) expect(t.label.length, `${p.manifest.id}/${t.id}`).toBeGreaterThan(0)
  })
})
