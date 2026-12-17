import { ArrowRight, CheckCircle2, Clock, Flag, RotateCcw, Target, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { GradeOutcome, Pack } from '../../../../../shared/pack'
import { ItemRunner } from '../../../components/items/ItemRunner'
import { fmtDuration, itemTypeShort, pct, scoreTone } from '../../../components/items/itemMeta'
import { onActivatable, useKeys } from '../../../components/items/shared'
import { clearSession, loadSession, saveSession } from '../../../lib/place'
import { link, paths } from '../../../lib/router'
import { Bar, Button, Card, Kbd, Ring } from '../../../ui'

export interface SessionResult {
  itemId: string
  score: number
  pass: boolean
  /** True when the learner passed it only on a second go in this session. */
  retry: boolean
}

export interface SessionSummaryInfo {
  results: SessionResult[]
  skipped: number
  seconds: number
}

/** One-at-a-time item session: progress bar, optional re-queue of failed items (once), summary at the end. */
export function SessionRunner(props: {
  pack: Pack
  ids: string[]
  title: string
  /** Failed items go to the end of the queue once. */
  requeueFailed?: boolean
  /** Leaves the session (from the header or the summary). */
  onExit: () => void
  exitLabel?: string
  summaryExtra?: (info: SessionSummaryInfo) => ReactNode
  summaryActions?: ReactNode
  /** Called for every graded answer (the board uses it to mark items answered). */
  onAnswered?: (itemId: string, o: GradeOutcome) => void
  /** Keeps the session under this name, so leaving the screen and coming back continues it. */
  slot?: string
}): JSX.Element {
  const { pack, title, requeueFailed, onExit, onAnswered } = props
  const packId = pack.manifest.id
  const { slot } = props
  const [saved] = useState(() => (slot ? loadSession(packId, slot, (id) => pack.items.some((i) => i.id === id)) : null))
  const [queue, setQueue] = useState<string[]>(saved?.queue ?? props.ids)
  const [idx, setIdx] = useState(saved?.idx ?? 0)
  const [results, setResults] = useState<SessionResult[]>(saved?.results ?? [])
  const [skipped, setSkipped] = useState(saved?.skipped ?? 0)
  const [current, setCurrent] = useState<GradeOutcome | null>(null)
  const [finishedAt, setFinishedAt] = useState<number | null>(null)
  const startedAt = useRef(Date.now() - (saved?.seconds ?? 0) * 1000)
  const requeued = useRef(new Set<string>(saved?.requeued))
  const itemId = queue[idx]
  const item = useMemo(() => pack.items.find((i) => i.id === itemId), [pack.items, itemId])
  const total = queue.length

  const finish = useCallback(() => setFinishedAt(Date.now()), [])
  // An answer that is already graded counts as done: coming back opens the next question.
  useEffect(() => {
    if (!slot) return
    const at = idx + (current ? 1 : 0)
    if (finishedAt !== null || at >= queue.length) clearSession(packId, slot)
    else saveSession(packId, slot, { ids: props.ids, title, queue, idx: at, results, skipped, requeued: [...requeued.current], seconds: Math.round((Date.now() - startedAt.current) / 1000) })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slot, packId, queue, idx, results, skipped, current, finishedAt])

  const advance = useCallback(() => {
    setCurrent(null)
    if (idx + 1 >= queue.length) finish()
    else setIdx(idx + 1)
  }, [idx, queue.length, finish])

  const done = useCallback(
    (o: GradeOutcome) => {
      setCurrent(o)
      setResults((r) => {
        const retry = o.pass && r.some((x) => x.itemId === o.itemId && !x.pass)
        return [...r.filter((x) => x.itemId !== o.itemId || x.pass), { itemId: o.itemId, score: o.score, pass: o.pass, retry }]
      })
      if (!o.pass && requeueFailed && !requeued.current.has(o.itemId)) {
        requeued.current.add(o.itemId)
        setQueue((q) => [...q, o.itemId])
      }
      onAnswered?.(o.itemId, o)
    },
    [requeueFailed, onAnswered]
  )

  useKeys((e) => {
    if (e.key === 'Enter' && current && !onActivatable(e)) {
      advance()
      return true
    }
  }, finishedAt === null)

  if (finishedAt !== null || !item) {
    return <Summary {...props} results={results} skipped={skipped} seconds={Math.round(((finishedAt ?? Date.now()) - startedAt.current) / 1000)} />
  }

  const last = idx + 1 >= queue.length
  const backAtEnd = !!current && !current.pass && requeueFailed && requeued.current.has(item.id) && queue.lastIndexOf(item.id) > idx
  return (
    <div className="pr-session">
      <div className="pr-session-bar">
        <div className="pr-session-title">
          <strong>{title}</strong>
          <span className="t-small t-muted">Question {Math.min(idx + 1, total)} of {total}</span>
        </div>
        <div className="pr-session-prog"><Bar value={(idx + (current ? 1 : 0)) / Math.max(1, total)} height={6} label="Session progress" /></div>
        <Button size="sm" variant="ghost" icon={<X size={14} />} onClick={() => { if (slot) clearSession(packId, slot); if (results.length) finish(); else onExit() }}>{results.length ? 'End session' : 'Leave'}</Button>
      </div>
      <div className="pr-session-scroll">
        <ItemRunner key={`${idx}-${item.id}`} pack={pack} item={item} onDone={done} onSkip={() => { setSkipped((s) => s + 1); advance() }} />
      </div>
      {current && (
        <div className="pr-nextbar" role="region" aria-label="Next question">
          <span className="t-small t-muted">{backAtEnd ? 'This one comes back at the end of the session.' : current.pass ? 'Nice.' : 'Marked for revisiting.'}</span>
          <span className="u-spacer" />
          <Button variant="primary" icon={<ArrowRight size={15} />} onClick={advance}>{last ? 'Finish' : 'Next'} <Kbd>Enter</Kbd></Button>
        </div>
      )}
    </div>
  )
}

function Summary(props: Parameters<typeof SessionRunner>[0] & SessionSummaryInfo): JSX.Element {
  const { pack, results, skipped, seconds, title } = props
  const correct = results.filter((r) => r.pass).length
  const avg = results.length ? results.reduce((a, r) => a + r.score, 0) / results.length : 0
  const revisit = results.filter((r) => !r.pass).sort((a, b) => a.score - b.score)
  const titleOf = (id: string): string => pack.items.find((i) => i.id === id)?.title ?? id
  const typeOf = (id: string): string => {
    const it = pack.items.find((i) => i.id === id)
    return it ? itemTypeShort(it, pack) : ''
  }
  return (
    <div className="pr-summary" role="region" aria-label="Session summary">
      <Card padding="lg" className="pr-summary-card">
        <div className="pr-summary-head">
          <Ring value={avg} size={92} stroke={8} color={`var(--${scoreTone(avg)})`} label={`Average score ${pct(avg)}`}>
            <span className="ir-ring-num" style={{ fontSize: 24 }}>{Math.round(avg * 100)}<small>%</small></span>
          </Ring>
          <div className="u-grow">
            <div className="t-eyebrow">{title}</div>
            <h2 className="pr-summary-title">{results.length === 0 ? 'No answers this time' : avg >= 0.85 ? 'Strong session' : avg >= 0.7 ? 'Solid session' : 'Good practice: now go over the misses'}</h2>
            <div className="pr-stats">
              <span><CheckCircle2 size={14} /> {correct} of {results.length} correct</span>
              <span><Target size={14} /> {pct(avg)} average</span>
              <span><Clock size={14} /> {fmtDuration(seconds)}</span>
              {skipped > 0 && <span><RotateCcw size={14} /> {skipped} skipped</span>}
            </div>
          </div>
        </div>
        {revisit.length > 0 && (
          <section className="pr-revisit">
            <div className="ir-sec-head"><h3><Flag size={14} /> Items to revisit</h3><span className="t-xs t-muted">{revisit.length}</span></div>
            <ul>
              {revisit.map((r) => (
                <li key={r.itemId}>
                  <a href={link(paths.pack(pack.manifest.id, 'practise', r.itemId))}>{titleOf(r.itemId)}</a>
                  <span className="t-xs t-muted">{typeOf(r.itemId)}</span>
                  <span className={`pr-score is-${scoreTone(r.score)}`}>{pct(r.score)}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
        {props.summaryExtra?.({ results, skipped, seconds })}
        <div className="pr-summary-actions">
          {props.summaryActions}
          <Button variant="secondary" onClick={props.onExit}>{props.exitLabel ?? 'Back'}</Button>
        </div>
      </Card>
    </div>
  )
}
