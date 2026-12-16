import { AlertTriangle, CheckCircle2, CircleDashed, Clock, Info, XCircle } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { PointVerdict, RubricPoint } from '../../../../shared/pack'
import { link } from '../../lib/router'
import { hasAiEngine, useAiStatus } from '../../lib/study'
import { Button, Kbd, Ring, SegmentedControl } from '../../ui'
import { fmtClock, isTypingTarget, scoreTone } from './itemMeta'

/** Window-level key handler for runners. Ignores typing targets and modifier chords. Return true to preventDefault. */
export function useKeys(handler: (e: KeyboardEvent) => boolean | void, enabled = true): void {
  const ref = useRef(handler)
  ref.current = handler
  useEffect(() => {
    if (!enabled) return
    const on = (e: KeyboardEvent): void => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || isTypingTarget(e.target)) return
      if (ref.current(e)) e.preventDefault()
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [enabled])
}

/** True when the key press came from a control that handles Space / Enter itself. */
export const onActivatable = (e: KeyboardEvent): boolean => {
  const el = e.target as HTMLElement | null
  return !!el && (el.tagName === 'BUTTON' || el.tagName === 'A' || el.tagName === 'SUMMARY' || el.getAttribute?.('role') === 'button')
}

/** Is an AI engine available? `loading` while the status is being read. */
export function useAiReady(): { loading: boolean; ready: boolean } {
  const ai = useAiStatus()
  return { loading: ai.loading && !ai.data, ready: hasAiEngine(ai.data) }
}

/** Seconds elapsed since mount (or since `resetKey` changed) while `running`. */
export function useElapsed(running: boolean, resetKey: unknown = 0): number {
  const [n, setN] = useState(0)
  useEffect(() => setN(0), [resetKey])
  useEffect(() => {
    if (!running) return
    const t0 = Date.now() - n * 1000
    const id = window.setInterval(() => setN(Math.floor((Date.now() - t0) / 1000)), 500)
    return () => window.clearInterval(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, resetKey])
  return n
}

/** Soft countdown pill: neutral, amber in the last quarter, red when over time. Never blocks anything. */
export function SoftTimer({ elapsed, limit, className }: { elapsed: number; limit: number; className?: string }): JSX.Element {
  const left = limit - elapsed
  const tone = left <= 0 ? 'danger' : left <= Math.max(15, limit * 0.25) ? 'warn' : 'neutral'
  return (
    <span className={`ir-timer is-${tone} ${className ?? ''}`} role="timer" aria-label={left >= 0 ? `${fmtClock(left)} left` : `${fmtClock(left)} over time`}>
      <Clock size={13} />
      {left >= 0 ? fmtClock(left) : `+${fmtClock(left)}`}
    </span>
  )
}

export function ScoreRing({ score, size = 72, stroke = 6 }: { score: number; size?: number; stroke?: number }): JSX.Element {
  const tone = scoreTone(score)
  return (
    <Ring value={score} size={size} stroke={stroke} color={`var(--${tone})`} label={`Score ${Math.round(score * 100)} percent`}>
      <span className="ir-ring-num">{Math.round(score * 100)}<small>%</small></span>
    </Ring>
  )
}

const VERDICT_LABEL = { covered: 'Covered', partial: 'Partly', missed: 'Missed' } as const

export function PointList({ points }: { points: PointVerdict[] }): JSX.Element {
  return (
    <ul className="ir-points">
      {points.map((p, i) => (
        <li key={i} className={`ir-point is-${p.verdict}`}>
          <span className="ir-point-icon" aria-hidden>
            {p.verdict === 'covered' ? <CheckCircle2 size={17} /> : p.verdict === 'partial' ? <CircleDashed size={17} /> : <XCircle size={17} />}
          </span>
          <div className="ir-point-body">
            <div className="ir-point-text">{p.point}</div>
            {p.note && <div className="ir-point-note">{p.note}</div>}
          </div>
          <span className="ir-point-verdict">{VERDICT_LABEL[p.verdict]}</span>
        </li>
      ))}
    </ul>
  )
}

export function Notice({ tone = 'info', icon, children }: { tone?: 'info' | 'warn'; icon?: ReactNode; children: ReactNode }): JSX.Element {
  return (
    <div className={`ir-notice is-${tone}`} role="note">
      <span className="ir-notice-icon">{icon ?? (tone === 'warn' ? <AlertTriangle size={15} /> : <Info size={15} />)}</span>
      <div>{children}</div>
    </div>
  )
}

export function NoAiNotice(): JSX.Element {
  return (
    <Notice>
      <strong>No AI engine connected</strong> — checking against the rubric yourself. <a className="ir-link" href={link('/settings')}>Connect one in Settings</a> for graded feedback.
    </Notice>
  )
}

export const scoreFromMarks = (rubric: RubricPoint[], marks: (PointVerdict['verdict'] | null)[]): number => {
  const total = rubric.reduce((a, r) => a + (r.weight > 0 ? r.weight : 0), 0)
  if (!total) return 0
  let got = 0
  rubric.forEach((r, i) => {
    const m = marks[i]
    got += (r.weight > 0 ? r.weight : 0) * (m === 'covered' ? 1 : m === 'partial' ? 0.5 : 0)
  })
  return got / total
}

export const pointsFromMarks = (rubric: RubricPoint[], marks: (PointVerdict['verdict'] | null)[]): PointVerdict[] =>
  rubric.map((r, i) => ({ point: r.point, verdict: marks[i] ?? 'missed', note: '' }))

/** Rubric as tick boxes (covered / partly / not covered per point) with the weighted score computed live. */
export function SelfCheck(props: {
  rubric: RubricPoint[]
  busy?: boolean
  submitLabel?: string
  onSubmit: (score: number, points: PointVerdict[]) => void
  /** Rendered between the rubric and the save row (e.g. an ask-for checklist). */
  children?: ReactNode
  heading?: string
}): JSX.Element {
  const { rubric, busy, onSubmit, children } = props
  const [marks, setMarks] = useState<(PointVerdict['verdict'] | null)[]>(() => rubric.map(() => null))
  const score = useMemo(() => scoreFromMarks(rubric, marks), [rubric, marks])
  const totalW = rubric.reduce((a, r) => a + r.weight, 0) || 1
  const rated = marks.filter(Boolean).length
  useCtrlEnter(() => !busy && onSubmit(score, pointsFromMarks(rubric, marks)))
  return (
    <section className="ir-selfcheck" aria-label="Check yourself against the rubric">
      <header className="ir-sec-head">
        <h3>{props.heading ?? 'Mark yourself against the rubric'}</h3>
        <span className="t-xs t-muted">{rated} of {rubric.length} marked</span>
      </header>
      <ul className="ir-rubric">
        {rubric.map((r, i) => (
          <li key={i} className="ir-rubric-row">
            <div className="ir-rubric-text">
              {r.point}
              {rubric.length > 1 && r.weight / totalW >= 0.3 && <span className="ir-weight">key point</span>}
            </div>
            <SegmentedControl
              size="sm"
              ariaLabel={`Did you cover: ${r.point}`}
              value={marks[i] ?? ('' as 'covered')}
              onChange={(v) => setMarks((m) => m.map((x, j) => (j === i ? v : x)))}
              options={[{ value: 'covered', label: 'Covered' }, { value: 'partial', label: 'Partly' }, { value: 'missed', label: 'Not' }]}
            />
          </li>
        ))}
      </ul>
      {children}
      <div className="ir-save-row">
        <div className="ir-live-score">
          <ScoreRing score={score} size={44} stroke={4} />
          <div>
            <div className="ir-live-label">Your score</div>
            <div className="t-xs t-muted">Weighted share of the rubric</div>
          </div>
        </div>
        <Button variant="primary" loading={busy} onClick={() => onSubmit(score, pointsFromMarks(rubric, marks))}>
          {props.submitLabel ?? 'Save score'} <Kbd keys="Ctrl Enter" />
        </Button>
      </div>
    </section>
  )
}

/** Line-numbered artifact viewer (kind / language label + copy). */
export function Artifact({ kind, language, text }: { kind: string; language?: string; text: string }): JSX.Element {
  const [copied, setCopied] = useState(false)
  const lines = text.replace(/\n$/, '').split('\n')
  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      /* clipboard may be unavailable */
    }
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1400)
  }
  return (
    <figure className="ir-artifact">
      <figcaption>
        <span className="ir-artifact-kind">{kind}</span>
        {language && language !== 'text' && language !== 'plaintext' && <span className="ir-artifact-lang">{language}</span>}
        <span className="u-spacer" />
        <button type="button" className="ir-artifact-copy" onClick={() => void copy()}>{copied ? 'Copied' : 'Copy'}</button>
      </figcaption>
      <div className="ir-artifact-scroll" tabIndex={0} role="region" aria-label={`${kind} artifact`}>
        <pre>
          {lines.map((l, i) => (
            <div key={i} className="ir-artifact-line"><span className="ir-ln" aria-hidden>{i + 1}</span><code>{l || ' '}</code></div>
          ))}
        </pre>
      </div>
    </figure>
  )
}

/** ctrl+enter inside an element calls `fn`. */
export const onCtrlEnter = (fn: () => void) => (e: React.KeyboardEvent): void => {
  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
    e.preventDefault()
    fn()
  }
}

/** Ctrl/Cmd+Enter anywhere in the window (including inside text boxes) calls `fn` while `enabled`. */
export function useCtrlEnter(fn: () => void, enabled = true): void {
  const ref = useRef(fn)
  ref.current = fn
  useEffect(() => {
    if (!enabled) return
    const on = (e: KeyboardEvent): void => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !e.defaultPrevented) {
        e.preventDefault()
        ref.current()
      }
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [enabled])
}
