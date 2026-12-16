import { useSyncExternalStore } from 'react'

/** Tabs of a pack screen. */
export const PACK_TABS = ['overview', 'learn', 'practise', 'review', 'interview', 'reference', 'notes', 'sandbox', 'edit'] as const
export type PackTab = (typeof PACK_TABS)[number]

export type RouteName = 'library' | 'pack' | 'studio' | 'settings' | 'notfound'

export interface Route {
  name: RouteName
  /** Normalised path without '#', e.g. "/pack/sql-server/learn/joins". */
  path: string
  /** Set for name === 'pack' and for 'studio' (extend mode: /studio/:packId). */
  packId?: string
  /** Pack tab (defaults to 'overview'). */
  tab?: PackTab
  /** Path segments after the tab. rest[0] is the lessonId / itemId / sessionId; for the edit tab rest = [section, subId]. */
  rest: string[]
  /** Shortcut for rest[0]. */
  subId?: string
}

export function parseRoute(hash: string): Route {
  const path = '/' + hash.replace(/^#/, '').replace(/^\/+/, '').replace(/\/+$/, '')
  const seg = path.split('/').filter(Boolean).map((s) => {
    try {
      return decodeURIComponent(s)
    } catch {
      return s
    }
  })
  if (seg.length === 0) return { name: 'library', path: '/', rest: [] }
  if (seg[0] === 'settings') return { name: 'settings', path: '/settings', rest: [] }
  if (seg[0] === 'studio') return { name: 'studio', path, packId: seg[1], rest: seg.slice(2), subId: seg[2] }
  if (seg[0] === 'pack' && seg[1]) {
    const t = seg[2] as PackTab | undefined
    const tab: PackTab = t && (PACK_TABS as readonly string[]).includes(t) ? t : 'overview'
    const rest = seg.slice(t ? 3 : 2)
    return { name: 'pack', path, packId: seg[1], tab, rest, subId: rest[0] }
  }
  return { name: 'notfound', path, rest: [] }
}

const listeners = new Set<() => void>()
if (typeof window !== 'undefined') window.addEventListener('hashchange', () => listeners.forEach((l) => l()))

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

/** navigate('/pack/sql-server/learn/joins') */
export function navigate(path: string): void {
  const target = '#' + (path.startsWith('/') ? path : '/' + path)
  if (window.location.hash === target) listeners.forEach((l) => l())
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
