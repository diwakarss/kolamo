import { ArrowRight, CornerDownRight, Flag, SkipForward } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { InterviewSession, InterviewTurn, Pack } from '../../../../../shared/pack'
import { fmtClock, scoreTone, wordCount } from '../../../components/items/itemMeta'
import { Artifact, ScoreRing, SoftTimer, onCtrlEnter, useCtrlEnter, useElapsed, useKeys } from '../../../components/items/shared'
import { errMsg } from '../../../lib/format'
import { readDraft, writeDraft } from '../../../lib/place'
import { Badge, Button, Kbd, MarkdownView, Modal, Textarea } from '../../../ui'
import { personaTitle } from './interviewStore'

const oneLine = (md: string): string => {
  const t = md.replace(/[*_`#>]/g, '').replace(/\s+/g, ' ').trim()
  const m = t.match(/^(.{20,160}?[.!?])(\s|$)/)
  return m ? m[1] : t.slice(0, 160)
}

export function InterviewLive(props: { pack: Pack; session: InterviewSession; onSession: (s: InterviewSession) => void; onFinish: () => void }): JSX.Element {
  const { pack, session, onSession, onFinish } = props
  const draftKey = `${pack.manifest.id}/interview/${session.id}/${session.current}`
  const [text, setTextState] = useState(() => readDraft(draftKey))
  const setText = (v: string): void => { setTextState(v); writeDraft(draftKey, v) }
  const [busy, setBusy] = useState<'submit' | 'skip' | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [verdict, setVerdict] = useState<{ turn: InterviewTurn; next: InterviewTurn | undefined; finished: boolean } | null>(null)
  const [confirmEnd, setConfirmEnd] = useState(false)
  const taRef = useRef<HTMLTextAreaElement>(null)

  const turn = session.turns[session.current]
  const limit = session.config.minutesPerQuestion * 60
  const elapsed = useElapsed(!verdict && !busy, `${session.current}`)
  const words = wordCount(text)
  const asked = session.turns.filter((t) => !t.isFollowUp)
  const qNo = (t: InterviewTurn): number => session.turns.filter((x) => !x.isFollowUp && x.index <= t.index).length
  const item = turn?.itemId ? pack.items.find((i) => i.id === turn.itemId) : undefined

  useEffect(() => {
    if (!verdict) taRef.current?.focus()
  }, [session.current, verdict])

  const submit = async (): Promise<void> => {
    if (busy || verdict || !text.trim() || !turn) return
    setBusy('submit')
    setErr(null)
    const answered = session.current
    try {
      const s = await window.study.answerInterview(session.id, text.trim(), elapsed)
      onSession(s)
      setVerdict({ turn: s.turns[answered], next: s.turns[s.current], finished: s.current >= s.turns.length })
      setText('')
    } catch (e) {
      setErr(errMsg(e))
    } finally {
      setBusy(null)
    }
  }
  const skip = async (): Promise<void> => {
    if (busy || verdict) return
    setBusy('skip')
    setErr(null)
    try {
      const s = await window.study.skipInterviewQuestion(session.id)
      onSession(s)
      setText('')
      if (s.current >= s.turns.length) onFinish()
    } catch (e) {
      setErr(errMsg(e))
    } finally {
      setBusy(null)
    }
  }
  const proceed = (): void => {
    if (!verdict) return
    const fin = verdict.finished
    setVerdict(null)
    if (fin) onFinish()
  }
  useCtrlEnter(() => void submit(), !verdict)
  useKeys((e) => {
    if (e.key === 'Enter' && verdict) {
      proceed()
      return true
    }
  }, !!verdict)

  const shown = verdict ? verdict.turn : turn
  if (!shown) return <div />

  return (
    <div className="page pr-interview iv-live">
      <header className="iv-live-head">
        <div>
          <div className="t-eyebrow">{personaTitle(session.config.persona)}</div>
          <div className="iv-qno">{shown.isFollowUp ? `Follow-up to question ${qNo(shown)}` : `Question ${qNo(shown)} of ${asked.length}`}</div>
        </div>
        <span className="u-spacer" />
        {!verdict && <SoftTimer elapsed={elapsed} limit={limit} className="is-large" />}
        <Button size="sm" variant="ghost" icon={<Flag size={14} />} onClick={() => setConfirmEnd(true)}>End interview</Button>
      </header>

      <div className="iv-strip" role="progressbar" aria-label="Interview progress" aria-valuemin={0} aria-valuemax={session.turns.length} aria-valuenow={session.current}>
        {session.turns.map((t, i) => {
          const done = i < session.current || (verdict && t === verdict.turn)
          const cls = t.outcome ? `is-${scoreTone(t.outcome.score)}` : done ? (t.answer ? 'is-answered' : 'is-skipped') : i === session.current ? 'is-current' : ''
          return <span key={i} className={`iv-seg ${cls}${t.isFollowUp ? ' is-follow' : ''}`} title={`${t.isFollowUp ? 'Follow-up' : `Question ${i + 1}`}${t.outcome ? ` · ${Math.round(t.outcome.score * 100)}%` : ''}`} />
        })}
      </div>

      <div className="iv-card">
        {shown.isFollowUp && <Badge tone="accent" icon={<CornerDownRight size={11} />}>Follow-up to your last answer</Badge>}
        {!verdict && item?.type === 'diagnose' && <Artifact kind={item.artifact.kind} language={item.artifact.language} text={item.artifact.text} />}
        <div className="iv-q" aria-live="polite"><MarkdownView source={shown.questionMd} /></div>

        {!verdict ? (
          <div className="iv-answer">
            <Textarea
              ref={taRef}
              className="ir-answer"
              rows={9}
              aria-label="Your answer"
              value={text}
              disabled={!!busy}
              placeholder="Answer as you would out loud."
              onChange={(e) => setText(e.target.value)}
              onKeyDown={onCtrlEnter(() => void submit())}
            />
            <div className="iv-answer-foot">
              <span className="t-small t-muted">{words} {words === 1 ? 'word' : 'words'}</span>
              <span className="u-spacer" />
              <Button variant="ghost" icon={<SkipForward size={14} />} loading={busy === 'skip'} disabled={!!busy} onClick={() => void skip()}>Skip</Button>
              <Button variant="primary" loading={busy === 'submit'} disabled={!text.trim() || !!busy} onClick={() => void submit()}>{busy === 'submit' ? 'Grading' : 'Submit'} <Kbd keys="Ctrl Enter" /></Button>
            </div>
            {err && <div className="ir-error" role="alert">{err}</div>}
          </div>
        ) : (
          <div className="iv-verdict" role="status">
            {verdict.turn.outcome ? (
              <>
                <ScoreRing score={verdict.turn.outcome.score} size={60} stroke={5} />
                <div className="u-grow">
                  <strong>{verdict.turn.outcome.score >= 0.7 ? 'Good answer' : verdict.turn.outcome.score >= 0.4 ? 'Partly there' : 'Missed the mark'}</strong>
                  <p>{oneLine(verdict.turn.outcome.feedbackMd)}</p>
                  <span className="t-xs t-muted">Took {fmtClock(verdict.turn.secondsTaken ?? 0)}</span>
                </div>
              </>
            ) : (
              <div className="u-grow">
                <strong>Answer saved</strong>
                <p>No AI engine is grading this interview. You will score your answers against the rubric when it ends.</p>
              </div>
            )}
            <Button variant="primary" icon={<ArrowRight size={15} />} onClick={proceed}>
              {verdict.finished ? 'Finish interview' : verdict.next?.isFollowUp ? 'Answer the follow-up' : 'Next question'} <Kbd>Enter</Kbd>
            </Button>
          </div>
        )}
      </div>

      <Modal open={confirmEnd} onClose={() => setConfirmEnd(false)} title="End the interview now?" description="Questions you have not answered are left out of the report." size="sm"
        footer={<><Button variant="ghost" onClick={() => setConfirmEnd(false)}>Keep going</Button><Button variant="primary" onClick={() => { setConfirmEnd(false); onFinish() }}>End and see report</Button></>}>
        <p className="t-small t-muted">You have answered {session.turns.filter((t) => t.answer).length} of {session.turns.length} questions.</p>
      </Modal>
    </div>
  )
}
