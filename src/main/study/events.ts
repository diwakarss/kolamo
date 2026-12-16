import type { StudioJob } from '../../shared/pack'

type Listener = (job: StudioJob) => void
const listeners = new Set<Listener>()

/** Test hook: observe every emitted job without Electron. */
export function onJobEmitted(fn: Listener): () => void {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

/** Sends a job snapshot to every renderer window on the `study:job` channel. Safe to call outside Electron. */
export function emitJob(job: StudioJob): void {
  listeners.forEach((l) => l(job))
  void import('electron')
    .then((e) => {
      const wins = e.BrowserWindow?.getAllWindows?.() ?? []
      for (const w of wins) if (!w.isDestroyed()) w.webContents.send('study:job', job)
    })
    .catch(() => {
      /* not running under Electron (tests) */
    })
}
