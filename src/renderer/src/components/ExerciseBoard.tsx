import { useEffect, useMemo, useRef, useState } from 'react'
import { CheckCircle2, Circle, Eye, Lightbulb, Loader2, Play, XCircle } from 'lucide-react'
import type { Exercise, GradeResult, Level, Progress } from '../../../shared/ipc'
import { errMsg } from '../lib/format'
import type { WorkProps } from '../lib/nav'
import { useRunner } from '../lib/useRunner'
import { Markdown } from './Markdown'
import { QueryEditor, type QueryEditorHandle } from './QueryEditor'
import { ResultGrid } from './ResultGrid'

const LEVELS: Level[] = ['basic', 'intermediate', 'advanced', 'expert']
const PRIORITY: Record<Level, string> = { basic: 'Low', intermediate: 'Normal', advanced: 'High', expert: 'Urgent' }

function Pane(
  props: WorkProps & {
    ex: Exercise
    ticketNo: string
    sqlText: string
    onSql: (s: string) => void
    done: boolean
    onPassed: (id: string) => Promise<void>
  }
): JSX.Element {
  const { ex, ticketNo, sqlText, onSql, done, onPassed, active, dialect, onCtx } = props
  const isTicket = ex.kind === 'scenario'
  const runner = useRunner()
  const editor = useRef<QueryEditorHandle>(null)
  const [grade, setGrade] = useState<GradeResult | null>(null)
  const [grading, setGrading] = useState(false)
  const [gradeErr, setGradeErr] = useState<string | null>(null)
  const [hint, setHint] = useState(false)
  const [revealed, setRevealed] = useState(false)
  const [lastSql, setLastSql] = useState('')

  const failMsg = grade && !grade.pass ? grade.message : undefined
  useEffect(() => {
    if (active) onCtx({ sql: lastSql || sqlText, error: runner.lastError ?? failMsg, exerciseId: ex.id })
  }, [active, ex.id, sqlText, lastSql, runner.lastError, failMsg, onCtx])

  const run = (text: string): void => {
    setLastSql(text)
    void runner.run(text)
  }

  const check = async (): Promise<void> => {
    if (!sqlText.trim()) return
    setGrading(true)
    setGradeErr(null)
    setLastSql(sqlText)
    try {
      const g = await window.ssg.grade(ex.id, sqlText)
      setGrade(g)
      if (g.pass) {
        setRevealed(true)
        await onPassed(ex.id)
      }
    } catch (e) {
      setGradeErr(errMsg(e))
    } finally {
      setGrading(false)
    }
  }

  const solution = ex.solution[dialect]
  const showExplain = revealed

  return (
    <article className="split-main narrow">
      {isTicket ? (
        <div className="ticket">
          <div className="ticket-meta">
            <span className="ticket-id">{ticketNo}</span>
            <span className={'tag ' + ex.level}>Priority: {PRIORITY[ex.level]}</span>
            <span className="tag">{ex.topic}</span>
            <span>{done ? 'Resolved' : 'Open'}</span>
          </div>
          <h1 style={{ margin: '0 0 8px' }}>{ex.title}</h1>
          <Markdown>{ex.promptMd}</Markdown>
        </div>
      ) : (
        <>
          <div className="exercise-title">
            <h1>{ex.title}</h1>
            <span className={'tag ' + ex.level}>{ex.level}</span>
            <span className="tag">{ex.topic}</span>
            {done && <span className="pill ok">Completed</span>}
          </div>
          <Markdown>{ex.promptMd}</Markdown>
        </>
      )}

      <div style={{ marginTop: 14 }}>
        <QueryEditor
          ref={editor}
          value={sqlText}
          onChange={onSql}
          onRun={run}
          dialect={dialect}
          label={isTicket ? 'Ticket SQL editor' : 'Exercise SQL editor'}
          placeholder={isTicket ? 'Write the query that resolves this ticket…' : 'Write your answer…'}
        />
      </div>
      <div className="toolbar">
        <button className="btn" onClick={() => run(editor.current?.runnable() ?? sqlText)} disabled={runner.busy || !sqlText.trim()}>
          {runner.busy ? <Loader2 size={14} className="spin" /> : <Play size={14} />} Run
        </button>
        <button className="btn primary" onClick={() => void check()} disabled={grading || !sqlText.trim()}>
          {grading ? <Loader2 size={14} className="spin" /> : <CheckCircle2 size={14} />} Check answer
        </button>
        <button className="btn ghost" onClick={() => setHint((h) => !h)} aria-expanded={hint}>
          <Lightbulb size={14} /> {hint ? 'Hide hint' : 'Hint'}
        </button>
        <button className="btn ghost" onClick={() => setRevealed((r) => !r)} aria-expanded={!!showExplain}>
          <Eye size={14} /> {showExplain ? 'Hide solution' : 'Reveal solution'}
        </button>
        <span className="hint-text">
          <kbd>Ctrl</kbd>/<kbd>⌘</kbd>+<kbd>Enter</kbd> to run
        </span>
      </div>
      {hint && <div className="banner warn">Hint: {ex.hint}</div>}
      {gradeErr && (
        <div className="banner err" role="alert">
          Could not check the answer: {gradeErr}
        </div>
      )}

      {grade && (
        <div className={'grade ' + (grade.pass ? 'pass' : 'fail')} role="status">
          {grade.pass ? <CheckCircle2 size={20} /> : <XCircle size={20} />}
          <div>
            <strong>{grade.pass ? (isTicket ? 'Ticket resolved' : 'Correct') : 'Not quite'}</strong>
            <div>{grade.message}</div>
          </div>
        </div>
      )}
      {grade && !grade.pass && (
        <div className="compare">
          <div>
            <h3>Expected</h3>
            <ResultGrid results={[grade.expected]} title="Expected" />
          </div>
          <div>
            <h3>Your result</h3>
            <ResultGrid results={[grade.actual]} title="Actual" />
          </div>
        </div>
      )}

      {(runner.results || runner.busy || runner.failure) && (
        <>
          <h3 style={{ marginTop: 16 }}>Your query output</h3>
          <ResultGrid results={runner.results} busy={runner.busy} failure={runner.failure} />
        </>
      )}

      {showExplain && (
        <div className="card" style={{ marginTop: 16 }}>
          <h2>Solution</h2>
          <pre className="code">{solution}</pre>
          <div style={{ marginTop: 10 }}>
            <Markdown>{ex.explainMd}</Markdown>
          </div>
        </div>
      )}
    </article>
  )
}

// Shared by Exercises and Scenarios: filterable list on the left, workspace on the right.
export function ExerciseBoard(
  props: WorkProps & {
    kind: 'exercise' | 'scenario'
    progress: Progress | null
    onProgress: (p: Progress) => void
  }
): JSX.Element {
  const { kind, progress, onProgress, ...work } = props
  const ticket = kind === 'scenario'
  const [all, setAll] = useState<Exercise[] | null>(null)
  const [loadErr, setLoadErr] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [level, setLevel] = useState<'all' | Level>('all')
  const [topic, setTopic] = useState('all')
  const [status, setStatus] = useState<'all' | 'todo' | 'done'>('all')
  const [currentId, setCurrentId] = useState<string | null>(null)
  const [drafts, setDrafts] = useState<Record<string, string>>({})

  useEffect(() => {
    let alive = true
    setLoadErr(null)
    window.ssg
      .exercises()
      .then((l) => alive && setAll(l.filter((e) => e.kind === kind)))
      .catch((e) => alive && setLoadErr(errMsg(e)))
    return () => {
      alive = false
    }
  }, [kind, attempt])

  const done = useMemo(() => new Set(progress?.completedExercises ?? []), [progress])
  const items = all ?? []
  const topics = useMemo(() => [...new Set(items.map((e) => e.topic))].sort(), [items])
  const filtered = items.filter(
    (e) =>
      (level === 'all' || e.level === level) &&
      (topic === 'all' || e.topic === topic) &&
      (status === 'all' || (status === 'done') === done.has(e.id))
  )
  const current = items.find((e) => e.id === currentId) ?? filtered[0] ?? null
  const ticketNo = (e: Exercise): string => `TKT-${String(items.indexOf(e) + 1).padStart(3, '0')}`

  const passed = async (id: string): Promise<void> => {
    try {
      onProgress(await window.ssg.markExercise(id))
    } catch {
      /* grading result is still shown; progress will sync on the next load */
    }
  }

  if (loadErr)
    return (
      <div className="pane-scroll">
        <div className="banner err">Could not load {ticket ? 'scenarios' : 'exercises'}: {loadErr}</div>
        <button className="btn" onClick={() => setAttempt((a) => a + 1)}>
          Retry
        </button>
      </div>
    )
  if (!all)
    return (
      <div className="pane-scroll">
        <div className="state-row">
          <Loader2 size={16} className="spin" /> Loading…
        </div>
      </div>
    )

  return (
    <div className="split">
      <aside className="split-side" aria-label={ticket ? 'Tickets' : 'Exercises'}>
        <div className="level-bars">
          {LEVELS.map((l) => {
            const total = items.filter((e) => e.level === l).length
            const n = items.filter((e) => e.level === l && done.has(e.id)).length
            return (
              <div className="level-bar" key={l} title={`${n} of ${total} ${l} completed`}>
                <span style={{ textTransform: 'capitalize' }}>{l}</span> {n}/{total}
                <div className="track">
                  <div className="fill" style={{ width: total ? `${(n / total) * 100}%` : '0%' }} />
                </div>
              </div>
            )
          })}
        </div>
        <div className="filters">
          <select className="select" value={level} onChange={(e) => setLevel(e.target.value as 'all' | Level)} aria-label="Filter by level">
            <option value="all">All levels</option>
            {LEVELS.map((l) => (
              <option key={l} value={l}>
                {l}
              </option>
            ))}
          </select>
          <select className="select" value={topic} onChange={(e) => setTopic(e.target.value)} aria-label="Filter by topic">
            <option value="all">All topics</option>
            {topics.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
          <select className="select" value={status} onChange={(e) => setStatus(e.target.value as 'all' | 'todo' | 'done')} aria-label="Filter by status">
            <option value="all">Any status</option>
            <option value="todo">{ticket ? 'Open' : 'Not done'}</option>
            <option value="done">{ticket ? 'Resolved' : 'Done'}</option>
          </select>
        </div>
        {filtered.length === 0 && <div className="hint-text">Nothing matches these filters.</div>}
        {filtered.map((e) => (
          <button
            key={e.id}
            className={'list-btn' + (current?.id === e.id ? ' active' : '')}
            onClick={() => setCurrentId(e.id)}
            aria-current={current?.id === e.id ? 'true' : undefined}
          >
            {done.has(e.id) ? <CheckCircle2 size={15} className="done" /> : <Circle size={15} style={{ opacity: 0.35 }} />}
            <span className="grow">{ticket ? `${ticketNo(e)} · ${e.title}` : e.title}</span>
          </button>
        ))}
      </aside>
      {current ? (
        <Pane
          key={current.id}
          {...work}
          ex={current}
          ticketNo={ticketNo(current)}
          sqlText={drafts[current.id] ?? ''}
          onSql={(s) => setDrafts((d) => ({ ...d, [current.id]: s }))}
          done={done.has(current.id)}
          onPassed={passed}
        />
      ) : (
        <div className="split-main muted">
          {items.length === 0 ? `No ${ticket ? 'scenarios' : 'exercises'} are available yet.` : 'Select an item on the left.'}
        </div>
      )}
    </div>
  )
}
