import { describe, it, expect, beforeEach } from 'vitest'
import { mkdtempSync, existsSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { configureStudyPaths } from '../src/main/study/paths'
import { configureStore } from '../src/main/services/store'
import {
  createEmptyPack, deleteItem, deleteLesson, deletePack, duplicatePack, getPack, importPackText, isBuiltin, listPacks, loadPack,
  packExists, parseImportedPack, saveCheatsheet, saveItem, saveLesson, saveManifest, serializePack, setLessonVerified, uniquePackId,
  updatePack, validatePack, writePack
} from '../src/main/study/packStore'
import { markLessonRead, recordOutcome } from '../src/main/study/progress'
import { getNotes, saveNotes } from '../src/main/study/notes'
import { getSettings, saveSettings, loadAppSettings } from '../src/main/study/settings'
import { setSettings, getSettings as getStored } from '../src/main/services/store'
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
