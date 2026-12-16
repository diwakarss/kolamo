import { Check, X } from 'lucide-react'
import { useState } from 'react'
import type { AnswerPayload, GradeOutcome, McqItem } from '../../../../shared/pack'
import { errMsg } from '../../lib/format'
import { Button, Kbd, MarkdownView } from '../../ui'
import { ScoreRing, useCtrlEnter, useKeys } from './shared'

const LETTERS = 'abcdef'

export function McqRunner({ item, submit }: { item: McqItem; submit: (p: AnswerPayload) => Promise<GradeOutcome> }): JSX.Element {
  const multi = item.correct.length > 1
  const [sel, setSel] = useState<number[]>([])
  const [outcome, setOutcome] = useState<GradeOutcome | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const done = !!outcome

  const toggle = (i: number): void => {
    if (done || busy) return
    setSel((s) => (multi ? (s.includes(i) ? s.filter((x) => x !== i) : [...s, i]) : s.includes(i) ? [] : [i]))
  }
  const check = async (): Promise<void> => {
    if (!sel.length || busy || done) return
    setBusy(true)
    setErr(null)
    try {
      setOutcome(await submit({ type: 'mcq', selected: [...sel].sort((a, b) => a - b) }))
    } catch (e) {
      setErr(errMsg(e))
    } finally {
      setBusy(false)
    }
  }

  useCtrlEnter(() => void check(), !done)
  useKeys((e) => {
    const i = LETTERS.indexOf(e.key.toLowerCase())
    if (e.key.length === 1 && i >= 0 && i < item.choices.length && !done) {
      toggle(i)
      return true
    }
  })

  const correct = new Set(item.correct)
  const showExplain = !!outcome && !outcome.feedbackMd.includes(item.explainMd.trim().slice(0, 40))

  return (
    <div className="ir-mcq">
      <div className="ir-prompt"><MarkdownView source={item.promptMd} /></div>
      <div className="ir-choice-hint">{multi ? 'Select all that apply' : 'Select one answer'}</div>
      <div className="ir-choices" role={multi ? 'group' : 'radiogroup'} aria-label="Choices">
        {item.choices.map((c, i) => {
          const on = sel.includes(i)
          const state = !done ? (on ? 'is-selected' : '') : correct.has(i) ? (on ? 'is-right' : 'is-missed') : on ? 'is-wrong' : 'is-idle'
          return (
            <button
              key={i}
              type="button"
              role={multi ? 'checkbox' : 'radio'}
              aria-checked={on}
              className={`ir-choice ${state}`}
              onClick={() => toggle(i)}
              disabled={done}
            >
              <span className="ir-choice-key">{done ? (correct.has(i) ? <Check size={14} strokeWidth={3} /> : on ? <X size={14} strokeWidth={3} /> : LETTERS[i].toUpperCase()) : LETTERS[i].toUpperCase()}</span>
              <span className="ir-choice-text"><MarkdownView source={c} /></span>
              {done && correct.has(i) && !on && <span className="ir-choice-tag">Correct answer</span>}
            </button>
          )
        })}
      </div>
      {!done ? (
        <div className="ir-submit-row">
          <Button variant="primary" loading={busy} disabled={!sel.length} onClick={() => void check()}>
            Check answer <Kbd keys="Ctrl Enter" />
          </Button>
          <span className="t-xs t-muted">Keys {LETTERS.slice(0, item.choices.length).toUpperCase().split('').join(' ')} toggle choices</span>
        </div>
      ) : (
        <div className={`ir-result-card is-${outcome.pass ? 'ok' : 'danger'}`} role="status">
          <ScoreRing score={outcome.score} size={56} stroke={5} />
          <div className="u-grow">
            <MarkdownView source={outcome.feedbackMd} />
            {showExplain && <MarkdownView source={item.explainMd} />}
          </div>
        </div>
      )}
      {err && <div className="ir-error" role="alert">{err}</div>}
    </div>
  )
}
