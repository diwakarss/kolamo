import { ArrowLeft, ChevronDown, ClipboardCheck, Repeat, Target, ThumbsUp, TriangleAlert } from 'lucide-react'
import { useState } from 'react'
import type { InterviewSession, InterviewTurn, Pack } from '../../../../../shared/pack'
import { fmtClock, pct, scoreTone } from '../../../components/items/itemMeta'
import { Notice, PointList, ScoreRing } from '../../../components/items/shared'
import { errMsg } from '../../../lib/format'
import { navigate, paths } from '../../../lib/router'
import { Badge, Bar, Button, Card, MarkdownView } from '../../../ui'
import { DRILL_KEY } from './commands'
import { personaTitle, remember } from './interviewStore'

export function InterviewReport(props: { pack: Pack; session: InterviewSession; unscored: boolean; onScore: () => void }): JSX.Element {
  const { pack, session, unscored, onScore } = props
  const packId = pack.manifest.id
  const r = session.report
  const [again, setAgain] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const modTitle = (id: string): string => pack.manifest.modules.find((m) => m.id === id)?.title ?? id

  const drill = (): void => {
    if (!r?.drillItemIds.length) return
    try {
      sessionStorage.setItem(DRILL_KEY, JSON.stringify(r.drillItemIds))
    } catch {
      /* ignore */
    }
    navigate(paths.pack(packId, 'practise'))
  }
  const rerun = async (): Promise<void> => {
    setAgain(true)
    setErr(null)
    try {
      const s = await window.study.startInterview(session.config)
      remember(s)
      navigate(paths.pack(packId, 'interview', s.id))
    } catch (e) {
      setErr(errMsg(e))
      setAgain(false)
    }
  }

  if (!r) {
    return <div className="page"><Notice tone="warn">This interview has no report yet.</Notice></div>
  }
  const answered = session.turns.filter((t) => t.answer)
  const seconds = answered.reduce((a, t) => a + (t.secondsTaken ?? 0), 0)
  return (
    <div className="page pr-interview iv-report">
      <div className="iv-report-nav">
        <Button size="sm" variant="ghost" icon={<ArrowLeft size={14} />} onClick={() => navigate(paths.pack(packId, 'interview'))}>All interviews</Button>
      </div>
      <Card padding="lg" className="iv-report-hero">
        <ScoreRing score={r.overall} size={112} stroke={9} />
        <div className="u-grow">
          <div className="t-eyebrow">{personaTitle(session.config.persona)} · {new Date(session.startedAt).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}</div>
          <h1 className="pr-h1 iv-report-title">{r.overall >= 0.8 ? 'Interview ready' : r.overall >= 0.7 ? 'A passing interview' : r.overall >= 0.5 ? 'Getting there' : 'Needs more practice'}</h1>
          <div className="pr-stats">
            <span>{answered.length} of {session.turns.length} answered</span>
            <span>{fmtClock(seconds)} speaking time</span>
            <span>{session.config.includeFollowUps ? 'Follow-ups on' : 'No follow-ups'}</span>
          </div>
          {r.summaryMd && <div className="iv-summary"><MarkdownView source={r.summaryMd} /></div>}
        </div>
      </Card>

      {unscored && (
        <Notice tone="warn"><strong>Some answers are not scored.</strong> The overall score only counts what is scored. <button type="button" className="ir-link-btn" onClick={onScore}>Score them now</button></Notice>
      )}

      <div className="iv-actions">
        <Button variant="primary" icon={<Target size={15} />} disabled={!r.drillItemIds.length} onClick={drill}>Drill these items{r.drillItemIds.length ? ` (${r.drillItemIds.length})` : ''}</Button>
        <Button variant="secondary" icon={<Repeat size={15} />} loading={again} onClick={() => void rerun()}>Run again with the same settings</Button>
        {!r.drillItemIds.length && <span className="t-small t-muted">Nothing to drill: every answer passed.</span>}
      </div>
      {err && <div className="ir-error" role="alert">{err}</div>}

      <div className="iv-two">
        <section className="iv-list is-good" aria-label="Strengths">
          <h2 className="pr-h2"><ThumbsUp size={15} /> Strengths</h2>
          {r.strengths.length ? <ul>{r.strengths.map((s, i) => <li key={i}>{s}</li>)}</ul> : <p className="t-small t-muted">None stood out yet.</p>}
        </section>
        <section className="iv-list is-gap" aria-label="Gaps">
          <h2 className="pr-h2"><TriangleAlert size={15} /> Gaps</h2>
          {r.gaps.length ? <ul>{r.gaps.map((s, i) => <li key={i}>{s}</li>)}</ul> : <p className="t-small t-muted">No gaps flagged.</p>}
        </section>
      </div>

      {r.byModule.length > 0 && (
        <section aria-label="Score by module">
          <h2 className="pr-h2">By module</h2>
          <div className="iv-bars">
            {r.byModule.map((m) => (
              <div key={m.moduleId} className="iv-bar-row">
                <span className="iv-bar-label" title={modTitle(m.moduleId)}>{modTitle(m.moduleId)}</span>
                <Bar value={m.score} color={`var(--${scoreTone(m.score)})`} height={8} label={`${modTitle(m.moduleId)} ${pct(m.score)}`} />
                <span className={`pr-score is-${scoreTone(m.score)}`}>{pct(m.score)}</span>
                <span className="t-xs t-muted iv-bar-n">{m.questions} q</span>
              </div>
            ))}
          </div>
        </section>
      )}

      <section aria-label="Question by question">
        <h2 className="pr-h2">Question by question</h2>
        <div className="u-stack">
          {session.turns.map((t) => <TurnReview key={t.index} turn={t} />)}
        </div>
      </section>
    </div>
  )
}

function TurnReview({ turn }: { turn: InterviewTurn }): JSX.Element {
  const [open, setOpen] = useState(false)
  const o = turn.outcome
  return (
    <div className={'iv-turn' + (open ? ' is-open' : '')}>
      <button type="button" className="iv-turn-head" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        {o ? <ScoreRing score={o.score} size={38} stroke={4} /> : <span className="iv-turn-none">{turn.answer ? '?' : '–'}</span>}
        <span className="iv-turn-q">
          {turn.isFollowUp && <Badge tone="accent">Follow-up</Badge>}
          <span className="iv-turn-qtext">{turn.questionMd.replace(/[*_`#>]/g, '')}</span>
        </span>
        <span className="t-xs t-muted">{!turn.answer ? 'Skipped' : o ? '' : 'Not scored'}</span>
        <ChevronDown size={16} className="iv-turn-chev" />
      </button>
      {open && (
        <div className="iv-turn-body">
          <div className="t-eyebrow">Question</div>
          <MarkdownView source={turn.questionMd} />
          <div className="t-eyebrow">Your answer</div>
          {turn.answer ? <p className="ir-yours">{turn.answer}</p> : <p className="t-small t-muted">You skipped this question.</p>}
          {o?.points && o.points.length > 0 && (<><div className="t-eyebrow">Rubric</div><PointList points={o.points} /></>)}
          {o && <><div className="t-eyebrow">Feedback{o.gradedBy === 'self' ? ' (self-assessed)' : ''}</div><MarkdownView source={o.feedbackMd} /></>}
          {turn.answer && !o && <Notice icon={<ClipboardCheck size={15} />}>Not scored yet.</Notice>}
        </div>
      )}
    </div>
  )
}
