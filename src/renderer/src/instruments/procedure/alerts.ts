// Timer alerts for the procedure instrument: a chime (Web Audio), a system notification when the browser allows it,
// a flashing window title, and keeping the screen awake. Everything degrades silently: no native dependencies.

let ctx: AudioContext | null = null

/** Call from a click handler so the browser lets the chime play later. */
export function primeAudio(): void {
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AC) return
    ctx = ctx ?? new AC()
    if (ctx.state === 'suspended') void ctx.resume()
  } catch {
    /* no audio */
  }
}

/** Three soft bell tones. Safe to call anywhere; does nothing when audio is not available. */
export function chime(): boolean {
  try {
    if (!ctx) primeAudio()
    if (!ctx) return false
    const c = ctx
    const t0 = c.currentTime + 0.02
    ;[880, 1174.66, 1567.98].forEach((f, i) => {
      const o = c.createOscillator()
      const g = c.createGain()
      o.type = 'sine'
      o.frequency.value = f
      const t = t0 + i * 0.32
      g.gain.setValueAtTime(0.0001, t)
      g.gain.exponentialRampToValueAtTime(0.22, t + 0.03)
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9)
      o.connect(g).connect(c.destination)
      o.start(t)
      o.stop(t + 1)
    })
    return true
  } catch {
    return false
  }
}

/** Asks for notification permission (only when it has not been decided). Call from a click handler. */
export function primeNotifications(): void {
  try {
    if (typeof Notification !== 'undefined' && Notification.permission === 'default') void Notification.requestPermission()
  } catch {
    /* ignore */
  }
}

/** True when a system notification was shown. */
export function systemNotify(title: string, body: string): boolean {
  try {
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return false
    const n = new Notification(title, { body, tag: 'procedure-timer' })
    n.onclick = () => window.focus()
    return true
  } catch {
    return false
  }
}

let flashTimer: number | null = null
let originalTitle: string | null = null

/** Flashes the window title until the learner comes back (or 30 s). */
export function flashTitle(text: string): void {
  try {
    if (flashTimer !== null) return
    originalTitle = document.title
    let on = false
    const stop = (): void => {
      if (flashTimer !== null) window.clearInterval(flashTimer)
      flashTimer = null
      if (originalTitle !== null) document.title = originalTitle
      originalTitle = null
      window.removeEventListener('focus', stop)
      window.removeEventListener('pointerdown', stop)
    }
    flashTimer = window.setInterval(() => {
      on = !on
      document.title = on ? text : (originalTitle ?? '')
    }, 800)
    window.setTimeout(stop, 30_000)
    window.addEventListener('focus', stop, { once: true })
    window.addEventListener('pointerdown', stop, { once: true })
  } catch {
    /* ignore */
  }
}

interface WakeLockLike { release(): Promise<void> }

/** Requests a screen wake lock where supported and re-requests it when the tab becomes visible again. Returns a release function. */
export function keepAwake(): () => void {
  let lock: WakeLockLike | null = null
  let stopped = false
  const nav = navigator as Navigator & { wakeLock?: { request(type: 'screen'): Promise<WakeLockLike> } }
  const ask = (): void => {
    if (stopped || !nav.wakeLock) return
    nav.wakeLock.request('screen').then((l) => { if (stopped) void l.release().catch(() => undefined); else lock = l }, () => undefined)
  }
  const onVis = (): void => { if (document.visibilityState === 'visible') ask() }
  try {
    ask()
    document.addEventListener('visibilitychange', onVis)
  } catch {
    /* unsupported */
  }
  return () => {
    stopped = true
    document.removeEventListener('visibilitychange', onVis)
    void lock?.release().catch(() => undefined)
  }
}
