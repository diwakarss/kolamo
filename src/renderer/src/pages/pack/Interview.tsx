import { AlertTriangle, Loader2, Mic } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { InterviewSession, Pack } from '../../../../shared/pack'
import { errMsg } from '../../lib/format'
import { navigate, parseRoute, paths } from '../../lib/router'
import { useStudyTimer } from '../../lib/useStudyTimer'
import { Button, EmptyState, Modal, Skeleton } from '../../ui'
import { usePackPractiseCommands } from './practise/commands'
import { InterviewLive } from './practise/InterviewLive'
import { InterviewReport } from './practise/InterviewReport'
import { InterviewScoreStep } from './practise/InterviewScoreStep'
import { InterviewSetup } from './practise/InterviewSetup'
import { loadSelf, needsScoring, recall, remember, withSelfScores, type SelfScores } from './practise/interviewStore'
import './practise.css'

export function Interview({ pack, sessionId }: { pack: Pack; sessionId?: string }): JSX.Element {
  useStudyTimer(pack.manifest.id)
  usePackPractiseCommands(pack)
  const sid = sessionId?.split('?')[0] || undefined
  return sid ? <SessionScreen key={sid} pack={pack} sid={sid} /> : <InterviewSetup pack={pack} />
}

/**
 * Warns before leaving a live interview by intercepting clicks on navigation links and tabs (the router listens to
 * hashchange first, so the change itself cannot be cancelled). Palette and browser-back navigation are not blocked:
 * the session id is in the route, so the interview can be resumed.
 */
function useLeaveGuard(active: boolean, packId: string, sid: string): { pending: boolean; stay: () => void; leave: () => void } {
  const [pending, setPending] = useState<(() => void) | null>(null)
  const allow = useRef(false)
  useEffect(() => {
    if (!active) return
    const onClick = (e: MouseEvent): void => {
      if (allow.current || e.defaultPrevented) return
      const el = (e.target as HTMLElement | null)?.closest?.('a[href^="#/"], [role="tab"]') as HTMLElement | null
      if (!el || el.closest('[role="dialog"]')) return
      if (el instanceof HTMLAnchorElement) {
        const r = parseRoute(el.getAttribute('href') ?? '')
        if (r.name === 'pack' && r.packId === packId && r.tab === 'interview' && r.rest[0] === sid) return
      }
      e.preventDefault()
      e.stopPropagation()
      setPending(() => () => {
        allow.current = true
        el.click()
        window.setTimeout(() => { allow.current = false }, 0)
      })
    }
    const onUnload = (e: BeforeUnloadEvent): void => {
      e.preventDefault()
      e.returnValue = ''
    }
    document.addEventListener('click', onClick, true)
    window.addEventListener('beforeunload', onUnload)
    return () => {
      document.removeEventListener('click', onClick, true)
      window.removeEventListener('beforeunload', onUnload)
    }
  }, [active, packId, sid])
  return {
    pending: !!pending,
    stay: () => setPending(null),
    leave: () => {
      const go = pending
      setPending(null)
      go?.()
    }
  }
}

function SessionScreen({ pack, sid }: { pack: Pack; sid: string }): JSX.Element {
  const packId = pack.manifest.id
  const [session, setSession] = useState<InterviewSession | null>(() => recall(sid))
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(!session)
  const [self, setSelf] = useState<SelfScores>(() => loadSelf(sid))
  const [scoring, setScoring] = useState(false)
  const [finishing, setFinishing] = useState(false)
  const finishStarted = useRef(false)

  // Resume: memory / sessionStorage first, then the finished-session history.
  useEffect(() => {
    if (session) return
    let alive = true
    window.study
      .listInterviews(packId)
      .then((l) => {
        if (!alive) return
        const hit = l.find((x) => x.id === sid)
        if (hit) setSession(hit)
        else setError('not-found')
        setLoading(false)
      })
      .catch((e) => {
        if (!alive) return
        setError(errMsg(e))
        setLoading(false)
      })
    return () => {
      alive = false
    }
  }, [packId, sid]) // eslint-disable-line react-hooks/exhaustive-deps

  const live = !!session && !session.endedAt && !session.report && session.current < session.turns.length
  const guard = useLeaveGuard(live, packId, sid)

  const onSession = useCallback((s: InterviewSession) => setSession(s), [])
  const finish = useCallback(async (): Promise<void> => {
    if (finishStarted.current) return
    finishStarted.current = true
    setFinishing(true)
    setError(null)
    try {
      const s = await window.study.finishInterview(sid)
      remember(s)
      setSession(s)
      if (needsScoring(s, loadSelf(sid))) setScoring(true)
    } catch (e) {
      setError(errMsg(e))
      finishStarted.current = false
    } finally {
      setFinishing(false)
    }
  }, [sid])

  // The last question was answered or skipped: build the report.
  useEffect(() => {
    if (session && !session.endedAt && !session.report && session.current >= session.turns.length) void finish()
  }, [session, finish])

  const shown = useMemo(() => (session ? withSelfScores(session, self, pack) : null), [session, self, pack])

  if (error && !session) {
    return (
      <div className="page">
        <EmptyState
          tone="error"
          icon={<AlertTriangle size={22} />}
          title={error === 'not-found' ? 'This interview is no longer available' : 'Could not open this interview'}
          description={error === 'not-found' ? 'Unfinished interviews cannot be resumed after the app restarts. Finished ones stay in your history.' : error}
          action={<Button variant="primary" onClick={() => navigate(paths.pack(packId, 'interview'))}>Back to interviews</Button>}
        />
      </div>
    )
  }
  if (loading || !session || !shown) {
    return <div className="page"><div className="u-stack-lg"><Skeleton height={28} width="35%" /><Skeleton height={220} radius={12} /></div></div>
  }
  if (finishing || (!session.endedAt && !session.report && session.current >= session.turns.length)) {
    return (
      <div className="page">
        {error ? (
          <EmptyState tone="error" icon={<AlertTriangle size={22} />} title="Could not build the report" description={error} action={<Button variant="primary" onClick={() => void finish()}>Try again</Button>} />
        ) : (
          <EmptyState icon={<Loader2 size={22} className="ui-spin" />} title="Writing your report" description="Scoring answers and looking for patterns." />
        )}
      </div>
    )
  }
  if (live) {
    return (
      <>
        <InterviewLive pack={pack} session={session} onSession={onSession} onFinish={() => void finish()} />
        <Modal
          open={guard.pending}
          onClose={guard.stay}
          title="Leave this interview?"
          description="Your answers so far are saved. You can come back to this address to pick up where you left off."
          size="sm"
          footer={<><Button variant="ghost" onClick={guard.leave}>Leave</Button><Button variant="primary" onClick={guard.stay}>Keep going</Button></>}
        >
          <p className="t-small t-muted">The timer for the current question keeps running only while this page is open.</p>
        </Modal>
      </>
    )
  }
  if (scoring && needsScoring(session, self)) {
    return <InterviewScoreStep pack={pack} session={session} onDone={(s) => { setSelf(s); setScoring(false) }} />
  }
  if (!session.report) {
    return <div className="page"><EmptyState icon={<Mic size={22} />} title="No report for this interview" description="It ended before any question was answered." action={<Button onClick={() => navigate(paths.pack(packId, 'interview'))}>Back to interviews</Button>} /></div>
  }
  return <InterviewReport pack={pack} session={shown} unscored={needsScoring(session, self)} onScore={() => setScoring(true)} />
}
