import { useEffect, useRef, useSyncExternalStore, type ReactNode } from 'react'

export interface Command {
  /** Unique id, e.g. "lesson:joins-inner". Re-registering the same id replaces it. */
  id: string
  title: string
  subtitle?: string
  /** Group heading in the palette, e.g. "Go to", "Lessons", "Actions". */
  group: string
  icon?: ReactNode
  /** Extra search terms. */
  keywords?: string
  /** Display-only hint, e.g. "g l". */
  shortcut?: string
  run: () => void
}

const registry = new Map<string, { cmd: Command; owner: number }>()
const listeners = new Set<() => void>()
let version = 0
let ownerSeq = 0
const emit = (): void => {
  version++
  listeners.forEach((l) => l())
}

/** Register commands imperatively; returns an unregister function. */
export function registerCommands(cmds: Command[]): () => void {
  const owner = ++ownerSeq
  for (const cmd of cmds) registry.set(cmd.id, { cmd, owner })
  emit()
  return () => {
    for (const cmd of cmds) if (registry.get(cmd.id)?.owner === owner) registry.delete(cmd.id)
    emit()
  }
}

/**
 * Register commands while a component is mounted. Pass a stable-ish list: it re-registers whenever `deps` change.
 * useCommands(() => [{ id:'x', title:'Do x', group:'Actions', run }], [packId])
 */
export function useCommands(build: () => Command[], deps: unknown[]): void {
  const ref = useRef(build)
  ref.current = build
  useEffect(() => registerCommands(ref.current()), deps) // eslint-disable-line react-hooks/exhaustive-deps
}

let cache: { v: number; list: Command[] } = { v: -1, list: [] }
export function useCommandList(): Command[] {
  useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => version
  )
  if (cache.v !== version) cache = { v: version, list: [...registry.values()].map((r) => r.cmd) }
  return cache.list
}

/** Tiny fuzzy match: every query char appears in order; scores prefix/word-start matches higher. -1 = no match. */
export function scoreCommand(c: Command, q: string): number {
  if (!q) return 0
  const hay = `${c.title} ${c.subtitle ?? ''} ${c.keywords ?? ''} ${c.group}`.toLowerCase()
  const needle = q.toLowerCase().trim()
  const idx = hay.indexOf(needle)
  if (idx >= 0) return 100 - idx - (c.title.toLowerCase().startsWith(needle) ? 0 : 20)
  let h = 0
  let score = 40
  for (const ch of needle) {
    const j = hay.indexOf(ch, h)
    if (j < 0) return -1
    score -= j - h
    h = j + 1
  }
  return Math.max(1, score)
}
