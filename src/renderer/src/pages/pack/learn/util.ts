import { createElement, Fragment, type ReactNode } from 'react'
import type { Pack, PackLesson, PackModule } from '../../../../../shared/pack'

export function orderedModules(pack: Pack): PackModule[] {
  return [...pack.manifest.modules].sort((a, b) => a.order - b.order)
}

/** Lessons in reading order: module order, then lesson order. Lessons with an unknown module go last. */
export function orderedLessons(pack: Pack): PackLesson[] {
  const mi = new Map(orderedModules(pack).map((m, i) => [m.id, i]))
  return [...pack.lessons].sort((a, b) => (mi.get(a.moduleId) ?? 999) - (mi.get(b.moduleId) ?? 999) || a.order - b.order)
}

export function relTime(iso: string | null | undefined): string {
  if (!iso) return 'never'
  const diff = Date.now() - new Date(iso).getTime()
  const m = Math.round(diff / 60_000)
  if (m < 1) return 'just now'
  if (m < 60) return `${m} min ago`
  const h = Math.round(m / 60)
  if (h < 24) return `${h} hour${h === 1 ? '' : 's'} ago`
  const d = Math.round(h / 24)
  if (d < 14) return `${d} day${d === 1 ? '' : 's'} ago`
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

export const pct = (v: number): number => Math.round(v * 100)

export function lastLessonKey(packId: string): string {
  return `learn:last:${packId}`
}
export function readLastLesson(packId: string): string | null {
  try {
    return localStorage.getItem(lastLessonKey(packId))
  } catch {
    return null
  }
}
export function writeLastLesson(packId: string, lessonId: string): void {
  try {
    localStorage.setItem(lastLessonKey(packId), lessonId)
  } catch {
    /* storage unavailable: fine */
  }
}

export function isTypingTarget(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null
  if (!el) return false
  const tag = el.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable
}

/** One-line text with `code` spans rendered as <code>. */
export function Inline({ text }: { text: string }): ReactNode {
  const parts = text.split(/(`[^`]+`)/g)
  return createElement(Fragment, null, ...parts.map((p, i) => (p.startsWith('`') && p.endsWith('`') && p.length > 2 ? createElement('code', { key: i, className: 'lc-code' }, p.slice(1, -1)) : p)))
}
