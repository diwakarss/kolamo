import { useCallback, useEffect, useLayoutEffect, useState, type RefObject } from 'react'
import { storeGet, storeSet } from './format'
import { parseRoute, paths, type PackTab } from './router'

/**
 * Where the learner left off. Kept in localStorage, so it survives switching tabs, switching packs and restarting.
 *  - places: the last screen of every pack, and the last screen of every tab in it
 *  - scroll: how far down each screen was
 *  - sessions: a quick set or review that is still running
 *  - drafts: answers typed but not submitted
 */
/** A tab of the bar: a section, or `page:<id>` for a page of the pack's own. */
export type TabKey = PackTab | `page:${string}`
/** The tab-bar key of a pack route. */
export const tabKey = (r: { tab?: PackTab; subId?: string }): TabKey => (r.tab === 'page' && r.subId ? `page:${r.subId}` : (r.tab ?? 'overview'))
interface PackPlace { last?: string; at?: number; tabs: Partial<Record<TabKey, string>> }
type Places = Record<string, PackPlace>

// These keys keep the app's earlier name: changing the prefix would lose the learner's saved places and drafts.
const PLACES = 'payirchi.places'
const SCROLL = 'payirchi.scroll'
const SCROLL_MAX = 300

function read<T>(key: string, fallback: T): T {
  try {
    const raw = storeGet(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}
function remove(key: string): void {
  try {
    localStorage.removeItem(key)
  } catch {
    /* storage unavailable: fine */
  }
}

// ───────── places ─────────
const places = (): Places => read<Places>(PLACES, {})

/** Record the screen being shown. `path` is the hash without '#', query included. */
export function rememberPlace(packId: string, tab: TabKey, path: string): void {
  const all = places()
  const p = all[packId] ?? { tabs: {} }
  all[packId] = { last: path, at: Date.now(), tabs: { ...p.tabs, [tab]: path } }
  storeSet(PLACES, JSON.stringify(all))
}
/** The remembered screen of one tab no longer exists (lesson deleted, item renamed). */
export function forgetTab(packId: string, tab: TabKey): void {
  const all = places()
  const p = all[packId]
  if (!p) return
  const { [tab]: gone, ...tabs } = p.tabs
  all[packId] = { ...p, tabs, last: p.last === gone ? undefined : p.last }
  storeSet(PLACES, JSON.stringify(all))
}
/** Where a click on a tab goes: the last screen of that tab, else its front page. */
export function tabPlace(packId: string, tab: TabKey): string {
  return places()[packId]?.tabs[tab] ?? (tab.startsWith('page:') ? paths.pack(packId, 'page', tab.slice(5)) : paths.pack(packId, tab as PackTab))
}
/** Where a click on a pack goes: the last screen of that pack, else its overview. */
export function packPlace(packId: string): string {
  return places()[packId]?.last ?? paths.pack(packId)
}
/** When the pack was last on screen (ms), or 0. */
export function placeTime(packId: string): number {
  return places()[packId]?.at ?? 0
}
/** Like packPlace, but never the overview: the place to continue studying from. */
export function studyPlace(packId: string): string {
  const p = places()[packId]
  if (p?.last && !['overview', 'edit'].includes(parseRoute(p.last).tab ?? 'overview')) return p.last
  return p?.tabs.learn ?? paths.pack(packId, 'learn')
}
/** Drop everything remembered about a deleted pack. */
export function forgetPack(packId: string): void {
  const all = places()
  delete all[packId]
  storeSet(PLACES, JSON.stringify(all))
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith(`payirchi.draft.${packId}/`) || k.startsWith(`payirchi.session.${packId}/`) || k.startsWith(`payirchi.ui.${packId}/`)) localStorage.removeItem(k)
  } catch {
    /* ignore */
  }
}

// ───────── running sessions ─────────
export interface SavedSession {
  ids: string[]
  title: string
  queue: string[]
  idx: number
  results: { itemId: string; score: number; pass: boolean; retry: boolean }[]
  skipped: number
  requeued: string[]
  seconds: number
}
const sessionKey = (packId: string, slot: string): string => `payirchi.session.${packId}/${slot}`
export const newSession = (ids: string[], title: string): SavedSession => ({ ids, title, queue: ids, idx: 0, results: [], skipped: 0, requeued: [], seconds: 0 })
export function saveSession(packId: string, slot: string, s: SavedSession): void {
  storeSet(sessionKey(packId, slot), JSON.stringify(s))
}
export function clearSession(packId: string, slot: string): void {
  remove(sessionKey(packId, slot))
}
/** A session saved earlier, unless it is over or one of its items has since been removed from the pack. */
export function loadSession(packId: string, slot: string, hasItem: (id: string) => boolean): SavedSession | null {
  const s = read<SavedSession | null>(sessionKey(packId, slot), null)
  if (!s || !Array.isArray(s.queue) || !s.queue.length || s.idx >= s.queue.length || !s.queue.every(hasItem)) return null
  return s
}

// ───────── small stored state ─────────
/** useState that is kept in localStorage under `key`. A removed value falls back to `initial`. */
export function useStored<T>(key: string, initial: T): [T, (v: T) => void] {
  const full = `payirchi.ui.${key}`
  const [v, setV] = useState<T>(() => read(full, initial))
  const set = useCallback((n: T) => {
    setV(n)
    storeSet(full, JSON.stringify(n))
  }, [full])
  return [v, set]
}
/** Text typed but not submitted. Writing an empty string removes the draft. */
export function readDraft(key: string): string {
  return storeGet(`payirchi.draft.${key}`) ?? ''
}
export function writeDraft(key: string, text: string): void {
  if (text) storeSet(`payirchi.draft.${key}`, text)
  else remove(`payirchi.draft.${key}`)
}

// ───────── scroll ─────────
interface Spot { y: number; h: number }
let spots: Map<string, Spot> | null = null
let timer = 0
const spotMap = (): Map<string, Spot> => (spots ??= new Map(read<[string, Spot][]>(SCROLL, [])))
const flush = (): void => {
  if (!spots) return
  storeSet(SCROLL, JSON.stringify([...spots].slice(-SCROLL_MAX)))
}
if (typeof window !== 'undefined') window.addEventListener('pagehide', flush)

export function saveScroll(key: string, spot: Spot): void {
  const m = spotMap()
  m.delete(key) // re-insert, so the oldest entries are the ones dropped
  if (spot.y > 0) m.set(key, spot)
  if (typeof window === 'undefined') return
  window.clearTimeout(timer)
  timer = window.setTimeout(flush, 400)
}
/** Offset to restore now that the content is `h` tall. The same height gives the same pixel; otherwise the same proportion. */
export function scrollTarget(key: string, h: number): number {
  const s = spotMap().get(key)
  if (!s) return 0
  return Math.abs(s.h - h) < 2 ? s.y : Math.round((s.y / Math.max(1, s.h)) * h)
}

/**
 * Keeps the scroll offset of `ref` under `key` and restores it when the screen comes back. Content that arrives late
 * (diagrams, lists) changes the height, so it keeps correcting until the height settles or the learner takes over.
 */
export function useScrollMemory(ref: RefObject<HTMLElement>, key: string | null): void {
  useLayoutEffect(() => {
    const el = ref.current
    if (!el || !key) return
    let restoring = scrollTarget(key, el.scrollHeight) > 0
    const apply = (): void => {
      if (restoring) el.scrollTop = scrollTarget(key, el.scrollHeight)
    }
    if (restoring) apply()
    else el.scrollTop = 0
    const stop = (): void => {
      restoring = false
    }
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(apply)
    for (const c of el.children) ro?.observe(c)
    const mo = typeof MutationObserver === 'undefined' ? null : new MutationObserver(() => { for (const c of el.children) ro?.observe(c); apply() })
    mo?.observe(el, { childList: true })
    const t = window.setTimeout(stop, 4000)
    const onScroll = (): void => {
      if (!restoring) saveScroll(key, { y: el.scrollTop, h: el.scrollHeight })
    }
    el.addEventListener('scroll', onScroll, { passive: true })
    const own = ['wheel', 'pointerdown', 'keydown', 'touchstart'] as const
    for (const e of own) window.addEventListener(e, stop, { passive: true, capture: true })
    return () => {
      window.clearTimeout(t)
      ro?.disconnect()
      mo?.disconnect()
      el.removeEventListener('scroll', onScroll)
      for (const e of own) window.removeEventListener(e, stop, { capture: true })
    }
  }, [ref, key])
  useEffect(() => flush, [])
}
