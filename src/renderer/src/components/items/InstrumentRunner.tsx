import { Loader2, RotateCcw } from 'lucide-react'
import { Suspense, useEffect, useRef, useState } from 'react'
import type { AnswerPayload, GradeOutcome, InstrumentItem, ItemState, Pack, PointVerdict } from '../../../../shared/pack'
import { isCustomInstrumentId } from '../../../../shared/instruments'
import { CustomRunner } from '../../instruments/custom/CustomRunner'
import '../../instruments/index'
import { getInstrument } from '../../instruments/registry'
import '../../instruments/instruments.css'
import { errMsg } from '../../lib/format'
import { Button, EmptyState, MarkdownView, Skeleton } from '../../ui'
import { GenericResult } from './InstrumentResult'
import { NoAiNotice, Notice, SelfCheck } from './shared'

type Phase = 'work' | 'grading' | 'selfcheck' | 'result'

const RATINGS: { label: string; score: number }[] = [{ label: 'Again', score: 0 }, { label: 'Hard', score: 0.5 }, { label: 'Good', score: 0.8 }, { label: 'Easy', score: 1 }]

interface Props {
  pack: Pack
  item: InstrumentItem
  previous?: ItemState
  submit: (p: AnswerPayload) => Promise<GradeOutcome>
}

/** Runs one instrument item: the instrument's Runner, grading, a self-check when grading could not happen, then the result. */
export function InstrumentRunner({ pack, item, previous, submit }: Props): JSX.Element {
  const custom = isCustomInstrumentId(item.instrument)
  const native = custom ? undefined : getInstrument(item.instrument)
  const [phase, setPhase] = useState<Phase>('work')
  const [outcome, setOutcome] = useState<GradeOutcome | null>(null)
  const [reason, setReason] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const last = useRef<unknown>(null)
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (phase === 'result' || phase === 'selfcheck') rootRef.current?.querySelector('.in-result, .in-selfwrap')?.scrollIntoView({ block: 'nearest' })
  }, [phase])

  const send = async (submission: unknown, selfScore?: number): Promise<void> => {
    last.current = submission
    setErr(null)
    setPhase('grading')
    try {
      const o = await submit({ type: 'instrument', instrument: item.instrument, submission, ...(selfScore !== undefined ? { selfScore } : {}) })
      if (o.error) {
        setReason(o.error)
        setOutcome(null)
        setPhase('selfcheck')
      } else {
        setReason(null)
        setOutcome(o)
        setPhase('result')
      }
    } catch (e) {
      setErr(errMsg(e))
      setPhase('work')
    }
  }

  const saveSelf = async (score: number, points?: PointVerdict[]): Promise<void> => {
    setSaving(true)
    setErr(null)
    try {
      const o = await submit({ type: 'instrument', instrument: item.instrument, submission: last.current, selfScore: score })
      setOutcome(points && !o.points ? { ...o, points } : o)
      setPhase('result')
    } catch (e) {
      setErr(errMsg(e))
    } finally {
      setSaving(false)
    }
  }

  const retry = (): void => {
    setOutcome(null)
    setReason(null)
    setErr(null)
    setPhase('work')
    setAttempt((n) => n + 1)
  }

  if (!custom && !native) {
    return (
      <div className="in-wrap">
        <div className="in-prompt"><MarkdownView source={item.promptMd} /></div>
        <EmptyState compact tone="error" title="This item needs a tool this version of the app does not have" description={`The "${item.instrument}" instrument is not available here, so the item cannot be shown. Update the app, or edit the item.`} />
      </div>
    )
  }

  const disabled = phase !== 'work'
  const rubric = item.rubric ?? []
  const Result = native?.Result
  return (
    <div className="in-wrap" ref={rootRef}>
      <div className="in-prompt"><MarkdownView source={item.promptMd} /></div>
      <div className="in-stage">
        <Suspense fallback={<Skeleton height={120} radius={10} />}>
          {custom ? (
            <CustomRunner key={attempt} pack={pack} item={item} disabled={disabled} onSubmit={(s, o) => void send(s, o?.selfScore)} previous={previous} />
          ) : native ? (
            <native.Runner key={attempt} pack={pack} item={item} config={item.config} disabled={disabled} onSubmit={(s, o) => void send(s, o?.selfScore)} previous={previous} />
          ) : null}
        </Suspense>
        {phase === 'grading' && <div className="in-grading" role="status"><Loader2 size={15} className="ui-spin" /> Checking your work…</div>}
      </div>

      {phase === 'selfcheck' && (
        <div className="in-selfwrap ir-selfwrap">
          {rubric.length > 0 ? (
            <>
              {reason && /AI|engine|image/i.test(reason) && !/rubric/i.test(reason) ? <Notice tone="warn">Automatic grading did not work: <strong>{reason}</strong>. Check yourself against the rubric instead; your score is saved the same way.</Notice> : <NoAiNotice />}
              {item.modelAnswerMd && (
                <section className="ir-cmp-col is-model" aria-label="Model answer">
                  <div className="t-eyebrow">Model answer</div>
                  <MarkdownView source={item.modelAnswerMd} />
                </section>
              )}
              <SelfCheck rubric={rubric} busy={saving} onSubmit={(s, p) => void saveSelf(s, p)} heading="Mark yourself against the rubric" />
            </>
          ) : (
            <>
              <Notice tone="warn">{reason ?? 'This needs your own rating.'} How did it go?</Notice>
              <div className="in-selfrate">
                {RATINGS.map((r) => <Button key={r.label} loading={saving} onClick={() => void saveSelf(r.score)}>{r.label}</Button>)}
              </div>
            </>
          )}
          <Button variant="ghost" size="sm" onClick={retry}>Back to the task</Button>
        </div>
      )}

      {phase === 'result' && outcome && (
        <>
          {Result ? (
            <Suspense fallback={<Skeleton height={120} radius={10} />}><Result item={item} outcome={outcome} /></Suspense>
          ) : (
            <GenericResult item={item} outcome={outcome} />
          )}
          <div className="in-actions">
            <Button variant="secondary" size="sm" icon={<RotateCcw size={14} />} onClick={retry}>Try again</Button>
          </div>
        </>
      )}
      {err && <div className="ir-error" role="alert">{err}</div>}
    </div>
  )
}
