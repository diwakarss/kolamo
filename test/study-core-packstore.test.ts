import { describe, it, expect, beforeEach } from 'vitest'
import { mkdtempSync, existsSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { configureStudyPaths } from '../src/main/study/paths'
import { configureStore } from '../src/main/services/store'
import {
  createEmptyPack, deleteItem, deleteLesson, deletePack, duplicatePack, getPack, importPackText, isBuiltin, listPacks, loadPack,
  packExists, parseImportedPack, saveCheatsheet, saveItem, saveLesson, saveManifest, saveTabs, serializePack, setLessonVerified, uniquePackId,
  updatePack, validatePack, writePack
} from '../src/main/study/packStore'
import { markLessonRead, recordOutcome } from '../src/main/study/progress'
import { getNotes, saveNotes } from '../src/main/study/notes'
import { getSettings, saveSettings, loadAppSettings } from '../src/main/study/settings'
import { setSettings, getSettings as getStored } from '../src/main/services/store'
import { MAX_TAB_LABEL, packTabs } from '../src/shared/tabs'
import { lesson, makePack, recall } from './fixtures/core/factory'

let dir: string
let builtin: string
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'study-core-'))
  builtin = mkdtempSync(join(tmpdir(), 'study-builtin-'))
  configureStudyPaths({ dataDir: dir, builtinDir: builtin })
  configureStore({ dir })
  // a tiny builtin folder pack
  const p = makePack({ id: 'folder-pack' })
  p.manifest.origin = 'builtin'
  const d = join(builtin, 'folder-pack')
  mkdirSync(d)
  writeFileSync(join(d, 'pack.json'), JSON.stringify(p.manifest))
  writeFileSync(join(d, 'lessons.json'), JSON.stringify(p.lessons))
  writeFileSync(join(d, 'items.json'), JSON.stringify(p.items))
  writeFileSync(join(d, 'cheatsheet.json'), JSON.stringify(p.cheatsheet))
})

describe('pack store', () => {
  it('lists builtin packs (legacy + folders) and sorts by last studied then title', async () => {
    const a = await createEmptyPack('Zeta pack', 'skill')
    const b = await createEmptyPack('Alpha pack', 'skill')
    let list = await listPacks()
    expect(list.map((s) => s.manifest.id)).toEqual(expect.arrayContaining(['sql-server', 'folder-pack', a.manifest.id, b.manifest.id]))
    expect(list.map((s) => s.manifest.title)).toEqual([...list.map((s) => s.manifest.title)].sort((x, y) => x.localeCompare(y)))
    await saveLesson(a.manifest.id, lesson('l1', 'getting-started'))
    await markLessonRead(a.manifest.id, 'l1', true)
    list = await listPacks()
    expect(list[0].manifest.id).toBe(a.manifest.id)
    expect(list[0].progress.lessonsRead).toBe(1)
    expect(list.find((s) => s.manifest.id === 'sql-server')!.counts.byType.sql).toBeGreaterThan(50)
  })

  it('round trips create, edit lesson and item, cheatsheet, manifest', async () => {
    const s = await createEmptyPack('My Pack!', 'interview')
    const id = s.manifest.id
    expect(id).toBe('my-pack')
    expect(s.manifest.origin).toBe('manual')
    expect(uniquePackId('My Pack')).toBe('my-pack-2')
    await saveLesson(id, lesson('l1', 'getting-started'))
    await saveItem(id, recall('i1', 'getting-started', { lessonId: 'l1' }))
    await saveCheatsheet(id, [{ section: 'A', term: 'b', meaningMd: 'c' }])
    let p = await saveLesson(id, lesson('l1', 'getting-started', { title: 'Renamed' }))
    expect(p.lessons).toHaveLength(1)
    expect(p.lessons[0].title).toBe('Renamed')
    p = await saveManifest(id, { title: 'Better', modules: [{ id: 'getting-started', title: 'Start', summary: '', order: 1 }, { id: 'extra', title: 'Extra', summary: '', order: 2 }] })
    expect(p.manifest.title).toBe('Better')
    expect(p.manifest.modules.map((m) => m.id)).toEqual(['getting-started', 'extra'])
    expect(p.manifest.version).toBeGreaterThan(1)
    expect(loadPack(id).cheatsheet).toHaveLength(1)
    p = await deleteLesson(id, 'l1')
    expect(p.lessons).toHaveLength(0)
    expect(p.items[0].lessonId).toBeUndefined()
    p = await deleteItem(id, 'i1')
    expect(p.items).toHaveLength(0)
    await expect(saveManifest(id, { modules: [{ id: 'extra', title: 'Extra', summary: '', order: 1 }] })).resolves.toBeTruthy()
    await saveItem(id, recall('i2', 'extra'))
    await expect(saveManifest(id, { modules: [] })).rejects.toThrow(/still has/)
    await expect(saveItem(id, recall('bad', 'nope'))).rejects.toThrow(/moduleId/)
    await expect(saveItem(id, { ...recall('sqlq', 'extra'), type: 'sql' } as never)).rejects.toThrow()
  })

  it('20 parallel updatePack calls lose nothing', async () => {
    const { manifest } = await createEmptyPack('Concurrent', 'skill')
    await Promise.all(
      Array.from({ length: 20 }, (_, n) => Promise.resolve().then(() => updatePack(manifest.id, (p) => void p.items.push(recall(`c${n}`, 'getting-started')))))
    )
    expect(loadPack(manifest.id).items).toHaveLength(20)
    await Promise.all(Array.from({ length: 20 }, (_, n) => saveItem(manifest.id, recall(`d${n}`, 'getting-started'))))
    expect(loadPack(manifest.id).items).toHaveLength(40)
  })

  it('rejects mutations of builtin packs with a clear message', async () => {
    const msg = /Built-in packs are read-only\. Duplicate the pack to edit it\./
    for (const id of ['sql-server', 'folder-pack']) {
      expect(isBuiltin(id)).toBe(true)
      await expect(saveManifest(id, { title: 'x' })).rejects.toThrow(msg)
      await expect(saveLesson(id, lesson('zz', 'm1'))).rejects.toThrow(msg)
      await expect(deleteLesson(id, 'l1')).rejects.toThrow(msg)
      await expect(saveItem(id, recall('zz', 'm1'))).rejects.toThrow(msg)
      await expect(deleteItem(id, 'i1')).rejects.toThrow(msg)
      await expect(saveCheatsheet(id, [])).rejects.toThrow(msg)
      expect(() => updatePack(id, () => {})).toThrow(msg)
      expect(() => writePack(loadPack(id))).toThrow(msg)
      await expect(deletePack(id)).rejects.toThrow(/cannot be deleted/)
    }
  })

  it('stores the verified flag for builtin packs as an overlay in userData', async () => {
    expect(loadPack('folder-pack').lessons[0].verified).toBe(false)
    const p = await setLessonVerified('folder-pack', 'l1', true)
    expect(p.lessons.find((l) => l.id === 'l1')!.verified).toBe(true)
    expect(JSON.parse(readFileSync(join(dir, 'verified', 'folder-pack.json'), 'utf8'))).toEqual({ l1: true })
    expect(JSON.parse(readFileSync(join(builtin, 'folder-pack', 'lessons.json'), 'utf8'))[0].verified).toBe(false)
    const sql = await setLessonVerified('sql-server', 'join-inner', false)
    expect(sql.lessons.find((l) => l.id === 'join-inner')!.verified).toBe(false)
    await expect(setLessonVerified('folder-pack', 'nope', true)).rejects.toThrow(/not found/i)
    const u = await createEmptyPack('User verified', 'skill')
    await saveLesson(u.manifest.id, lesson('ul', 'getting-started'))
    expect((await setLessonVerified(u.manifest.id, 'ul', true)).lessons[0].verified).toBe(true)
  })

  it('duplicates into an editable manual copy', async () => {
    const copy = await duplicatePack('folder-pack', 'My copy')
    expect(copy.manifest).toMatchObject({ id: 'my-copy', origin: 'manual', title: 'My copy' })
    expect(isBuiltin('my-copy')).toBe(false)
    await saveLesson('my-copy', lesson('extra', 'm1'))
    expect((await getPack('my-copy')).lessons).toHaveLength(3)
    expect((await getPack('folder-pack')).lessons).toHaveLength(2)
    const sql = await duplicatePack('sql-server', 'SQL mine')
    expect(sql.manifest.capabilities).toEqual(['sql'])
    expect(sql.counts.items).toBe(loadPack('sql-server').items.length)
    await expect(getPack('missing')).rejects.toThrow('Pack not found: missing')
  })

  it('deleting a pack removes progress, interviews and private notes', async () => {
    const { manifest } = await createEmptyPack('Doomed', 'skill')
    const id = manifest.id
    await saveItem(id, recall('q', 'getting-started'))
    recordOutcome(id, 'q', 1)
    await saveNotes({ packId: id, notesMd: 'secret', stories: [] })
    mkdirSync(join(dir, 'interviews'), { recursive: true })
    writeFileSync(join(dir, 'interviews', `${id}.json`), '[]')
    const left = await deletePack(id)
    expect(left.some((s) => s.manifest.id === id)).toBe(false)
    for (const f of [`packs/${id}`, `progress/${id}.json`, `interviews/${id}.json`, `private/${id}.json`]) expect(existsSync(join(dir, f))).toBe(false)
    expect(packExists(id)).toBe(false)
  })

  it('rejects unsafe pack ids', async () => {
    await expect(getPack('../etc')).rejects.toThrow(/Invalid pack id/)
    expect(packExists('../x')).toBe(false)
  })

  it('validatePack reports issues for a stored pack', async () => {
    const { manifest } = await createEmptyPack('Check me', 'skill')
    const issues = await validatePack(manifest.id)
    expect(issues.every((i) => i.severity === 'warning')).toBe(true)
    expect(issues.some((i) => /no lessons/.test(i.message))).toBe(true)
  })
})

describe('export and import', () => {
  it('serialises without private data and parses back, assigning a unique id on collision', async () => {
    const a = await createEmptyPack('Shared', 'skill')
    await saveLesson(a.manifest.id, lesson('l1', 'getting-started'))
    await saveItem(a.manifest.id, recall('i1', 'getting-started'))
    await saveNotes({ packId: a.manifest.id, notesMd: 'PRIVATE-NOTE', stories: [] })
    const text = serializePack(loadPack(a.manifest.id))
    expect(text).not.toContain('PRIVATE-NOTE')
    const { pack, issues } = parseImportedPack(text)
    expect(pack.manifest.origin).toBe('imported')
    expect(pack.lessons).toHaveLength(1)
    expect(issues.filter((i) => i.severity === 'error')).toEqual([])
    const r1 = importPackText(text)
    expect(r1.summary.manifest.id).toBe('shared-2')
    expect(r1.summary.manifest.origin).toBe('imported')
    expect(importPackText(text).summary.manifest.id).toBe('shared-3')
    expect(loadPack('shared-2').items).toHaveLength(1)
  })
  it('drops unrepairable entries but rejects unusable packs', () => {
    const p = makePack()
    const raw = JSON.parse(serializePack(p))
    raw.items.push({ id: 'bad', type: 'mcq', moduleId: 'm1', promptMd: 'q', choices: ['a'], correct: [0] })
    raw.lessons.push({ id: 'orphan', moduleId: 'zzz', title: 't', bodyMd: 'x' })
    const { pack, issues } = parseImportedPack(JSON.stringify(raw))
    expect(pack.items).toHaveLength(2)
    expect(pack.lessons).toHaveLength(2)
    expect(issues.some((i) => /orphan|moduleId/.test(i.message))).toBe(true)
    expect(() => importPackText('not json')).toThrow(/not valid JSON/)
    expect(() => importPackText('{"foo":1}')).toThrow(/not a study pack/)
    expect(() => importPackText(JSON.stringify({ ...raw, manifest: { ...raw.manifest, modules: [] } }))).toThrow(/cannot be imported/)
  })
  it('keeps sql items only when the pack declares the sql capability', () => {
    const sql = { id: 's1', type: 'sql', moduleId: 'm1', promptMd: 'q', solution: { pglite: 'select 1', mssql: 'select 1' }, hint: '', orderMatters: false, explainMd: '' }
    const withCap = makePack({ capabilities: ['sql'], items: [sql as never] })
    expect(parseImportedPack(serializePack(withCap)).pack.items).toHaveLength(1)
    expect(parseImportedPack(serializePack(makePack({ items: [sql as never] }))).pack.items).toHaveLength(0)
  })
})

describe('notes and settings', () => {
  it('stores notes privately, generates story ids and maintains updatedAt', async () => {
    const empty = await getNotes('demo')
    expect(empty).toEqual({ packId: 'demo', notesMd: '', stories: [] })
    const s1 = await saveNotes({ packId: 'demo', notesMd: 'hi', stories: [{ id: '', title: 'T', situation: 's', action: 'a', result: 'r', tags: ['x'], updatedAt: '' }] })
    expect(s1.stories[0].id).not.toBe('')
    expect(s1.stories[0].updatedAt).not.toBe('')
    const old = s1.stories[0].updatedAt
    await new Promise((r) => setTimeout(r, 5))
    const s2 = await saveNotes({ ...s1, notesMd: 'changed' })
    expect(s2.stories[0].updatedAt).toBe(old)
    const s3 = await saveNotes({ ...s2, stories: [{ ...s2.stories[0], result: 'new' }] })
    expect(s3.stories[0].updatedAt > old).toBe(true)
    expect((await getNotes('demo')).notesMd).toBe('changed')
  })
  it('keeps app settings under a study key without disturbing other settings', async () => {
    expect(loadAppSettings()).toEqual({ theme: 'system', dailyGoalMinutes: 30, onboarded: false, lastPackId: null, generationModel: null })
    setSettings({ activeAi: 'claude' })
    const s = await saveSettings({ theme: 'dark', dailyGoalMinutes: 50, onboarded: true })
    expect(s).toMatchObject({ theme: 'dark', dailyGoalMinutes: 50, onboarded: true })
    expect((await getSettings()).theme).toBe('dark')
    setSettings({ localModel: 'm' })
    expect(getStored().activeAi).toBe('claude')
    expect(loadAppSettings().dailyGoalMinutes).toBe(50)
    const bad = await saveSettings({ theme: 'neon' as never, dailyGoalMinutes: -4 })
    expect(bad.theme).toBe('system')
    expect(bad.dailyGoalMinutes).toBe(30)
    const raw = JSON.parse(readFileSync(join(dir, 'settings.json'), 'utf8'))
    expect(raw.activeAi).toBe('claude')
    expect(raw.study).toBeTruthy()
  })
})


describe('tabs and pages', () => {
  const pg = (id: string, title = `Page ${id}`, bodyMd = `Body of ${id}`) => ({ id, title, bodyMd })
  const fresh = async () => {
    const s = await createEmptyPack('Tabbed', 'skill')
    await saveLesson(s.manifest.id, lesson('l1', 'getting-started'))
    await saveItem(s.manifest.id, recall('i1', 'getting-started'))
    return s.manifest.id
  }

  it('saveTabs round trips rename, reorder, hide and pages, and writes pages.json', async () => {
    const id = await fresh()
    const p = await saveTabs(id, [{ id: 'page:recipes' }, { id: 'practise', label: 'Drills' }, { id: 'learn', hidden: true }], [pg('recipes', 'Recipes')])
    expect(p.pages).toEqual([pg('recipes', 'Recipes')])
    expect(p.manifest.tabs).toEqual([{ id: 'page:recipes' }, { id: 'practise', label: 'Drills' }, { id: 'learn', hidden: true }])
    expect(JSON.parse(readFileSync(join(dir, 'packs', id, 'pages.json'), 'utf8'))).toEqual([pg('recipes', 'Recipes')])
    const back = loadPack(id)
    expect(back.pages).toEqual(p.pages)
    expect(back.manifest.tabs).toEqual(p.manifest.tabs)
    expect(back.manifest.version).toBeGreaterThan(1)
    expect(packTabs(back).map((t) => [t.id, t.label])).toEqual([['page:recipes', 'Recipes'], ['practise', 'Drills'], ['review', 'Review'], ['notes', 'Notes']])
    // lessons, items and the cheatsheet are untouched
    expect(back.lessons).toHaveLength(1)
    expect(back.items).toHaveLength(1)
  })

  it('removing a page drops its tab; removing every page deletes the field and empties pages.json', async () => {
    const id = await fresh()
    await saveTabs(id, [{ id: 'page:a' }, { id: 'learn' }, { id: 'page:b' }], [pg('a'), pg('b')])
    let p = await saveTabs(id, loadPack(id).manifest.tabs!, [pg('b')])
    expect(p.manifest.tabs).toEqual([{ id: 'learn' }, { id: 'page:b' }])
    p = await saveTabs(id, p.manifest.tabs!, [])
    expect(p.manifest.tabs).toEqual([{ id: 'learn' }])
    expect(p.pages).toBeUndefined()
    expect(JSON.parse(readFileSync(join(dir, 'packs', id, 'pages.json'), 'utf8'))).toEqual([])
    expect(loadPack(id).pages).toBeUndefined()
    expect(packTabs(loadPack(id)).some((t) => t.id.startsWith('page:'))).toBe(false)
  })

  it('an empty tab list removes manifest.tabs; junk in the list is cleaned, not stored', async () => {
    const id = await fresh()
    await saveTabs(id, [{ id: 'learn', hidden: true }], [])
    let p = await saveTabs(id, [], [])
    expect(p.manifest.tabs).toBeUndefined()
    p = await saveTabs(id, [{ id: 'nope' as never }, { id: 'page:ghost' }, { id: 'review', label: '  Quiz  ' }, { id: 'review' }, null as never], [])
    expect(p.manifest.tabs).toEqual([{ id: 'review', label: 'Quiz' }])
    p = await saveTabs(id, 'bad' as never, [])
    expect(p.manifest.tabs).toBeUndefined()
  })

  it('page ids are slugged and made unique; titles are tidied; an empty body is kept; a page without a title is refused', async () => {
    const id = await fresh()
    const p = await saveTabs(id, [], [pg('My Page!', 'First'), pg('my-page', '  Second   one '), { id: '', title: 'No id', bodyMd: '' }])
    expect(p.pages!.map((x) => x.id)).toEqual(['my-page', 'my-page-2', 'no-id'])
    expect(p.pages![1].title).toBe('Second one')
    expect(p.pages![2].bodyMd).toBe('')
    await expect(saveTabs(id, [], [pg('x', '   ')])).rejects.toThrow(/title/)
    await expect(saveTabs(id, [], 'x' as never)).rejects.toThrow(/list of pages/)
    expect(loadPack(id).pages).toHaveLength(3) // a refused save changes nothing
  })

  it('page titles are capped at the tab label length', async () => {
    const id = await fresh()
    const p = await saveTabs(id, [], [pg('long', 'L'.repeat(60))])
    expect(p.pages![0].title).toHaveLength(MAX_TAB_LABEL)
  })

  it('built-in packs refuse saveTabs, and a missing pack is reported', async () => {
    for (const id of ['sql-server', 'folder-pack']) await expect(saveTabs(id, [], [])).rejects.toThrow(/Built-in packs are read-only/)
    await expect(saveTabs('missing', [], [])).rejects.toThrow(/Pack not found/)
  })

  it('20 parallel saveTabs and saveItem calls lose nothing', async () => {
    const id = await fresh()
    await Promise.all([
      ...Array.from({ length: 10 }, (_, n) => saveItem(id, recall(`p${n}`, 'getting-started'))),
      ...Array.from({ length: 10 }, (_, n) => saveTabs(id, [{ id: 'learn', label: `L${n}` }], [pg('a')]))
    ])
    const p = loadPack(id)
    expect(p.items).toHaveLength(11)
    expect(p.pages).toHaveLength(1)
  })

  it('duplicate keeps tabs and pages; the copy is independent', async () => {
    const id = await fresh()
    await saveTabs(id, [{ id: 'page:a' }, { id: 'learn', label: 'Method' }], [pg('a', 'Alpha')])
    const copy = await duplicatePack(id, 'Tabbed copy')
    const c = loadPack(copy.manifest.id)
    expect(c.pages).toEqual([pg('a', 'Alpha')])
    expect(c.manifest.tabs).toEqual([{ id: 'page:a' }, { id: 'learn', label: 'Method' }])
    await saveTabs(copy.manifest.id, [], [])
    expect(loadPack(id).pages).toHaveLength(1)
  })

  it('duplicating a built-in pack gives no tabs or pages field', async () => {
    const c = loadPack((await duplicatePack('folder-pack', 'Plain copy')).manifest.id)
    expect(c.pages).toBeUndefined()
    expect(c.manifest.tabs).toBeUndefined()
    expect(existsSync(join(dir, 'packs', c.manifest.id, 'pages.json'))).toBe(false)
  })

  it('export carries pages and tabs; a pack without them exports without the fields; import restores them', async () => {
    const id = await fresh()
    expect(Object.keys(JSON.parse(serializePack(loadPack(id))))).not.toContain('pages')
    await saveTabs(id, [{ id: 'page:a' }, { id: 'review', hidden: true }, { id: 'learn', label: 'Method' }], [pg('a', 'Alpha', 'Some **markdown**')])
    const text = serializePack(loadPack(id))
    const raw = JSON.parse(text)
    expect(raw.pages).toEqual([pg('a', 'Alpha', 'Some **markdown**')])
    expect(raw.manifest.tabs).toHaveLength(3)
    const r = importPackText(text)
    expect(r.issues.filter((i) => i.severity === 'error')).toEqual([])
    const imp = loadPack(r.summary.manifest.id)
    expect(imp.pages).toEqual(raw.pages)
    expect(imp.manifest.tabs).toEqual(raw.manifest.tabs)
    expect(packTabs(imp).map((t) => t.id)).toEqual(['page:a', 'learn', 'practise', 'notes'])
  })

  it('a pack that is only pages imports; with no lessons, items or pages it is still refused', () => {
    const base = makePack({ lessons: [], items: [] })
    base.cheatsheet = []
    const none = JSON.stringify({ manifest: base.manifest, lessons: [], items: [], cheatsheet: [] })
    expect(() => importPackText(none)).toThrow(/no lessons or practice items/)
    const only = JSON.stringify({ manifest: { ...base.manifest, tabs: [{ id: 'page:notes-page' }] }, lessons: [], items: [], cheatsheet: [], pages: [pg('notes-page', 'Timeline')] })
    const r = importPackText(only)
    expect(r.issues.filter((i) => i.severity === 'error')).toEqual([])
    expect(r.summary.counts).toMatchObject({ lessons: 0, items: 0 })
    expect(packTabs(loadPack(r.summary.manifest.id)).map((t) => t.id)).toEqual(['page:notes-page', 'notes'])
  })

  it('import cleans junk tabs and junk pages instead of failing', () => {
    const p = makePack()
    const text = JSON.stringify({
      manifest: { ...p.manifest, tabs: [{ id: 'learn', label: 'Z'.repeat(80) }, { id: 'learn' }, { id: 'bogus' }, { id: 'page:ghost' }, { id: 'page:real', label: 'x' }, 7, null, { id: 'review', hidden: true }] },
      lessons: p.lessons, items: p.items, cheatsheet: p.cheatsheet,
      pages: [pg('real', 'Real'), { id: 'no-title', title: '', bodyMd: 'x' }, 'junk', null, pg('real', 'Real again')]
    })
    const r = importPackText(text)
    expect(r.issues.filter((i) => i.severity === 'error').map((i) => i.where)).toEqual(['pages[1]', 'pages[2]', 'pages[3]'])
    const imp = loadPack(r.summary.manifest.id)
    expect(imp.pages!.map((x) => x.id)).toEqual(['real', 'real-2'])
    expect(imp.manifest.tabs).toEqual([{ id: 'learn', label: 'Z'.repeat(MAX_TAB_LABEL) }, { id: 'page:real' }, { id: 'review', hidden: true }])
  })

  it('import with tabs or pages of the wrong type does not throw and drops them', () => {
    const p = makePack()
    for (const extra of [{ pages: 'nope' }, { pages: { a: 1 } }, { pages: 5 }]) {
      const text = JSON.stringify({ manifest: { ...p.manifest, tabs: 'learn' }, lessons: p.lessons, items: p.items, cheatsheet: p.cheatsheet, ...extra })
      const r = importPackText(text)
      const imp = loadPack(r.summary.manifest.id)
      expect(imp.pages).toBeUndefined()
      expect(imp.manifest.tabs).toBeUndefined()
    }
  })

  it('parseImportedPack on a pack with a listed page that was dropped leaves no dangling tab', () => {
    const p = makePack()
    const { pack } = parseImportedPack(JSON.stringify({ manifest: { ...p.manifest, tabs: [{ id: 'page:a' }, { id: 'learn' }] }, lessons: p.lessons, items: p.items, cheatsheet: [], pages: [{ id: 'a', title: '' }] }))
    expect(pack.manifest.tabs).toEqual([{ id: 'learn' }])
    expect(pack.pages).toBeUndefined()
  })

  it('validatePack warns about a tab or page that points at nothing, and about an empty page', async () => {
    const id = await fresh()
    updatePack(id, (pk) => { pk.manifest.tabs = [{ id: 'page:ghost' }, { id: 'zzz' as never }]; pk.pages = [{ id: 'e', title: 'Empty', bodyMd: '' }] })
    const issues = await validatePack(id)
    const text = issues.map((i) => `${i.severity}:${i.where}:${i.message}`).join('|')
    expect(text).toMatch(/warning:tabs:tab "page:ghost" is ignored/)
    expect(text).toMatch(/warning:tabs:tab "zzz" is ignored/)
    expect(text).toMatch(/warning:page:e:page is empty/)
    expect(issues.filter((i) => i.severity === 'error')).toEqual([])
  })
})
