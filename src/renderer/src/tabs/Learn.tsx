import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, ArrowRight, CheckCircle2, Circle, CircleCheck, Loader2, Play, SquareArrowOutUpRight } from 'lucide-react'
import type { Dialect, Lesson, LessonExample, Progress } from '../../../shared/ipc'
import { Markdown } from '../components/Markdown'
import { ResultGrid } from '../components/ResultGrid'
import { LessonDiagram } from '../components/diagrams'
import { errMsg } from '../lib/format'
import type { WorkProps } from '../lib/nav'
import { useRunner } from '../lib/useRunner'

type Variant = 'tsql' | 'pg'

function ExampleCard(props: {
  ex: LessonExample
  dialect: Dialect
  onRan: (sql: string, error?: string) => void
  onOpen: (sql: string) => void
}): JSX.Element {
  const { ex, dialect, onRan, onOpen } = props
  const runner = useRunner()
  const [override, setOverride] = useState<Variant | null>(null)
  const hasTsql = !!ex.tsql
  const variant: Variant = hasTsql ? (override ?? (dialect === 'mssql' ? 'tsql' : 'pg')) : 'pg'
  const shown = variant === 'tsql' && ex.tsql ? ex.tsql : ex.sql
  const mismatch = hasTsql && ((variant === 'tsql' && dialect === 'pglite') || (variant === 'pg' && dialect === 'mssql'))

  const run = async (): Promise<void> => {
    const r = await runner.run(shown)
    onRan(shown, r.error)
  }

  return (
    <div className="example">
      <div className="example-head">
        <h3>{ex.title}</h3>
        {hasTsql && (
          <div className="seg" role="group" aria-label="SQL flavour">
            <button aria-pressed={variant === 'tsql'} onClick={() => setOverride('tsql')}>
              T-SQL
            </button>
            <button aria-pressed={variant === 'pg'} onClick={() => setOverride('pg')}>
              Postgres
            </button>
          </div>
        )}
        <button className="btn primary sm" onClick={() => void run()} disabled={runner.busy}>
          {runner.busy ? <Loader2 size={13} className="spin" /> : <Play size={13} />} Run
        </button>
        <button className="btn sm" onClick={() => onOpen(shown)}>
          <SquareArrowOutUpRight size={13} /> Open in Playground
        </button>
      </div>
      <pre className="code">{shown}</pre>
      {mismatch && (
        <div className="hint-text" style={{ marginTop: 4 }}>
          {variant === 'tsql'
            ? 'This is the T-SQL form; the practice engine is PostgreSQL, so Run may fail here.'
            : 'This is the Postgres form; the connected engine is SQL Server, so Run may fail.'}
        </div>
      )}
      {ex.note && <p className="note">{ex.note}</p>}
      {(runner.results || runner.busy || runner.failure) && (
        <ResultGrid results={runner.results} busy={runner.busy} failure={runner.failure} />
      )}
    </div>
  )
}

export function Learn(
  props: WorkProps & {
    progress: Progress | null
    onProgress: (p: Progress) => void
    onOpenInPlayground: (sql: string) => void
  }
): JSX.Element {
  const { active, dialect, onCtx, progress, onProgress, onOpenInPlayground } = props
  const [lessons, setLessons] = useState<Lesson[] | null>(null)
  const [loadErr, setLoadErr] = useState<string | null>(null)
  const [currentId, setCurrentId] = useState<string | null>(null)
  const [last, setLast] = useState<{ sql?: string; error?: string }>({})
  const [marking, setMarking] = useState(false)
  const [markErr, setMarkErr] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let alive = true
    setLoadErr(null)
    window.ssg
      .lessons()
      .then((l) => alive && setLessons([...l].sort((a, b) => a.order - b.order)))
      .catch((e) => alive && setLoadErr(errMsg(e)))
    return () => {
      alive = false
    }
  }, [attempt])

  const modules = useMemo(() => {
    const out: { name: string; lessons: Lesson[] }[] = []
    for (const l of lessons ?? []) {
      let m = out.find((x) => x.name === l.module)
      if (!m) out.push((m = { name: l.module, lessons: [] }))
      m.lessons.push(l)
    }
    return out
  }, [lessons])

  const current = lessons?.find((l) => l.id === currentId) ?? lessons?.[0] ?? null
  const idx = current && lessons ? lessons.indexOf(current) : -1
  const read = new Set(progress?.lessonsRead ?? [])

  const pick = (id: string): void => {
    setCurrentId(id)
    setLast({})
    setMarkErr(null)
  }

  useEffect(() => {
    if (active) onCtx({ lessonId: current?.id, sql: last.sql, error: last.error })
  }, [active, current?.id, last.sql, last.error, onCtx])

  const mark = async (): Promise<void> => {
    if (!current) return
    setMarking(true)
    setMarkErr(null)
    try {
      onProgress(await window.ssg.markLesson(current.id))
    } catch (e) {
      setMarkErr(errMsg(e))
    } finally {
      setMarking(false)
    }
  }

  if (loadErr)
    return (
      <div className="pane-scroll">
        <div className="banner err">Could not load lessons: {loadErr}</div>
        <button className="btn" onClick={() => setAttempt((a) => a + 1)}>
          Retry
        </button>
      </div>
    )
  if (!lessons)
    return (
      <div className="pane-scroll">
        <div className="state-row">
          <Loader2 size={16} className="spin" /> Loading lessons…
        </div>
      </div>
    )
  if (!current) return <div className="pane-scroll muted">No lessons are available yet.</div>

  return (
    <div className="split">
      <nav className="split-side" aria-label="Lessons">
        <div className="progress-track" aria-hidden="true">
          <div className="progress-fill" style={{ width: `${(read.size / lessons.length) * 100}%` }} />
        </div>
        <div className="hint-text" style={{ margin: '4px 4px 0' }}>
          {Math.min(read.size, lessons.length)} of {lessons.length} lessons read
        </div>
        {modules.map((m) => (
          <div key={m.name}>
            <div className="side-title">{m.name}</div>
            {m.lessons.map((l) => (
              <button
                key={l.id}
                className={'list-btn' + (l.id === current.id ? ' active' : '')}
                onClick={() => pick(l.id)}
                aria-current={l.id === current.id ? 'true' : undefined}
              >
                {read.has(l.id) ? <CheckCircle2 size={15} className="done" /> : <Circle size={15} className="ph" style={{ opacity: 0.35 }} />}
                <span className="grow">{l.title}</span>
              </button>
            ))}
          </div>
        ))}
      </nav>
      <article className="split-main narrow" key={current.id}>
        <div className="row" style={{ marginBottom: 4 }}>
          <span className="muted small">{current.module}</span>
          <span className={'tag ' + current.level}>{current.level}</span>
        </div>
        <h1>{current.title}</h1>
        <Markdown>{current.bodyMd}</Markdown>
        {current.diagram && <LessonDiagram kind={current.diagram} />}
        {current.examples.map((ex, i) => (
          <ExampleCard
            key={i}
            ex={ex}
            dialect={dialect}
            onRan={(sql, error) => setLast({ sql, error })}
            onOpen={onOpenInPlayground}
          />
        ))}
        <div className="row" style={{ marginTop: 20 }}>
          <button className="btn primary" onClick={() => void mark()} disabled={marking || read.has(current.id)}>
            {marking ? <Loader2 size={14} className="spin" /> : <CircleCheck size={15} />}{' '}
            {read.has(current.id) ? 'Marked as read' : 'Mark as read'}
          </button>
          {markErr && <span className="err-text small">{markErr}</span>}
        </div>
        <div className="lesson-nav">
          <button className="btn" disabled={idx <= 0} onClick={() => idx > 0 && pick(lessons[idx - 1].id)}>
            <ArrowLeft size={14} /> {idx > 0 ? lessons[idx - 1].title : 'Previous'}
          </button>
          <button className="btn" disabled={idx >= lessons.length - 1} onClick={() => idx < lessons.length - 1 && pick(lessons[idx + 1].id)}>
            {idx < lessons.length - 1 ? lessons[idx + 1].title : 'Next'} <ArrowRight size={14} />
          </button>
        </div>
      </article>
    </div>
  )
}
