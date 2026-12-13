import { useCallback, useEffect, useState } from 'react'
import { AlertTriangle, Info, Loader2 } from 'lucide-react'
import type { AiStatus, DbStatus, Progress } from '../../shared/ipc'
import { Sidebar, NAV } from './components/Sidebar'
import { TopBar } from './components/TopBar'
import { TutorPanel } from './components/TutorPanel'
import { Learn } from './tabs/Learn'
import { Playground } from './tabs/Playground'
import { Exercises } from './tabs/Exercises'
import { Scenarios } from './tabs/Scenarios'
import Reference from './tabs/Reference'
import { Settings } from './tabs/Settings'
import { EDITOR_TABS, type TabId, type TutorCtx } from './lib/nav'
import { errMsg, storeGet, storeSet } from './lib/format'

const BANNER_KEY = 'ssg.welcome.dismissed'

// App shell: sidebar · top bar · notices · tab panes · collapsible AI tutor.
// Tabs stay mounted once visited (hidden when inactive) so editors keep their text.
export function App(): JSX.Element {
  const [tab, setTab] = useState<TabId>('learn')
  const [visited, setVisited] = useState<Set<TabId>>(new Set<TabId>(['learn']))
  const [db, setDb] = useState<DbStatus | null>(null)
  const [ai, setAi] = useState<AiStatus | null>(null)
  const [progress, setProgress] = useState<Progress | null>(null)
  const [bootErr, setBootErr] = useState<string | null>(null)
  const [ctx, setCtx] = useState<TutorCtx>({})
  const [tutorOpen, setTutorOpen] = useState(false)
  const [presenting, setPresenting] = useState(false)
  const [seed, setSeed] = useState<{ sql: string; nonce: number } | null>(null)
  const [welcome, setWelcome] = useState(() => storeGet(BANNER_KEY) !== '1')

  useEffect(() => {
    let alive = true
    const fail = (e: unknown): void => {
      if (alive) setBootErr(errMsg(e))
    }
    window.ssg.dbStatus().then((s) => alive && setDb(s)).catch(fail)
    window.ssg.aiStatus().then((s) => alive && setAi(s)).catch(fail)
    window.ssg.progress().then((p) => alive && setProgress(p)).catch(fail)
    return () => {
      alive = false
    }
  }, [])

  const go = useCallback((t: TabId): void => {
    setTab(t)
    setVisited((v) => (v.has(t) ? v : new Set(v).add(t)))
    if (t !== 'playground') setPresenting(false)
  }, [])

  const openInPlayground = useCallback(
    (sql: string): void => {
      setSeed((s) => ({ sql, nonce: (s?.nonce ?? 0) + 1 }))
      go('playground')
    },
    [go]
  )

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape' && presenting) setPresenting(false)
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey) {
        const n = Number(e.key)
        if (n >= 1 && n <= NAV.length) {
          e.preventDefault()
          go(NAV[n - 1].id)
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [presenting, go])

  const dialect = db?.active ?? 'pglite'
  const dismissWelcome = (): void => {
    setWelcome(false)
    storeSet(BANNER_KEY, '1')
  }
  const pane = (id: TabId, node: JSX.Element, scroll = false): JSX.Element | null =>
    visited.has(id) ? (
      <div className={'pane' + (tab === id ? '' : ' hidden')} key={id}>
        {scroll ? <div className="pane-scroll">{node}</div> : node}
      </div>
    ) : null
  const work = (id: TabId): { active: boolean; dialect: typeof dialect; onCtx: typeof setCtx } => ({
    active: tab === id,
    dialect,
    onCtx: setCtx
  })

  return (
    <div className={'shell' + (presenting ? ' presenting' : '')}>
      <Sidebar active={tab} onNavigate={go} />
      <div className="main-col">
        <TopBar
          tab={tab}
          db={db}
          ai={ai}
          tutorOpen={tutorOpen}
          onToggleTutor={() => setTutorOpen((o) => !o)}
          onSettings={() => go('settings')}
        />
        {bootErr && (
          <div className="banner err" style={{ margin: 0, borderRadius: 0 }} role="alert">
            Could not talk to the app backend: {bootErr}
          </div>
        )}
        {welcome && (
          <div className="welcome" role="note">
            <Info size={18} style={{ flexShrink: 0, marginTop: 2 }} />
            <div className="welcome-body">
              <strong>Welcome. You can practise right away.</strong>
              <p>
                The built-in practice engine runs a PostgreSQL copy of the training database inside this app, offline, with
                nothing to install. For real T-SQL behaviour, connect your own SQL Server (LocalDB or SQL Express) in Settings; the
                same practice tables are created there and every lesson and exercise works against it.
              </p>
            </div>
            <div className="welcome-actions">
              <button
                className="btn"
                onClick={() => {
                  go('settings')
                  dismissWelcome()
                }}
              >
                Connect SQL Server
              </button>
              <button className="btn primary" onClick={dismissWelcome}>
                Got it
              </button>
            </div>
          </div>
        )}
        {dialect === 'pglite' && EDITOR_TABS.includes(tab) && (
          <div className="notice" role="note">
            <AlertTriangle size={14} />
            <span>
              Practice engine is PostgreSQL — syntax differs from SQL Server in places. See{' '}
              <button className="link-btn" onClick={() => go('reference')}>
                Reference → T-SQL cheat sheet
              </button>
              , or connect SQL Server in{' '}
              <button className="link-btn" onClick={() => go('settings')}>
                Settings
              </button>
              .
            </span>
          </div>
        )}
        {!db && !bootErr && (
          <div className="state-row" style={{ padding: '6px 20px' }}>
            <Loader2 size={14} className="spin" /> Starting the practice engine…
          </div>
        )}
        <div className="stage">
          {pane('learn', <Learn {...work('learn')} progress={progress} onProgress={setProgress} onOpenInPlayground={openInPlayground} />)}
          {pane('playground', <Playground {...work('playground')} seed={seed} presenting={presenting} onPresenting={setPresenting} />)}
          {pane('exercises', <Exercises {...work('exercises')} progress={progress} onProgress={setProgress} />)}
          {pane('scenarios', <Scenarios {...work('scenarios')} progress={progress} onProgress={setProgress} />)}
          {pane('reference', <Reference />, true)}
          {pane('settings', <Settings db={db} onDb={setDb} ai={ai} onAi={setAi} progress={progress} onProgress={setProgress} />, true)}
        </div>
      </div>
      <TutorPanel open={tutorOpen} onClose={() => setTutorOpen(false)} ctx={ctx} ai={ai} onSettings={() => go('settings')} />
    </div>
  )
}
