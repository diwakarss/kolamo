import { useEffect } from 'react'

const TICK_MS = 5000
const IDLE_MS = 120_000
const FLUSH_S = 60

/**
 * Logs study time for a pack: roughly every 60 s while the window is focused and the learner interacted in the
 * last 2 minutes. Pending time is flushed (if at least 10 s) when the screen unmounts or the pack changes.
 */
export function useStudyTimer(packId: string): void {
  useEffect(() => {
    let lastInput = Date.now()
    let pending = 0
    const touch = (): void => {
      lastInput = Date.now()
    }
    const flush = (min: number): void => {
      if (pending >= min) {
        const s = Math.round(pending)
        pending = 0
        void window.study.logStudyTime(packId, s).catch(() => undefined)
      }
    }
    const events = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'scroll'] as const
    for (const e of events) window.addEventListener(e, touch, { passive: true, capture: true })
    const id = window.setInterval(() => {
      const active = document.visibilityState === 'visible' && document.hasFocus() && Date.now() - lastInput < IDLE_MS
      if (active) pending += TICK_MS / 1000
      flush(FLUSH_S)
    }, TICK_MS)
    return () => {
      window.clearInterval(id)
      for (const e of events) window.removeEventListener(e, touch, { capture: true })
      flush(10)
    }
  }, [packId])
}
