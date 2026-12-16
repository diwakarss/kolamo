import { AlertTriangle } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import type { Dialect } from '../../../../shared/ipc'
import type { Pack } from '../../../../shared/pack'
import { link } from '../../lib/router'
import { useTutorContext, type TutorCtxValue } from '../../lib/tutorContext'
import type { TutorCtx } from '../../lib/nav'
import { Playground } from '../../tabs/Playground'

/** SQL sandbox: the legacy Playground (window.ssg) hosted inside a pack with the "sql" capability. */
export function Sandbox(_props: { pack: Pack }): JSX.Element {
  const [dialect, setDialect] = useState<Dialect>('pglite')
  const [presenting, setPresenting] = useState(false)
  const [ctx, setCtx] = useState<TutorCtx>({})
  useEffect(() => {
    window.ssg.dbStatus().then((s) => setDialect(s.active)).catch(() => undefined)
  }, [])
  // Presentation mode hides the app chrome through the legacy `.shell.presenting` rules.
  useEffect(() => {
    const shell = document.querySelector('.shell')
    shell?.classList.toggle('presenting', presenting)
    return () => shell?.classList.remove('presenting')
  }, [presenting])
  useEffect(() => {
    if (!presenting) return
    const onKey = (e: KeyboardEvent): void => { if (e.key === 'Escape') setPresenting(false) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [presenting])

  const tutor: TutorCtxValue = {
    label: 'SQL sandbox',
    context: [ctx.sql && `SQL in the editor:\n${ctx.sql}`, ctx.error && `Last error:\n${ctx.error}`].filter(Boolean).join('\n\n') || undefined,
    suggestions: ['Why did my query fail?', 'How would T-SQL differ here?', 'Explain this query step by step']
  }
  useTutorContext(tutor)
  const onCtx = useCallback((c: TutorCtx) => setCtx(c), [])

  return (
    <div className="pane sandbox">
      {dialect === 'pglite' && !presenting && (
        <div className="notice" role="note">
          <AlertTriangle size={14} />
          <span>
            The practice engine is PostgreSQL, so some syntax differs from SQL Server. Connect your own SQL Server in <a className="link-btn" href={link('/settings')}>Settings</a>.
          </span>
        </div>
      )}
      <Playground active dialect={dialect} onCtx={onCtx} seed={null} presenting={presenting} onPresenting={setPresenting} />
    </div>
  )
}
