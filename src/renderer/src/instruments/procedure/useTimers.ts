import { useCallback, useEffect, useRef, useState } from 'react'
import { newTimer, pauseTimer, resetTimer, startTimer, timerDone, timerRemainingMs, type TimerState } from '../../../../shared/procedure'
import { chime, flashTitle, primeAudio, primeNotifications, systemNotify } from './alerts'

export interface TimerApi {
  timers: Record<string, TimerState>
  now: number
  start(step: number): void
  pause(step: number): void
  reset(step: number): void
  remainingSeconds(step: number): number
  state(step: number): 'idle' | 'running' | 'paused' | 'done'
}

/**
 * Several countdowns at once, stored as wall-clock end times so they survive closing the app. `onFire(step)` runs once
 * per timer when it ends while the page is open (alerts); a timer that ended while the app was closed is marked done silently.
 */
export function useTimers(
  initial: Record<string, TimerState>,
  seconds: (step: number) => number | undefined,
  onChange: (t: Record<string, TimerState>) => void,
  onFire: (step: number, whileAway: boolean) => void,
  enabled = true
): TimerApi {
  const [timers, setTimersState] = useState<Record<string, TimerState>>(initial)
  const timersRef = useRef(timers)
  const setTimers = useCallback((t: Record<string, TimerState>) => { timersRef.current = t; setTimersState(t) }, [])
  const [now, setNow] = useState(() => Date.now())
  const fired = useRef<Set<string>>(new Set())
  const mounted = useRef(false)
  const fire = useRef(onFire)
  fire.current = onFire
  const change = useRef(onChange)
  change.current = onChange

  const anyRunning = Object.values(timers).some((t) => t.endsAt !== null && !timerDone(t, now))
  useEffect(() => {
    if (!enabled || !anyRunning) return
    const id = window.setInterval(() => setNow(Date.now()), 250)
    return () => window.clearInterval(id)
  }, [anyRunning, enabled])

  // Mark timers that have ended; ring once for each.
  useEffect(() => {
    let changed = false
    const next: Record<string, TimerState> = { ...timers }
    for (const [k, t] of Object.entries(timers)) {
      if (t.endsAt !== null && timerDone(t, now) && !fired.current.has(k + ':' + t.endsAt)) {
        fired.current.add(k + ':' + t.endsAt)
        if (!t.finished) {
          next[k] = { ...t, finished: true }
          changed = true
          fire.current(Number(k), !mounted.current)
        }
      }
    }
    mounted.current = true
    if (changed) {
      setTimers(next)
      change.current(next)
    }
  }, [timers, now, setTimers])

  const update = useCallback((step: number, fn: (t: TimerState) => TimerState) => {
    const secs = seconds(step)
    if (!secs) return
    const cur = timersRef.current
    const next = { ...cur, [String(step)]: fn(cur[String(step)] ?? newTimer(secs)) }
    setTimers(next)
    change.current(next)
    setNow(Date.now())
  }, [seconds, setTimers])

  return {
    timers,
    now,
    start: (step) => {
      primeAudio()
      primeNotifications()
      update(step, (t) => (t.endsAt !== null && timerDone(t, Date.now()) ? startTimer(resetTimer(t), Date.now()) : { ...startTimer(t, Date.now()), finished: false }))
    },
    pause: (step) => update(step, (t) => pauseTimer(t, Date.now())),
    reset: (step) => update(step, (t) => resetTimer(t)),
    remainingSeconds: (step) => {
      const t = timers[String(step)]
      const secs = seconds(step) ?? 0
      return t ? timerRemainingMs(t, now) / 1000 : secs
    },
    state: (step) => {
      const t = timers[String(step)]
      if (!t) return 'idle'
      if (t.endsAt !== null) return timerDone(t, now) ? 'done' : 'running'
      return t.remainingMs < t.durationMs ? 'paused' : 'idle'
    }
  }
}

/** The alert for a finished timer: chime, notification (when allowed) and a flashing title. Returns what was used. */
export function ringTimer(label: string): { chime: boolean; notification: boolean } {
  const c = chime()
  const n = systemNotify('Timer finished', label)
  flashTitle(`Timer done: ${label}`)
  return { chime: c, notification: n }
}
