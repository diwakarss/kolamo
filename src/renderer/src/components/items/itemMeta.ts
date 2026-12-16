import type { Difficulty, ItemState, ItemType, Pack, PackItem } from '../../../../shared/pack'
import '../../instruments/index'
import { instrumentTitle } from '../../instruments/meta'
import { getInstrument } from '../../instruments/registry'

export const TYPE_LABEL: Record<ItemType, string> = {
  recall: 'Flash card',
  mcq: 'Multiple choice',
  sequence: 'Sequence',
  explain: 'Explain',
  diagnose: 'Diagnose',
  sql: 'SQL',
  instrument: 'Instrument'
}
export const TYPE_SHORT: Record<ItemType, string> = { recall: 'Card', mcq: 'Choice', sequence: 'Order', explain: 'Explain', diagnose: 'Diagnose', sql: 'SQL', instrument: 'Tool' }

/** Label of an item's kind: the instrument's own name for instrument items ("Numeric answer"), else the type label. */
export function itemTypeLabel(item: PackItem, pack?: Pick<Pack, 'customInstruments'>): string {
  return item.type === 'instrument' ? instrumentTitle(item.instrument, pack) : TYPE_LABEL[item.type]
}
/** Short label for dense lists. */
export function itemTypeShort(item: PackItem, pack?: Pick<Pack, 'customInstruments'>): string {
  return item.type === 'instrument' ? instrumentTitle(item.instrument, pack).split(' ')[0] : TYPE_SHORT[item.type]
}
/** Item kinds that "10 quick questions" may draw from: offline types, plus instruments that declare quick: true. */
export const isQuickItem = (item: PackItem): boolean => (item.type === 'instrument' ? getInstrument(item.instrument)?.quick === true : OFFLINE_TYPES.includes(item.type))
export const DIFF_LABEL: Record<Difficulty, string> = { basic: 'Basic', intermediate: 'Intermediate', advanced: 'Advanced', expert: 'Expert' }
export const DIFF_ORDER: Record<Difficulty, number> = { basic: 0, intermediate: 1, advanced: 2, expert: 3 }
export const OPEN_TYPES: ItemType[] = ['explain', 'diagnose']
/** Types that never need an AI engine: used by "quick questions". */
export const OFFLINE_TYPES: ItemType[] = ['recall', 'mcq', 'sequence', 'sql']

export const pct = (n: number | null | undefined): string => (n == null ? '–' : `${Math.round(n * 100)}%`)
export const PASS = 0.7

export type ScoreTone = 'ok' | 'warn' | 'danger'
export const scoreTone = (s: number): ScoreTone => (s >= PASS ? 'ok' : s >= 0.4 ? 'warn' : 'danger')

export type ItemStatus = 'unseen' | 'learning' | 'mastered' | 'failed'

/** Primary mark for an item. failed = last < 0.7; mastered = best >= 0.9. */
export function itemStatus(s: ItemState | undefined): ItemStatus {
  if (!s || s.attempts === 0 || s.lastScore == null) return 'unseen'
  if (s.lastScore < PASS) return 'failed'
  if ((s.bestScore ?? 0) >= 0.9) return 'mastered'
  return 'learning'
}
export const isDue = (s: ItemState | undefined, now = Date.now()): boolean => !!s?.dueAt && s.attempts > 0 && Date.parse(s.dueAt) <= now

/** "Next review in 3 days" from the scheduling state returned by a graded answer. */
export function intervalText(s: ItemState): string {
  if (!s.dueAt) return ''
  const ms = Date.parse(s.dueAt) - Date.now()
  if (s.intervalDays <= 0 || ms < 3600_000) return 'Back again in this session'
  const d = Math.max(1, Math.round(ms / 86_400_000))
  if (d === 1) return 'Next review tomorrow'
  if (d < 14) return `Next review in ${d} days`
  if (d < 60) return `Next review in ${Math.round(d / 7)} weeks`
  return `Next review in ${Math.round(d / 30)} months`
}

export function itemPrompt(item: PackItem): string {
  switch (item.type) {
    case 'diagnose': return item.questionMd
    default: return item.promptMd
  }
}

export function wordCount(s: string): number {
  const m = s.trim().match(/\S+/g)
  return m ? m.length : 0
}

export function fmtClock(totalSeconds: number): string {
  const s = Math.abs(Math.round(totalSeconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

export function fmtDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds))
  if (s < 60) return `${s}s`
  const m = Math.floor(s / 60)
  return m < 60 ? `${m} min ${s % 60 ? `${s % 60}s` : ''}`.trim() : `${Math.floor(m / 60)} h ${m % 60} min`
}

export function isTypingTarget(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null
  if (!el || !el.tagName) return false
  return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable || !!el.closest?.('.cm-editor')
}
