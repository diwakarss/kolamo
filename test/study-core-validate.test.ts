import { describe, it, expect } from 'vitest'
import { dedupeId, slugify, validateCheatsheet, validateItems, validateLessons, validateOutline, validatePackData, validatePages } from '../src/main/study/validate'
import { lesson, makePack, recall } from './fixtures/core/factory'
import type { Pack, PackItem } from '../src/shared/pack'

const errors = (p: Pack): string[] => validatePackData(p).filter((i) => i.severity === 'error').map((i) => i.message)
const warnings = (p: Pack): string[] => validatePackData(p).filter((i) => i.severity === 'warning').map((i) => i.message)
const withItem = (it: unknown, caps: 'sql'[] = []): Pack => makePack({ items: [it as PackItem], capabilities: caps })
const mcq = (over: object = {}): unknown => ({ ...recall('q1'), type: 'mcq', choices: ['a', 'b'], correct: [0], explainMd: 'e', ...over })
const explain = (over: object = {}): unknown => ({ ...recall('q1'), type: 'explain', rubric: [{ point: 'p', weight: 1 }], modelAnswerMd: 'm', followUps: [], personal: false, ...over })
const diagnose = (over: object = {}): unknown => ({
  ...recall('q1'), type: 'diagnose', artifact: { kind: 'log', text: 'boom' }, questionMd: 'what?', expectedFindings: [{ point: 'p', weight: 2 }], askFor: [], modelAnswerMd: 'm', ...over
})
const sequence = (over: object = {}): unknown => ({ ...recall('q1'), type: 'sequence', steps: ['a', 'b', 'c'], explainMd: '', ...over })

describe('validatePackData: a clean pack', () => {
  it('has no errors', () => {
    expect(errors(makePack())).toEqual([])
  })
  it('accepts every item type when well formed', () => {
    const p = makePack({ items: [recall('r'), mcq({ id: 'm' }), explain({ id: 'e' }), diagnose({ id: 'd' }), sequence({ id: 's' })] as PackItem[] })
    expect(errors(p)).toEqual([])
  })
})

describe('validatePackData: errors, one failing fixture per rule', () => {
  it('duplicate and non-slug ids', () => {
    expect(errors(makePack({ lessons: [lesson('l1'), lesson('l1')] })).join()).toMatch(/duplicate lesson id/)
    expect(errors(makePack({ lessons: [lesson('Bad Id')] })).join()).toMatch(/lesson id must be a slug/)
    expect(errors(makePack({ items: [recall('i1'), recall('i1')] })).join()).toMatch(/duplicate item id/)
    const dupMod = makePack()
    dupMod.manifest.modules[1].id = 'm1'
    expect(errors(dupMod).join()).toMatch(/duplicate module id/)
  })
  it('unresolved references', () => {
    expect(errors(makePack({ lessons: [lesson('l1', 'nope')] })).join()).toMatch(/moduleId "nope" does not exist/)
    expect(errors(makePack({ items: [recall('i1', 'nope')] })).join()).toMatch(/moduleId "nope"/)
    expect(errors(makePack({ items: [recall('i1', 'm1', { lessonId: 'ghost' })] })).join()).toMatch(/lessonId "ghost"/)
  })
  it('mcq rules', () => {
    expect(errors(withItem(mcq({ correct: [] }))).join()).toMatch(/correct must not be empty/)
    expect(errors(withItem(mcq({ correct: [5] }))).join()).toMatch(/outside the choices/)
    expect(errors(withItem(mcq({ choices: ['only'] }))).join()).toMatch(/at least 2/)
  })
  it('rubric and expected findings', () => {
    expect(errors(withItem(explain({ rubric: [] }))).join()).toMatch(/rubric must be a non-empty/)
    expect(errors(withItem(explain({ rubric: [{ point: 'p', weight: 0 }] }))).join()).toMatch(/positive/)
    expect(errors(withItem(diagnose({ expectedFindings: [] }))).join()).toMatch(/expectedFindings must be a non-empty/)
    expect(errors(withItem(diagnose({ expectedFindings: [{ point: 'p', weight: -1 }] }))).join()).toMatch(/positive/)
  })
  it('sequence needs 3 steps', () => {
    expect(errors(withItem(sequence({ steps: ['a', 'b'] }))).join()).toMatch(/at least 3/)
  })
  it('lesson body must not be empty', () => {
    expect(errors(makePack({ lessons: [lesson('l1', 'm1', { bodyMd: '  ' })] })).join()).toMatch(/body is empty/)
  })
  it('sources need http(s) urls', () => {
    const p = makePack({ lessons: [lesson('l1', 'm1', { sources: [{ title: 't', url: 'ftp://x', reachable: null }] })] })
    expect(errors(p).join()).toMatch(/http\(s\)/)
  })
  it('sql items need the sql capability', () => {
    const sql = { ...recall('s1'), type: 'sql', kind: 'exercise', promptMd: 'q', hint: '', solution: { pglite: 'select 1', mssql: 'select 1' }, orderMatters: false, explainMd: '' }
    expect(errors(withItem(sql)).join()).toMatch(/need the "sql" capability/)
    expect(errors(withItem(sql, ['sql']))).toEqual([])
  })
  it('manifest fields', () => {
    const p = makePack()
    ;(p.manifest as unknown as Record<string, unknown>).title = undefined
    ;(p.manifest as unknown as Record<string, unknown>).goal = 'nonsense'
    expect(errors(p).join()).toMatch(/title is missing/)
    expect(errors(p).join()).toMatch(/goal must be one of/)
    expect(validatePackData({} as Pack)[0].message).toMatch(/no manifest/)
  })
  it('modules must be ordered', () => {
    const p = makePack()
    p.manifest.modules[1].order = 1
    expect(errors(p).join()).toMatch(/ascending/)
  })
  it('diagnose artifact needs text', () => {
    expect(errors(withItem(diagnose({ artifact: { kind: 'log', text: '' } }))).join()).toMatch(/artifact.text/)
  })
})

describe('validatePackData: warnings', () => {
  it('lesson with no sources, short body, empty module, duplicate prompts', () => {
    const p = makePack({ lessons: [lesson('l1', 'm1', { sources: [], bodyMd: 'too short' })], items: [recall('i1', 'm1', { promptMd: 'Same' }), recall('i2', 'm1', { promptMd: ' same ' })] })
    const w = warnings(p).join('|')
    expect(w).toMatch(/no sources/)
    expect(w).toMatch(/very short/)
    expect(w).toMatch(/same prompt as item i1/)
    expect(w).toMatch(/module has no lessons/)
    expect(w).toMatch(/module has no practice items/)
    expect(errors(p)).toEqual([])
  })
  it('does not flag verified builtin lessons without sources', () => {
    const p = makePack({ lessons: [lesson('l1', 'm1', { sources: [], verified: true })] })
    p.manifest.origin = 'builtin'
    expect(warnings(p).join()).not.toMatch(/no sources/)
  })
})

describe('fragment validators', () => {
  it('slugify and dedupe', () => {
    expect(slugify('  Hello, World! Ünï  ')).toBe('hello-world-uni')
    const t = new Set(['a'])
    expect(dedupeId('a', t)).toBe('a-2')
    expect(dedupeId('a', t)).toBe('a-3')
  })
  it('validateLessons coerces, slugifies, dedupes and drops bad sources and unknown modules', () => {
    const r = validateLessons(
      [
        { id: 'My Lesson', moduleId: 'm1', title: 'A', bodyMd: 'text '.repeat(150), order: '2', minutes: '7', sources: [{ title: 'ok', url: 'https://x.dev/a' }, { title: 'bad', url: 'javascript:alert(1)' }] },
        { id: 'My Lesson', moduleId: 'm1', title: 'B', bodyMd: 'text' },
        { id: 'z', moduleId: 'zzz', title: 'C', bodyMd: 'text' },
        { id: 'y', moduleId: 'm1', title: '', bodyMd: 'text' },
        'garbage'
      ],
      ['m1'], 'lessons'
    )
    expect(r.ok.map((l) => l.id)).toEqual(['my-lesson', 'my-lesson-2'])
    expect(r.ok[0]).toMatchObject({ order: 2, minutes: 7, difficulty: 'intermediate', verified: false, keyPoints: [] })
    expect(r.ok[0].sources).toHaveLength(1)
    expect(r.issues.filter((i) => i.severity === 'error')).toHaveLength(3)
    expect(r.issues.some((i) => /not an http/.test(i.message))).toBe(true)
    expect(r.issues[0].where).toMatch(/^lessons\[/)
    expect(validateLessons([{ id: 'l', moduleId: 'm1', title: 't', bodyMd: 'b' }], ['m1'], 'x', { takenIds: ['l'] }).ok[0].id).toBe('l-2')
    expect(validateLessons('nope', [], 'x').issues).toHaveLength(1)
  })
  it('validateItems coerces tags, difficulty and numeric strings; drops what cannot be repaired', () => {
    const r = validateItems(
      [
        { type: 'mcq', moduleId: 'm1', lessonId: 'ghost', title: 'T', promptMd: 'q', choices: ['a', 'b', 'c'], correct: '2' },
        { type: 'explain', moduleId: 'm1', promptMd: 'q', rubric: ['covers x', { point: 'y', weight: '3' }, { point: 'bad', weight: 0 }], modelAnswerMd: 'm' },
        { type: 'mcq', moduleId: 'm1', promptMd: 'q', choices: ['a', 'b'], correct: [9] },
        { type: 'sequence', moduleId: 'm1', promptMd: 'q', steps: ['a', 'b'] },
        { type: 'sql', moduleId: 'm1', promptMd: 'q', solution: { pglite: 'a', mssql: 'b' } },
        { type: 'recall', moduleId: 'nope', promptMd: 'q', answerMd: 'a' },
        { type: 'wat', moduleId: 'm1' },
        { type: 'diagnose', moduleId: 'm1', artifact: { kind: 'weird', text: 'log' }, questionMd: 'q', expectedFindings: [{ point: 'f', weight: 1 }], modelAnswerMd: 'm' }
      ],
      ['m1'], ['l1'], 'items'
    )
    expect(r.ok.map((i) => i.type)).toEqual(['mcq', 'explain', 'diagnose'])
    expect(r.ok[0]).toMatchObject({ correct: [2], tags: [], difficulty: 'intermediate' })
    expect(r.ok[0].lessonId).toBeUndefined()
    expect(r.ok[1]).toMatchObject({ rubric: [{ point: 'covers x', weight: 1 }, { point: 'y', weight: 3 }], personal: false, followUps: [] })
    expect(r.ok[2]).toMatchObject({ artifact: { kind: 'output', text: 'log' }, askFor: [] })
    expect(r.issues.some((i) => /sql items are not allowed/.test(i.message))).toBe(true)
    expect(r.issues.filter((i) => i.severity === 'error')).toHaveLength(5)
    const ids = r.ok.map((i) => i.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(validateItems([{ type: 'sql', moduleId: 'm1', promptMd: 'q', solution: { pglite: 'a', mssql: 'b' } }], ['m1'], [], 'x', { allowSql: true }).ok).toHaveLength(1)
  })
  it('validateCheatsheet drops incomplete rows and defaults the section', () => {
    const r = validateCheatsheet([{ term: 't', meaningMd: 'm' }, { section: 's', term: '', meaningMd: 'm' }, { section: 's', term: 't', meaningMd: 'm', example: 'e' }], 'cheat')
    expect(r.ok).toEqual([{ section: 'General', term: 't', meaningMd: 'm' }, { section: 's', term: 't', meaningMd: 'm', example: 'e' }])
    expect(r.issues).toHaveLength(2)
  })
  it('validateOutline repairs ids and item plans, rejects an empty outline', () => {
    const r = validateOutline({
      title: 'T',
      modules: [
        { title: 'Intro to X', lessons: [{ title: 'L1' }, ''], itemPlan: { recall: '4', sql: 3, mcq: -1 } },
        { id: 'intro-to-x', title: 'Intro to X', lessons: [] }
      ]
    })
    expect(r.ok!.icon).toBe('BookOpen')
    expect(r.ok!.modules.map((m) => m.id)).toEqual(['intro-to-x', 'intro-to-x-2'])
    expect(r.ok!.modules[0].itemPlan).toEqual({ recall: 4 })
    expect(r.ok!.modules[0].lessons).toEqual([{ title: 'L1', summary: '', minutes: 8 }])
    expect(validateOutline({ title: 'T', modules: [] }).ok).toBeNull()
    expect(validateOutline(null).ok).toBeNull()
    expect(validateOutline({ modules: [{ title: 'x' }] }).ok).toBeNull()
  })
})


describe('validatePackData: pages, tabs and bare packs', () => {
  const page = (over: object = {}): never => ({ id: 'recipes', title: 'Recipes', bodyMd: 'Body', ...over }) as never
  const all = (p: Pack): string[] => validatePackData(p).map((i) => `${i.severity}:${i.where}:${i.message}`)
  it('a well formed page and tab list are clean', () => {
    const p = makePack()
    p.pages = [page()]
    p.manifest.tabs = [{ id: 'page:recipes' }, { id: 'learn', label: 'Method' }]
    expect(all(p).filter((x) => /page|tab/.test(x))).toEqual([])
  })
  it('page errors: non-slug id, duplicate id, empty title; empty body is a warning', () => {
    const p = makePack()
    p.pages = [page({ id: 'Bad Id' }), page({ id: 'a' }), page({ id: 'a' }), page({ id: 'b', title: '  ' }), page({ id: 'c', bodyMd: '  ' })]
    const e = errors(p).join('|')
    expect(e).toMatch(/page id must be a slug/)
    expect(e).toMatch(/duplicate page id/)
    expect(e).toMatch(/page title is empty/)
    expect(warnings(p)).toContain('page is empty')
  })
  it('pages or tabs that are not lists are errors, not crashes', () => {
    const p = makePack()
    p.pages = 'x' as never
    p.manifest.tabs = 'y' as never
    expect(errors(p)).toEqual(expect.arrayContaining(['pages must be a list', 'tabs must be a list']))
  })
  it('a tab that points at nothing is a warning only', () => {
    const p = makePack()
    p.manifest.tabs = [{ id: 'page:ghost' }, { id: 'nope' as never }, { id: 'learn' }, null as never]
    expect(warnings(p).filter((w) => /ignored/.test(w))).toHaveLength(3)
    expect(errors(p)).toEqual([])
  })
  it('a pack with lessons but no practice (or practice but no lessons) is not told it is missing the other', () => {
    const lessonsOnly = makePack({ items: [] })
    expect(warnings(lessonsOnly).join()).not.toMatch(/no practice items/)
    expect(warnings(lessonsOnly).join()).not.toMatch(/module has no lessons/) // m1 and m2 both have one
    const itemsOnly = makePack({ lessons: [] })
    expect(warnings(itemsOnly).join()).not.toMatch(/module has no lessons/)
    const oneGap = makePack({ lessons: [lesson('l1', 'm1')] })
    expect(warnings(oneGap).join()).toMatch(/module has no lessons/) // m2, while the pack does have lessons
  })
  it('a pack with neither lessons nor items (pages only) gets no "module has no ..." warnings', () => {
    const p = makePack({ lessons: [], items: [] })
    p.pages = [page()]
    expect(warnings(p).filter((w) => /module has no/.test(w))).toEqual([])
  })
})

describe('validatePages', () => {
  it('slugs ids, falls back to the title, dedupes, tidies titles, keeps order', () => {
    const r = validatePages([{ id: 'A B', title: 'x' }, { title: 'A B' }, { title: 'A B' }, { id: '', title: '!!!' }], 'pages')
    expect(r.ok.map((p) => p.id)).toEqual(['a-b', 'a-b-2', 'a-b-3', 'page-4'])
    expect(r.issues).toEqual([])
  })
  it('drops entries without a title as errors and non-lists wholesale', () => {
    const r = validatePages([null, 'x', { id: 'a' }, { id: 'b', title: 'B', bodyMd: 5 }], 'pages')
    expect(r.ok).toEqual([{ id: 'b', title: 'B', bodyMd: '' }])
    expect(r.issues.map((i) => i.where)).toEqual(['pages[0]', 'pages[1]', 'pages[2]'])
    expect(r.issues.every((i) => i.severity === 'error')).toBe(true)
    expect(validatePages(undefined, 'pages').ok).toEqual([])
    expect(validatePages('x', 'pages').issues).toHaveLength(1)
  })
  it('trims the body', () => expect(validatePages([{ title: 'T', bodyMd: '\n  hello \n' }], 'p').ok[0].bodyMd).toBe('hello'))
})

describe('validateOutline: tabs', () => {
  const mod = (over: object = {}): object => ({ title: 'M', lessons: [{ title: 'L' }], itemPlan: { recall: 2 }, ...over })
  const tabsOf = (tabs: unknown, modules: object[] = [mod()]) => validateOutline({ title: 'T', modules, tabs }).ok!.tabs
  it('absent or not a list: no tabs field at all (the old behaviour)', () => {
    expect(validateOutline({ title: 'T', modules: [mod()] }).ok!).not.toHaveProperty('tabs')
    for (const t of ['learn', 5, {}, null]) expect(validateOutline({ title: 'T', modules: [mod()], tabs: t }).ok!).not.toHaveProperty('tabs')
  })
  it('sections as plain strings or objects, any case, with default and custom labels', () => {
    expect(tabsOf(['Learn', { id: 'practise', label: ' Drills ' }, 'interview', { id: 'reference', title: 'Facts' }])).toEqual([
      { id: 'learn', label: 'Learn' }, { id: 'practise', label: 'Drills' }, { id: 'interview', label: 'Interview' }, { id: 'reference', label: 'Facts' }
    ])
  })
  it('a page becomes page:<slug> with its label and summary; duplicates are numbered', () => {
    const t = tabsOf([{ id: 'page', label: 'Recipes', summary: 'what to bake' }, { id: 'page', label: 'Recipes' }, { id: 'page:timeline', label: 'Timeline', summary: 'nine' }, { id: 'page', label: '' }])!
    expect(t.filter((x) => x.id.startsWith('page:'))).toEqual([
      { id: 'page:recipes', label: 'Recipes', summary: 'what to bake' },
      { id: 'page:recipes-2', label: 'Recipes', summary: '' },
      { id: 'page:timeline', label: 'Timeline', summary: 'nine' }
    ])
  })
  it('a page without a label is dropped with a warning; more than MAX_PAGES pages are dropped with a warning', () => {
    const r = validateOutline({ title: 'T', modules: [mod()], tabs: [{ id: 'page' }, ...Array.from({ length: 8 }, (_, i) => ({ id: 'page', label: `P${i}` }))] })
    expect(r.ok!.tabs!.filter((x) => x.id.startsWith('page:'))).toHaveLength(6)
    expect(r.issues.filter((i) => i.severity === 'warning' && i.where === 'outline.tabs')).toHaveLength(3)
  })
  it('labels are capped; Review, Notes, Overview are silently ignored; unknown ids warn', () => {
    const r = validateOutline({ title: 'T', modules: [mod()], tabs: [{ id: 'learn', label: 'q'.repeat(60) }, 'review', 'notes', 'overview', 'sandbox', 'bogus', 42, null] })
    expect(r.ok!.tabs![0].label).toHaveLength(24)
    expect(r.issues.map((i) => i.message)).toEqual(['tab "sandbox" ignored', 'tab "bogus" ignored', 'tab "42" ignored'])
    expect(r.ok!.tabs!.map((t) => t.id)).toEqual(['learn', 'practise'])
  })
  it('duplicate sections keep the first', () => {
    expect(tabsOf([{ id: 'learn', label: 'A' }, { id: 'learn', label: 'B' }])!.find((t) => t.id === 'learn')!.label).toBe('A')
  })
  it('planned lessons and practice are never thrown away: learn and practise are added when forgotten', () => {
    expect(tabsOf(['reference'])!.map((t) => t.id)).toEqual(['learn', 'practise', 'reference'])
    expect(tabsOf([{ id: 'page', label: 'Notes page' }], [mod({ lessons: [] })])!.map((t) => t.id)).toEqual(['practise', 'page:notes-page'])
  })
  it('a pack with no lessons and no practice is allowed: only what was listed', () => {
    expect(tabsOf([{ id: 'page', label: 'Timeline' }], [mod({ lessons: [], itemPlan: {} })])!.map((t) => t.id)).toEqual(['page:timeline'])
    expect(tabsOf(['reference'], [mod({ lessons: [], itemPlan: {} })])!.map((t) => t.id)).toEqual(['reference'])
  })
  it('an empty list with nothing planned gives no tabs; with planned lessons it still gets learn', () => {
    expect(tabsOf([], [mod({ lessons: [], itemPlan: {} })])).toBeUndefined()
    expect(tabsOf([])!.map((t) => t.id)).toEqual(['learn', 'practise'])
  })
  it('a module with no lessons and no plan survives the outline (outlineProblems is the editor\'s job)', () => {
    const r = validateOutline({ title: 'T', modules: [mod({ lessons: [], itemPlan: {} })], tabs: [{ id: 'page', label: 'P' }] })
    expect(r.ok!.modules).toHaveLength(1)
  })
})
