import { describe, it, expect } from 'vitest'
import { dedupeId, slugify, validateCheatsheet, validateItems, validateLessons, validateOutline, validatePackData } from '../src/main/study/validate'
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
