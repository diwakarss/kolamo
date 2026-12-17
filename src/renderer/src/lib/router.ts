import { useEffect, useRef, useSyncExternalStore } from 'react'

/** Tabs of a pack screen. A page of the pack's own is `#/pack/<id>/page/<pageId>`. */
export const PACK_TABS = ['overview', 'learn', 'practise', 'review', 'interview', 'reference', 'notes', 'sandbox', 'page', 'edit'] as const
export type PackTab = (typeof PACK_TABS)[number]

export type RouteName = 'library' | 'pack' | 'studio' | 'settings' | 'notfound'

export interface Route {
  name: RouteName
  /** Normalised path without '#', e.g. "/pack/sql-server/learn/joins". */
  path: string
  /** Set for name === 'pack' and for 'studio' (extend mode: /studio/:packId). */
  packId?: string
  /** Pack tab (defaults to 'overview'). For 'page', subId is the page id. */
  tab?: PackTab
  /** Path segments after the tab. rest[0] is the lessonId / itemId / sessionId; for the edit tab rest = [section, subId]. */
  rest: string[]
  /** Shortcut for rest[0]. */
  subId?: string
  /** Decoded query string, e.g. `#/pack/x/practise?module=y` -> { module: 'y' }. Empty object when none. */
  query: Record<string, string>
}

function parseQuery(qs: string): Record<string, string> {
  const out: Record<string, string> = {}
  if (!qs) return out
  for (const [k, v] of new URLSearchParams(qs)) out[k] = v
  return out
}

export function parseRoute(hash: string): Route {
  const raw = hash.replace(/^#/, '')
  const qi = raw.indexOf('?')
  const query = parseQuery(qi >= 0 ? raw.slice(qi + 1) : '')
  const path = '/' + (qi >= 0 ? raw.slice(0, qi) : raw).replace(/^\/+/, '').replace(/\/+$/, '')
  const seg = path.split('/').filter(Boolean).map((s) => {
    try {
      return decodeURIComponent(s)
    } catch {
      return s
    }
  })
  if (seg.length === 0) return { name: 'library', path: '/', rest: [], query }
  if (seg[0] === 'settings') return { name: 'settings', path: '/settings', rest: [], query }
  if (seg[0] === 'studio') return { name: 'studio', path, packId: seg[1], rest: seg.slice(2), subId: seg[2], query }
  if (seg[0] === 'pack' && seg[1]) {
    const t = seg[2] as PackTab | undefined
    const tab: PackTab = t && (PACK_TABS as readonly string[]).includes(t) ? t : 'overview'
    const rest = seg.slice(t ? 3 : 2)
    return { name: 'pack', path, packId: seg[1], tab, rest, subId: rest[0], query }
  }
  return { name: 'notfound', path, rest: [], query }
}

const listeners = new Set<() => void>()
const notify = (): void => listeners.forEach((l) => l())

// Navigation guards: a guard blocks ALL in-app navigation (links, tabs, rail, palette, back/forward) because it
// works on hashchange: if a guard is active and the user declines the confirmation, the previous hash is restored.
interface Guard { when: () => boolean; message: string }
const guards = new Set<Guard>()
let lastHash = typeof window !== 'undefined' ? window.location.hash : ''
let restoring = false

function activeGuard(): Guard | null {
  for (const g of guards) if (g.when()) return g
  return null
}

if (typeof window !== 'undefined') {
  window.addEventListener('hashchange', () => {
    if (restoring) {
      restoring = false
      return
    }
    const g = activeGuard()
    if (g && window.location.hash !== lastHash && !window.confirm(g.message)) {
      restoring = true
      window.location.hash = lastHash
      return
    }
    lastHash = window.location.hash
    notify()
  })
  window.addEventListener('beforeunload', (e) => {
    if (activeGuard()) {
      e.preventDefault()
      e.returnValue = ''
    }
  })
}

/**
 * Confirm before the learner leaves the current page while `when` is true (unsaved edits, a live interview).
 * `when` may be a getter so callers backed by a ref see changes without waiting for a re-render.
 */
export function useNavigationGuard(when: boolean | (() => boolean), message: string): void {
  const ref = useRef<Guard>({ when: () => false, message })
  ref.current.when = typeof when === 'function' ? when : () => when
  ref.current.message = message
  useEffect(() => {
    const g = ref.current
    guards.add(g)
    return () => {
      guards.delete(g)
    }
  }, [])
}

const subscribe = (cb: () => void): (() => void) => {
  listeners.add(cb)
  return () => listeners.delete(cb)
}
const getHash = (): string => window.location.hash

/** Current route; re-renders on hash change. */
export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, getHash)
  return parseRoute(hash)
}

/** navigate('/pack/sql-server/learn/joins'). `replace` swaps the current history entry, so Back does not return to a screen that redirects. */
export function navigate(path: string, opts?: { replace?: boolean }): void {
  const target = '#' + (path.startsWith('/') ? path : '/' + path)
  if (window.location.hash === target) notify()
  else if (opts?.replace) window.location.replace(target)
  else window.location.hash = target
}

/** href for <a>: link('/pack/x/review') -> '#/pack/x/review' */
export function link(path: string): string {
  return '#' + (path.startsWith('/') ? path : '/' + path)
}

/** Path builders so pages do not hand-assemble URLs. */
export const paths = {
  library: () => '/',
  settings: () => '/settings',
  studio: (packId?: string) => (packId ? `/studio/${encodeURIComponent(packId)}` : '/studio'),
  pack: (packId: string, tab?: PackTab, ...rest: string[]) =>
    `/pack/${encodeURIComponent(packId)}` + (tab ? `/${tab}` : '') + rest.map((r) => '/' + encodeURIComponent(r)).join('')
}
