import { AlertTriangle, Loader2, Mic } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { InterviewSession, Pack } from '../../../../shared/pack'
import { errMsg } from '../../lib/format'
import { navigate, paths, useNavigationGuard } from '../../lib/router'
import { useStudyTimer } from '../../lib/useStudyTimer'
import { Button, EmptyState, Skeleton } from '../../ui'
import { InterviewLive } from './practise/InterviewLive'
import { InterviewReport } from './practise/InterviewReport'
import { InterviewScoreStep } from './practise/InterviewScoreStep'
import { InterviewSetup } from './practise/InterviewSetup'
import { loadSelf, needsScoring, withSelfScores, type SelfScores } from './practise/interviewStore'
import './practise.css'

export function Interview({ pack, sessionId }: { pack: Pack; sessionId?: string }): JSX.Element {
  useStudyTimer(pack.manifest.id)
  const sid = sessionId?.split('?')[0] || undefined
  return sid ? <SessionScreen key={sid} pack={pack} sid={sid} /> : <InterviewSetup pack={pack} />
}

function SessionScreen({ pack, sid }: { pack: Pack; sid: string }): JSX.Element {
  const packId = pack.manifest.id
  const [session, setSession] = useState<InterviewSession | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [self, setSelf] = useState<SelfScores>(() => loadSelf(sid))
  const [scoring, setScoring] = useState(false)
  const [finishing, setFinishing] = useState(false)
  const finishStarted = useRef(false)

  // Resume: ask the main process (it keeps unfinished sessions on disk), so a reload or restart does not lose them.
  useEffect(() => {
    if (session) return
    let alive = true
    window.study
      .getInterview(sid)
      .then((hit) => {
        if (!alive) return
        if (hit && hit.config.packId === packId) setSession(hit)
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
  useNavigationGuard(live, 'Leave this interview? Your answers so far are saved and you can come back to this address to pick up where you left off.')

  const onSession = useCallback((s: InterviewSession) => setSession(s), [])
  const finish = useCallback(async (): Promise<void> => {
    if (finishStarted.current) return
    finishStarted.current = true
    setFinishing(true)
    setError(null)
    try {
      const s = await window.study.finishInterview(sid)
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
          description={error === 'not-found' ? 'No interview with this address exists in your history. It may have been deleted with its pack.' : error}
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
    return <InterviewLive pack={pack} session={session} onSession={onSession} onFinish={() => void finish()} />
  }
  if (scoring && needsScoring(session, self)) {
    return <InterviewScoreStep pack={pack} session={session} onDone={(s) => { setSelf(s); setScoring(false) }} />
  }
  if (!session.report) {
    return <div className="page"><EmptyState icon={<Mic size={22} />} title="No report for this interview" description="It ended before any question was answered." action={<Button onClick={() => navigate(paths.pack(packId, 'interview'))}>Back to interviews</Button>} /></div>
  }
  return <InterviewReport pack={pack} session={shown} unscored={needsScoring(session, self)} onScore={() => setScoring(true)} />
}
