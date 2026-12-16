import { ArrowDown, ArrowUp, Check, GripVertical, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { AnswerPayload, GradeOutcome, SequenceItem } from '../../../../shared/pack'
import { errMsg } from '../../lib/format'
import { inOrderPositions } from '../../../../shared/sequence'
import { Button, IconButton, Kbd, MarkdownView } from '../../ui'
import { ScoreRing, useCtrlEnter } from './shared'

/** Fisher-Yates; never returns the identity order for 2+ steps. */
function shuffled(n: number): number[] {
  const idx = Array.from({ length: n }, (_, i) => i)
  if (n < 2) return idx
  for (let tries = 0; tries < 8; tries++) {
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1))
      ;[idx[i], idx[j]] = [idx[j], idx[i]]
    }
    if (idx.some((v, i) => v !== i)) break
  }
  return idx
}

export function SequenceRunner({ item, submit }: { item: SequenceItem; submit: (p: AnswerPayload) => Promise<GradeOutcome> }): JSX.Element {
  // shownOrder[k] = index into item.steps of the step first shown at position k. Fixed for this mount.
  const [shownOrder] = useState(() => shuffled(item.steps.length))
  // arr[pos] = index into item.steps currently placed at pos.
  const [arr, setArr] = useState<number[]>(() => shownOrder)
  const [outcome, setOutcome] = useState<GradeOutcome | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [drag, setDrag] = useState<number | null>(null)
  const [over, setOver] = useState<number | null>(null)
  const [live, setLive] = useState('')
  const refs = useRef<Map<number, HTMLLIElement>>(new Map())
  const focusStep = useRef<{ step: number; target?: 'up' | 'down' } | null>(null)
  const done = !!outcome

  useEffect(() => {
    const f = focusStep.current
    if (!f) return
    focusStep.current = null
    refs.current.get(f.step)?.focus()
  })

  const move = (from: number, to: number, keepFocus = false): void => {
    if (done || to < 0 || to >= arr.length || from === to) return
    const next = [...arr]
    const [x] = next.splice(from, 1)
    next.splice(to, 0, x)
    setArr(next)
    if (keepFocus) focusStep.current = { step: x }
    setLive(`Moved to position ${to + 1} of ${arr.length}`)
  }

  const check = async (): Promise<void> => {
    if (busy || done) return
    setBusy(true)
    setErr(null)
    try {
      setOutcome(await submit({ type: 'sequence', order: arr, shownOrder }))
    } catch (e) {
      setErr(errMsg(e))
    } finally {
      setBusy(false)
    }
  }
  useCtrlEnter(() => void check(), !done)

  // Marks come from the same longest-in-order run the grader scores, so the headline and the ticks agree.
  const keep = done ? inOrderPositions(arr) : null

  return (
    <div className="ir-seq">
      <div className="ir-prompt"><MarkdownView source={item.promptMd} /></div>
      <div className="ir-choice-hint">
        {done ? 'Your order, checked' : 'Drag the steps, or focus one and press Alt + ↑ / ↓'}
      </div>
      <ol className="ir-steps" aria-label="Steps to put in order">
        {arr.map((step, pos) => {
          const right = !!keep?.has(pos)
          return (
            <li
              key={step}
              ref={(el) => {
                if (el) refs.current.set(step, el)
                else refs.current.delete(step)
              }}
              tabIndex={0}
              draggable={!done}
              className={`ir-step${drag === pos ? ' is-dragging' : ''}${over === pos && drag !== null && drag !== pos ? (drag < pos ? ' is-over-after' : ' is-over-before') : ''}${done ? (right ? ' is-right' : ' is-wrong') : ''}`}
              aria-label={`Step ${pos + 1} of ${arr.length}: ${item.steps[step]}${done ? (right ? ', correct place' : ', wrong place') : ''}`}
              onDragStart={(e) => {
                setDrag(pos)
                e.dataTransfer.effectAllowed = 'move'
                e.dataTransfer.setData('text/plain', String(pos))
              }}
              onDragOver={(e) => {
                if (drag === null) return
                e.preventDefault()
                setOver(pos)
              }}
              onDrop={(e) => {
                e.preventDefault()
                if (drag !== null) move(drag, pos, true)
                setDrag(null)
                setOver(null)
              }}
              onDragEnd={() => {
                setDrag(null)
                setOver(null)
              }}
              onKeyDown={(e) => {
                if (done) return
                if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
                  e.preventDefault()
                  move(pos, pos + (e.key === 'ArrowUp' ? -1 : 1), true)
                } else if (!e.altKey && !e.ctrlKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
                  e.preventDefault()
                  const t = arr[pos + (e.key === 'ArrowUp' ? -1 : 1)]
                  if (t !== undefined) refs.current.get(t)?.focus()
                }
              }}
            >
              <span className="ir-step-num">{done ? (right ? <Check size={14} strokeWidth={3} /> : <X size={14} strokeWidth={3} />) : pos + 1}</span>
              {!done && <GripVertical size={16} className="ir-step-grip" aria-hidden />}
              <span className="ir-step-text">{item.steps[step]}</span>
              {!done && (
                <span className="ir-step-btns">
                  <IconButton size="sm" icon={<ArrowUp size={14} />} label="Move up" disabled={pos === 0} onClick={() => move(pos, pos - 1, true)} tabIndex={-1} />
                  <IconButton size="sm" icon={<ArrowDown size={14} />} label="Move down" disabled={pos === arr.length - 1} onClick={() => move(pos, pos + 1, true)} tabIndex={-1} />
                </span>
              )}
              {done && !right && <span className="ir-step-tag">{step === pos ? 'In place, but the steps around it are not' : `Belongs at ${step + 1}`}</span>}
            </li>
          )
        })}
      </ol>
      <div className="sr-only" aria-live="polite">{live}</div>
      {!done ? (
        <div className="ir-submit-row">
          <Button variant="primary" loading={busy} onClick={() => void check()}>Check order <Kbd keys="Ctrl Enter" /></Button>
          <Button variant="ghost" onClick={() => setArr(shownOrder)}>Reset</Button>
        </div>
      ) : (
        <>
          <div className={`ir-result-card is-${outcome.pass ? 'ok' : 'danger'}`} role="status">
            <ScoreRing score={outcome.score} size={56} stroke={5} />
            <div className="u-grow">
              <strong>{keep?.size ?? 0} of {item.steps.length} steps in a correct relative order</strong>
              <MarkdownView source={outcome.feedbackMd.replace(/^\d+ of \d+ steps are in a correct relative order\.\s*/, '').replace(/^Correct order\.\s*/, '') || item.explainMd} />
            </div>
          </div>
          <details className="ir-details" open={!outcome.pass}>
            <summary>Correct order</summary>
            <ol className="ir-correct-order">
              {item.steps.map((s, i) => <li key={i}>{s}</li>)}
            </ol>
          </details>
        </>
      )}
      {err && <div className="ir-error" role="alert">{err}</div>}
    </div>
  )
}
