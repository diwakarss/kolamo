import { Check, Eye } from 'lucide-react'
import { useState } from 'react'
import type { AnswerPayload, GradeOutcome, RecallItem, ReviewGrade } from '../../../../shared/pack'
import { errMsg } from '../../lib/format'
import { Button, Kbd, MarkdownView } from '../../ui'
import { intervalText } from './itemMeta'
import { onActivatable, useKeys } from './shared'

const GRADES: { grade: ReviewGrade; label: string; sub: string; key: string }[] = [
  { grade: 'again', label: 'Again', sub: 'Did not know', key: '1' },
  { grade: 'hard', label: 'Hard', sub: 'Needed effort', key: '2' },
  { grade: 'good', label: 'Good', sub: 'Knew it', key: '3' },
  { grade: 'easy', label: 'Easy', sub: 'Instantly', key: '4' }
]

export function RecallRunner({ item, submit }: { item: RecallItem; submit: (p: AnswerPayload) => Promise<GradeOutcome> }): JSX.Element {
  const [revealed, setRevealed] = useState(false)
  const [busy, setBusy] = useState<ReviewGrade | null>(null)
  const [outcome, setOutcome] = useState<{ grade: ReviewGrade; o: GradeOutcome } | null>(null)
  const [err, setErr] = useState<string | null>(null)

  const grade = async (g: ReviewGrade): Promise<void> => {
    if (busy || outcome) return
    setBusy(g)
    setErr(null)
    try {
      setOutcome({ grade: g, o: await submit({ type: 'recall', grade: g }) })
    } catch (e) {
      setErr(errMsg(e))
    } finally {
      setBusy(null)
    }
  }

  useKeys((e) => {
    if (outcome) return
    if (!revealed && e.key === ' ' && !onActivatable(e)) {
      setRevealed(true)
      return true
    }
    if (revealed) {
      const g = GRADES.find((x) => x.key === e.key)
      if (g) {
        void grade(g.grade)
        return true
      }
    }
  })

  return (
    <div className="ir-recall">
      <div className="ir-prompt"><MarkdownView source={item.promptMd} /></div>
      {!revealed ? (
        <div className="ir-reveal-row">
          <Button variant="primary" size="lg" icon={<Eye size={16} />} onClick={() => setRevealed(true)}>
            Show answer <Kbd keys="Space" />
          </Button>
          <span className="t-small t-muted">Say it aloud first, then check.</span>
        </div>
      ) : (
        <>
          <div className="ir-answer-card" aria-label="Answer">
            <div className="t-eyebrow">Answer</div>
            <MarkdownView source={item.answerMd} />
          </div>
          {!outcome ? (
            <div className="ir-grade" role="group" aria-label="How well did you recall it?">
              <div className="ir-grade-title">How well did you know it?</div>
              <div className="ir-grade-row">
                {GRADES.map((g) => (
                  <button key={g.grade} type="button" className={`ir-grade-btn is-${g.grade}`} disabled={!!busy} onClick={() => void grade(g.grade)}>
                    <span className="ir-grade-label">{g.label}</span>
                    <span className="ir-grade-sub">{g.sub}</span>
                    <Kbd>{g.key}</Kbd>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className={`ir-verdict is-${outcome.o.pass ? 'ok' : 'danger'}`} role="status">
              <span className="ir-verdict-icon"><Check size={16} /></span>
              <div>
                <strong>Rated {GRADES.find((g) => g.grade === outcome.grade)?.label}</strong>
                <div className="t-small t-muted">{outcome.o.state ? intervalText(outcome.o.state) : ''}</div>
              </div>
            </div>
          )}
        </>
      )}
      {err && <div className="ir-error" role="alert">{err}</div>}
    </div>
  )
}
