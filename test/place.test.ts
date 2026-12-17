import { beforeEach, describe, expect, it, vi } from 'vitest'

// place.ts keeps everything in localStorage; node has none, so give it a plain in-memory one.
class Mem {
  [k: string]: unknown
  getItem(k: string): string | null { return Object.prototype.hasOwnProperty.call(this, k) ? (this[k] as string) : null }
  setItem(k: string, v: string): void { this[k] = String(v) }
  removeItem(k: string): void { delete this[k] }
}
let place: typeof import('../src/renderer/src/lib/place')
beforeEach(async () => {
  vi.resetModules()
  vi.stubGlobal('localStorage', new Mem())
  place = await import('../src/renderer/src/lib/place')
})

describe('places', () => {
  it('a pack and each of its tabs open where they were left', () => {
    expect(place.packPlace('a')).toBe('/pack/a')
    place.rememberPlace('a', 'learn', '/pack/a/learn/l2')
    place.rememberPlace('a', 'practise', '/pack/a/practise/i7')
    place.rememberPlace('b', 'reference', '/pack/b/reference')
    expect(place.packPlace('a')).toBe('/pack/a/practise/i7')
    expect(place.tabPlace('a', 'learn')).toBe('/pack/a/learn/l2')
    expect(place.packPlace('b')).toBe('/pack/b/reference')
    expect(place.tabPlace('b', 'learn')).toBe('/pack/b/learn')
  })
  it('forgets a screen that no longer exists, and a deleted pack', () => {
    place.rememberPlace('a', 'learn', '/pack/a/learn/gone')
    place.forgetTab('a', 'learn')
    expect(place.packPlace('a')).toBe('/pack/a')
    expect(place.tabPlace('a', 'learn')).toBe('/pack/a/learn')
    place.rememberPlace('a', 'learn', '/pack/a/learn/l1')
    place.writeDraft('a/i1', 'half an answer')
    place.forgetPack('a')
    expect(place.packPlace('a')).toBe('/pack/a')
    expect(place.readDraft('a/i1')).toBe('')
  })
  it('continues studying from the last lesson, not from the overview', () => {
    place.rememberPlace('a', 'learn', '/pack/a/learn/l2')
    place.rememberPlace('a', 'overview', '/pack/a')
    expect(place.studyPlace('a')).toBe('/pack/a/learn/l2')
  })
  it('remembers each page of a pack on its own', () => {
    place.rememberPlace('a', 'page:recipes', '/pack/a/page/recipes')
    place.rememberPlace('a', 'page:timeline', '/pack/a/page/timeline')
    expect(place.tabPlace('a', 'page:recipes')).toBe('/pack/a/page/recipes')
    expect(place.tabPlace('a', 'page:timeline')).toBe('/pack/a/page/timeline')
    expect(place.tabPlace('a', 'page:other')).toBe('/pack/a/page/other')
    expect(place.packPlace('a')).toBe('/pack/a/page/timeline')
    expect(place.studyPlace('a')).toBe('/pack/a/page/timeline')
    place.forgetTab('a', 'page:timeline')
    expect(place.packPlace('a')).toBe('/pack/a')
    expect(place.tabPlace('a', 'page:recipes')).toBe('/pack/a/page/recipes')
  })
  it('names the tab-bar key of a route', () => {
    expect(place.tabKey({ tab: 'page', subId: 'recipes' })).toBe('page:recipes')
    expect(place.tabKey({ tab: 'learn', subId: 'l1' })).toBe('learn')
    expect(place.tabKey({})).toBe('overview')
  })
  it('survives damaged storage', () => {
    localStorage.setItem('payirchi.places', '{not json')
    expect(place.packPlace('a')).toBe('/pack/a')
  })
})

describe('sessions, drafts and scroll', () => {
  it('resumes a running set but not a finished one or one with a removed item', () => {
    const s = { ...place.newSession(['x', 'y'], 'Weak spots'), idx: 1 }
    place.saveSession('a', 'practise', s)
    expect(place.loadSession('a', 'practise', () => true)).toEqual(s)
    expect(place.loadSession('a', 'practise', (id) => id !== 'y')).toBeNull()
    place.saveSession('a', 'practise', { ...s, idx: 2 })
    expect(place.loadSession('a', 'practise', () => true)).toBeNull()
  })
  it('keeps a draft until it is emptied', () => {
    place.writeDraft('a/i1', 'text')
    expect(place.readDraft('a/i1')).toBe('text')
    place.writeDraft('a/i1', '')
    expect(place.readDraft('a/i1')).toBe('')
  })
  it('restores the same pixel at the same height, else the same proportion', () => {
    place.saveScroll('k', { y: 500, h: 2000 })
    expect(place.scrollTarget('k', 2000)).toBe(500)
    expect(place.scrollTarget('k', 1000)).toBe(250)
    expect(place.scrollTarget('other', 1000)).toBe(0)
  })
})
