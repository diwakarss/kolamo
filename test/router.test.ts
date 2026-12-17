import { describe, expect, it } from 'vitest'
import { link, parseRoute, paths } from '../src/renderer/src/lib/router'

describe('parseRoute', () => {
  it('separates the path from the query string', () => {
    const r = parseRoute('#/pack/ai/practise?module=failures&type=diagnose')
    expect(r).toMatchObject({ name: 'pack', packId: 'ai', tab: 'practise', rest: [], path: '/pack/ai/practise' })
    expect(r.query).toEqual({ module: 'failures', type: 'diagnose' })
  })
  it('keeps item ids and decodes both parts', () => {
    const r = parseRoute('#/pack/ai/practise/e-rag?status=due&q=a%20b')
    expect(r.rest).toEqual(['e-rag'])
    expect(r.subId).toBe('e-rag')
    expect(r.query).toEqual({ status: 'due', q: 'a b' })
  })
  it('works for lessons, studio and routes without a query', () => {
    expect(parseRoute('#/pack/ai/practise?lesson=case-lifecycle').query.lesson).toBe('case-lifecycle')
    expect(parseRoute('#/studio/my-pack?x=1')).toMatchObject({ name: 'studio', packId: 'my-pack', query: { x: '1' } })
    expect(parseRoute('#/')).toMatchObject({ name: 'library', query: {} })
    expect(parseRoute('#/settings?a=b')).toMatchObject({ name: 'settings', query: { a: 'b' } })
    expect(parseRoute('#/pack/ai')).toMatchObject({ tab: 'overview', query: {} })
    expect(parseRoute('#/nowhere?x=1').name).toBe('notfound')
  })
  it('a page of the pack is its own tab with the page id after it', () => {
    expect(parseRoute('#/pack/bread/page/recipes')).toMatchObject({ name: 'pack', packId: 'bread', tab: 'page', rest: ['recipes'], subId: 'recipes' })
    expect(paths.pack('bread', 'page', 'recipes')).toBe('/pack/bread/page/recipes')
  })
  it('a query never turns the tab into an unknown tab', () => {
    expect(parseRoute('#/pack/x/practise?module=y').tab).toBe('practise')
    expect(parseRoute('#/pack/x/review?foo').tab).toBe('review')
  })
  it('link() and paths keep a query intact', () => {
    expect(link(paths.pack('x', 'practise') + '?module=y')).toBe('#/pack/x/practise?module=y')
  })
})
