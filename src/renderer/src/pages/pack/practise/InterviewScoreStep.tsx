import { useState } from 'react'
import type { InterviewSession, Pack, PointVerdict, RubricPoint } from '../../../../../shared/pack'
import { Notice, SelfCheck } from '../../../components/items/shared'
import { errMsg } from '../../../lib/format'
import { invalidateProgress } from '../../../lib/study'
import { Bar, Button, MarkdownView } from '../../../ui'
import { loadSelf, saveSelf, type SelfScores } from './interviewStore'

const FOLLOW_RUBRIC: RubricPoint[] = [{ point: 'Answered the follow-up directly, with a concrete example', weight: 2 }, { point: 'Stayed on the point without rambling', weight: 1 }]

/** Self-scoring step for answers the engine could not grade (no AI): one answer at a time against the item's rubric. */
export function InterviewScoreStep(props: { pack: Pack; session: InterviewSession; onDone: (s: SelfScores) => void }): JSX.Element {
  const { pack, session, onDone } = props
  const [self, setSelf] = useState<SelfScores>(() => loadSelf(session.id))
  const todo = session.turns.filter((t) => t.answer && t.answer.trim() && !t.outcome)
  const [i, setI] = useState(() => Math.max(0, todo.findIndex((t) => !self[t.index])))
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const t = todo[i]
  const item = t?.itemId ? pack.items.find((x) => x.id === t.itemId) : undefined
  const rubric: RubricPoint[] = item?.type === 'explain' ? item.rubric : item?.type === 'diagnose' ? item.expectedFindings : FOLLOW_RUBRIC
  const model = item?.type === 'explain' || item?.type === 'diagnose' ? item.modelAnswerMd : null

  if (!t) {
    return <div className="page"><Notice>Everything is scored. <Button size="sm" onClick={() => onDone(self)}>See the report</Button></Notice></div>
  }

  const save = async (score: number, points: PointVerdict[]): Promise<void> => {
    setBusy(true)
    setErr(null)
    try {
      if (item && (item.type === 'explain' || item.type === 'diagnose')) {
        // Counts toward the item's own spaced-review state too.
        try {
          await window.study.answer(pack.manifest.id, item.id, item.type === 'explain' ? { type: 'explain', text: t.answer ?? '', selfScore: score } : { type: 'diagnose', text: t.answer ?? '', selfScore: score })
          invalidateProgress(pack.manifest.id)
        } catch {
          /* the interview score still counts */
        }
      }
      const next = { ...self, [t.index]: { score, points } }
      setSelf(next)
      saveSelf(session.id, next)
      if (i + 1 >= todo.length) onDone(next)
      else setI(i + 1)
    } catch (e) {
      setErr(errMsg(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="page pr-interview iv-scorestep">
      <header className="pr-review-head">
        <h1 className="pr-h1">Score your answers</h1>
        <span className="t-small t-muted">No AI engine graded this interview, so you mark yourself against the rubric. Be strict: it is practice for the real thing.</span>
      </header>
      <div className="u-row"><span className="t-small t-muted">Answer {i + 1} of {todo.length}</span><div className="u-grow"><Bar value={i / todo.length} height={5} label="Scoring progress" /></div></div>
      <div className="iv-card">
        <div className="t-eyebrow">{t.isFollowUp ? 'Follow-up question' : 'Question'}</div>
        <div className="iv-q is-small"><MarkdownView source={t.questionMd} /></div>
        <div className="ir-cmp">
          <section className="ir-cmp-col"><div className="t-eyebrow">Your answer</div><p className="ir-yours">{t.answer}</p></section>
          {model && <section className="ir-cmp-col is-model"><div className="t-eyebrow">Model answer</div><MarkdownView source={model} /></section>}
        </div>
        <SelfCheck key={t.index} rubric={rubric} busy={busy} onSubmit={(s, p) => void save(s, p)} submitLabel={i + 1 >= todo.length ? 'Save and see report' : 'Save and continue'} />
        {err && <div className="ir-error" role="alert">{err}</div>}
      </div>
    </div>
  )
}
