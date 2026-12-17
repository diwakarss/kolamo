import { Bot, ClipboardCheck, RotateCcw, Sparkles, Timer } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { AnswerPayload, DiagnoseItem, ExplainItem, GradeOutcome, PointVerdict, RubricPoint } from '../../../../shared/pack'
import { errMsg, storeGet, storeSet } from '../../lib/format'
import { readDraft, writeDraft } from '../../lib/place'
import { Button, Checkbox, Kbd, MarkdownView, Textarea } from '../../ui'
import { wordCount } from './itemMeta'
import { Artifact, NoAiNotice, Notice, PointList, ScoreRing, SelfCheck, SoftTimer, useAiReady, useCtrlEnter, useElapsed } from './shared'

type Phase = 'write' | 'grading' | 'selfcheck' | 'result'
const TIMER_KEY = 'payirchi.practice.softTimer'
const TIMER_SECONDS = 180

interface Props {
  item: ExplainItem | DiagnoseItem
  /** Where an unsubmitted answer is kept. */
  draftKey: string
  submit: (p: AnswerPayload) => Promise<GradeOutcome>
  onFollowUp: (question: string, context: string) => void
}

export function OpenRunner({ item, draftKey, submit, onFollowUp }: Props): JSX.Element {
  const diag = item.type === 'diagnose'
  const rubric: RubricPoint[] = diag ? item.expectedFindings : item.rubric
  const ai = useAiReady()
  const [text, setTextState] = useState(() => readDraft(draftKey))
  const [ask, setAskState] = useState(() => readDraft(`${draftKey}/ask`))
  const setText = (v: string): void => { setTextState(v); writeDraft(draftKey, v) }
  const setAsk = (v: string): void => { setAskState(v); writeDraft(`${draftKey}/ask`, v) }
  const submitted = (): void => { writeDraft(draftKey, ''); writeDraft(`${draftKey}/ask`, '') }
  const [phase, setPhase] = useState<Phase>('write')
  const [outcome, setOutcome] = useState<GradeOutcome | null>(null)
  const [selfPoints, setSelfPoints] = useState<PointVerdict[] | null>(null)
  const [reason, setReason] = useState<string | null>(null) // set when self-check was forced by an AI error
  const [err, setErr] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [timerOn, setTimerOn] = useState(() => storeGet(TIMER_KEY) === '1')
  const taRef = useRef<HTMLTextAreaElement>(null)
  const elapsed = useElapsed(timerOn && phase === 'write')
  const words = wordCount(text)

  const rootRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (phase === 'write') taRef.current?.focus()
    else if (phase === 'result' || phase === 'selfcheck') rootRef.current?.querySelector('.ir-result, .ir-selfwrap')?.scrollIntoView({ block: 'start' })
  }, [phase])

  const fullAnswer = (): string => (diag && ask.trim() ? `${text.trim()}\n\nWhat I would ask for:\n${ask.trim()}` : text.trim())
  const payload = (selfScore?: number): AnswerPayload => (diag ? { type: 'diagnose', text: fullAnswer(), selfScore } : { type: 'explain', text: fullAnswer(), selfScore })

  const go = async (): Promise<void> => {
    if (phase !== 'write' || !text.trim() || ai.loading) return
    setErr(null)
    if (!ai.ready) {
      setReason(null)
      setPhase('selfcheck')
      return
    }
    setPhase('grading')
    try {
      const o = await submit(payload())
      if (o.error) {
        setReason(o.error)
        setOutcome(null)
        setPhase('selfcheck')
      } else {
        submitted()
        setOutcome(o)
        setPhase('result')
      }
    } catch (e) {
      setErr(errMsg(e))
      setPhase('write')
    }
  }
  useCtrlEnter(() => void go(), phase === 'write')

  const saveSelf = async (score: number, points: PointVerdict[]): Promise<void> => {
    setSaving(true)
    setErr(null)
    try {
      const o = await submit(payload(score))
      submitted()
      setSelfPoints(points)
      setOutcome(o)
      setPhase('result')
    } catch (e) {
      setErr(errMsg(e))
    } finally {
      setSaving(false)
    }
  }

  const retry = (): void => {
    setOutcome(null)
    setSelfPoints(null)
    setReason(null)
    setErr(null)
    setPhase('write')
  }

  const toggleTimer = (v: boolean): void => {
    setTimerOn(v)
    storeSet(TIMER_KEY, v ? '1' : '0')
  }

  return (
    <div className="ir-open" ref={rootRef}>
      {diag && <Artifact kind={item.artifact.kind} language={item.artifact.language} text={item.artifact.text} />}
      <div className="ir-prompt"><MarkdownView source={diag ? item.questionMd : item.promptMd} /></div>
      {!diag && item.personal && <Notice icon={<Sparkles size={15} />}>This one is about <strong>your own experience</strong>. Structure and specifics are graded, not facts. Your stories live in Notes.</Notice>}

      {(phase === 'write' || phase === 'grading') && (
        <div className="ir-compose">
          <label className="ir-label" htmlFor="ir-answer">{diag ? 'Your diagnosis' : 'Your answer'}</label>
          <Textarea
            id="ir-answer"
            ref={taRef}
            className="ir-answer"
            rows={diag ? 6 : 8}
            value={text}
            disabled={phase === 'grading'}
            onChange={(e) => setText(e.target.value)}
            placeholder={diag ? 'What is wrong, how do you know, and what would you do next?' : 'Write it the way you would say it in an interview. Lead with the answer, then support it.'}
          />
          {diag && (
            <>
              <label className="ir-label" htmlFor="ir-ask">What would you ask the customer for? <span className="t-muted">optional</span></label>
              <Textarea id="ir-ask" className="ir-answer" rows={3} value={ask} disabled={phase === 'grading'} onChange={(e) => setAsk(e.target.value)} placeholder="Logs, versions, steps to reproduce, what changed recently…" />
            </>
          )}
          <div className="ir-compose-foot">
            <span className="t-small t-muted" aria-live="polite">{words} {words === 1 ? 'word' : 'words'}</span>
            <span className="ir-compose-timer">
              {timerOn && <SoftTimer elapsed={elapsed} limit={TIMER_SECONDS} />}
              <Checkbox checked={timerOn} onChange={toggleTimer} label={<span className="ir-inline-icon"><Timer size={13} /> Soft timer</span>} />
            </span>
            <span className="u-spacer" />
            <Button variant="primary" loading={phase === 'grading'} disabled={!text.trim() || ai.loading} onClick={() => void go()} icon={ai.ready || ai.loading ? <Bot size={15} /> : <ClipboardCheck size={15} />}>
              {phase === 'grading' ? 'Grading' : ai.ready || ai.loading ? 'Submit for grading' : 'Check against rubric'} <Kbd keys="Ctrl Enter" />
            </Button>
          </div>
          {!ai.loading && !ai.ready && <NoAiNotice />}
        </div>
      )}

      {phase === 'selfcheck' && (
        <div className="ir-selfwrap">
          {reason ? (
            <Notice tone="warn">AI grading did not work: <strong>{reason}</strong>. Check yourself against the rubric instead; your score is saved the same way.</Notice>
          ) : (
            <NoAiNotice />
          )}
          <div className="ir-cmp">
            <section className="ir-cmp-col" aria-label="Your answer">
              <div className="t-eyebrow">Your answer</div>
              <p className="ir-yours">{fullAnswer()}</p>
            </section>
            <section className="ir-cmp-col is-model" aria-label="Model answer">
              <div className="t-eyebrow">Model answer</div>
              <MarkdownView source={item.modelAnswerMd} />
            </section>
          </div>
          <SelfCheck rubric={rubric} busy={saving} onSubmit={(s, p) => void saveSelf(s, p)} heading={diag ? 'Did you identify these?' : 'Did your answer cover these?'}>
            {diag && <AskForList items={item.askFor} />}
          </SelfCheck>
          <Button variant="ghost" size="sm" onClick={retry}>Back to my answer</Button>
        </div>
      )}

      {phase === 'result' && outcome && (
        <ResultView item={item} outcome={outcome} points={outcome.points ?? selfPoints ?? []} answer={fullAnswer()} onRetry={retry} onFollowUp={onFollowUp} />
      )}
      {err && <div className="ir-error" role="alert">{err}</div>}
    </div>
  )
}

function AskForList({ items }: { items: string[] }): JSX.Element | null {
  const [ticked, setTicked] = useState<Set<number>>(new Set())
  if (!items.length) return null
  return (
    <section className="ir-askfor" aria-label="What a good engineer asks for">
      <div className="ir-sec-head"><h3>What a good engineer asks for</h3><span className="t-xs t-muted">tick what you asked</span></div>
      <ul>
        {items.map((a, i) => (
          <li key={i}>
            <Checkbox checked={ticked.has(i)} onChange={(c) => setTicked((s) => { const n = new Set(s); if (c) n.add(i); else n.delete(i); return n })} label={a} />
          </li>
        ))}
      </ul>
    </section>
  )
}

function ResultView(props: { item: ExplainItem | DiagnoseItem; outcome: GradeOutcome; points: PointVerdict[]; answer: string; onRetry: () => void; onFollowUp: (q: string, ctx: string) => void }): JSX.Element {
  const { item, outcome, points, answer, onRetry, onFollowUp } = props
  const diag = item.type === 'diagnose'
  const stronger = points.filter((p) => p.verdict !== 'covered')
  const follow = outcome.followUp ?? (!diag && item.followUps.length ? item.followUps[0] : undefined)
  const self = outcome.gradedBy === 'self'
  return (
    <div className="ir-result" role="status">
      <div className={`ir-result-head is-${outcome.pass ? 'ok' : 'danger'}`}>
        <ScoreRing score={outcome.score} size={76} stroke={6} />
        <div className="u-grow">
          <div className="ir-result-title">{outcome.pass ? 'Passed' : 'Not yet'} <span className="ir-result-by">{self ? 'Self-assessed' : outcome.gradedBy === 'ai' ? 'Graded by AI' : 'Auto-graded'}</span></div>
          <div className="t-small t-muted">{points.filter((p) => p.verdict === 'covered').length} of {points.length} points covered{!outcome.pass && ' · pass mark is 70%'}</div>
        </div>
        <Button variant="secondary" size="sm" icon={<RotateCcw size={14} />} onClick={onRetry}>Try again</Button>
      </div>

      {!self && outcome.feedbackMd && <div className="ir-feedback"><MarkdownView source={outcome.feedbackMd} /></div>}

      {points.length > 0 && (
        <section aria-label="Rubric verdicts">
          <div className="ir-sec-head"><h3>{diag ? 'What a diagnosis should find' : 'Rubric'}</h3></div>
          <PointList points={points} />
        </section>
      )}

      {stronger.length > 0 && (
        <section className="ir-stronger" aria-label="What a stronger answer adds">
          <div className="ir-sec-head"><h3>What a stronger answer adds</h3></div>
          <ul>{stronger.map((p, i) => <li key={i}>{p.point}</li>)}</ul>
        </section>
      )}

      {diag && item.askFor.length > 0 && <AskForList items={item.askFor} />}

      {follow && (
        <div className="ir-followup">
          <div className="t-eyebrow">Follow-up an interviewer might ask</div>
          <p>{follow}</p>
          <Button size="sm" variant="secondary" icon={<Bot size={14} />} onClick={() => onFollowUp(follow, `Original question: ${item.title}\nMy answer so far:\n${answer}\n\nFollow-up question to work through: ${follow}`)}>
            Answer the follow-up
          </Button>
        </div>
      )}

      <details className="ir-details">
        <summary>Model answer</summary>
        <div className="ir-details-body"><MarkdownView source={item.modelAnswerMd} /></div>
      </details>
      <details className="ir-details">
        <summary>Your answer</summary>
        <div className="ir-details-body"><p className="ir-yours">{answer}</p></div>
      </details>
    </div>
  )
}
