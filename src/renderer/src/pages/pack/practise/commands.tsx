import { ClipboardList, Mic, RotateCcw, Zap } from 'lucide-react'
import type { Pack } from '../../../../../shared/pack'
import { hasTab } from '../../../../../shared/tabs'
import { useCommands } from '../../../lib/commands'
import { navigate, paths } from '../../../lib/router'

/** sessionStorage keys used to hand a one-shot intent to a screen that may not be mounted yet. */
export const START_KEY = 'practise:start' // 'quick' | 'weak' | 'open'
export const DRILL_KEY = 'practise:drill' // JSON string[] of item ids
export const REVIEW_AUTOSTART_KEY = 'review:autostart'
export const START_EVENT = 'payirchi:practise-start'

export function requestPractiseStart(kind: 'quick' | 'weak' | 'open'): void {
  try {
    sessionStorage.setItem(START_KEY, kind)
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new CustomEvent(START_EVENT))
}

/**
 * Palette commands for the open pack: start review, start interview, quick 10, weak spots.
 * Call it from any screen of the pack (PackLayout is the best place so the commands exist on every tab).
 * "Jump to item by title" is already registered by App.tsx for the open pack.
 */
export function usePackPractiseCommands(pack: Pack | undefined): void {
  const id = pack?.manifest.id ?? ''
  const hasItems = !!pack && hasTab(pack, 'practise')
  const hasReview = !!pack && hasTab(pack, 'review')
  const hasInterview = !!pack && hasTab(pack, 'interview')
  const title = pack?.manifest.title ?? ''
  useCommands(
    () => !pack ? [] : [
      ...(hasReview ? [{
        id: `pp:review:${id}`, title: 'Start spaced review', subtitle: pack.manifest.title, group: 'Actions', icon: <RotateCcw size={15} />, shortcut: 'g r', keywords: 'due flashcards session',
        run: () => {
          try {
            sessionStorage.setItem(REVIEW_AUTOSTART_KEY, '1')
          } catch {
            /* ignore */
          }
          navigate(paths.pack(id, 'review'))
          window.dispatchEvent(new CustomEvent(START_EVENT))
        }
      }] : []),
      ...(hasInterview ? [{ id: `pp:interview:${id}`, title: 'Start a mock interview', subtitle: pack.manifest.title, group: 'Actions', icon: <Mic size={15} />, keywords: 'practice persona questions', run: () => navigate(paths.pack(id, 'interview')) }] : []),
      ...(hasItems
        ? [
            { id: `pp:quick:${id}`, title: '10 quick questions', subtitle: pack.manifest.title, group: 'Actions', icon: <Zap size={15} />, keywords: 'practise quick set', run: () => { requestPractiseStart('quick'); navigate(paths.pack(id, 'practise')) } },
            { id: `pp:weak:${id}`, title: 'Practise weak spots', subtitle: pack.manifest.title, group: 'Actions', icon: <ClipboardList size={15} />, keywords: 'lowest scores', run: () => { requestPractiseStart('weak'); navigate(paths.pack(id, 'practise')) } }
          ]
        : [])
    ],
    [id, hasItems, hasReview, hasInterview, title]
  )
}
