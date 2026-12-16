import { AlertTriangle, Loader2 } from 'lucide-react'
import { useSyncExternalStore } from 'react'
import { Bar, Button } from '../../ui'
import { python, type PythonStatus as Status } from './engine'

export const usePythonStatus = (): Status => useSyncExternalStore(python.subscribe, python.getSnapshot)

/** "Loading Python (first time only)…" with progress, or the reason Python could not start. Renders nothing when Python is ready or idle. */
export function PythonStatus(): JSX.Element | null {
  const s = usePythonStatus()
  if (s.state === 'loading') {
    return (
      <div className="in-code-load" role="status" aria-live="polite">
        <div className="in-code-load-head"><Loader2 size={14} className="ui-spin" /> <b>Loading Python (first time only)…</b> <span>{s.stage}</span></div>
        <Bar value={s.progress} height={4} active />
      </div>
    )
  }
  if (s.state === 'error') {
    return (
      <div className="in-code-load is-error" role="alert">
        <div className="in-code-load-head"><AlertTriangle size={14} /> <b>Python could not start.</b> <span>{s.error}</span></div>
        <Button size="sm" onClick={() => void python.ensure().catch(() => undefined)}>Try again</Button>
      </div>
    )
  }
  return null
}
