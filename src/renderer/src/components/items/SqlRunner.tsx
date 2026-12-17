import { Lightbulb, Play } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { Dialect } from '../../../../shared/ipc'
import type { AnswerPayload, GradeOutcome, SqlItem } from '../../../../shared/pack'
import { errMsg } from '../../lib/format'
import { readDraft, writeDraft } from '../../lib/place'
import { useRunner } from '../../lib/useRunner'
import { Button, CodeBlock, Kbd, MarkdownView } from '../../ui'
import { QueryEditor, type QueryEditorHandle } from '../QueryEditor'
import { ResultGrid } from '../ResultGrid'
import { ScoreRing } from './shared'

export function SqlRunner({ item, draftKey, submit }: { item: SqlItem; draftKey: string; submit: (p: AnswerPayload) => Promise<GradeOutcome> }): JSX.Element {
  const [sql, setSqlState] = useState(() => readDraft(draftKey))
  const setSql = (v: string): void => { setSqlState(v); writeDraft(draftKey, v) }
  const [dialect, setDialect] = useState<Dialect>('pglite')
  const [hint, setHint] = useState(false)
  const [outcome, setOutcome] = useState<GradeOutcome | null>(null)
  const [attempted, setAttempted] = useState(false)
  const [showSolution, setShowSolution] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const runner = useRunner()
  const editor = useRef<QueryEditorHandle>(null)

  useEffect(() => {
    window.ssg.dbStatus().then((s) => setDialect(s.active)).catch(() => undefined)
  }, [])

  const run = (text: string): void => {
    void runner.run(text)
  }
  const check = async (): Promise<void> => {
    if (!sql.trim() || busy) return
    setBusy(true)
    setErr(null)
    try {
      setOutcome(await submit({ type: 'sql', sql }))
      setAttempted(true)
    } catch (e) {
      setErr(errMsg(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="ir-sql">
      <div className="ir-prompt"><MarkdownView source={item.promptMd} /></div>
      <div className="ir-sql-tools">
        <Button size="sm" variant="ghost" icon={<Lightbulb size={14} />} onClick={() => setHint((h) => !h)} aria-expanded={hint}>{hint ? 'Hide hint' : 'Show hint'}</Button>
        <span className="t-xs t-muted">Engine: {dialect === 'mssql' ? 'SQL Server' : 'PostgreSQL practice engine'}</span>
      </div>
      {hint && <div className="ir-hint" role="note"><Lightbulb size={15} /> {item.hint}</div>}
      <QueryEditor ref={editor} value={sql} onChange={setSql} onRun={run} dialect={dialect} minHeight="140px" maxHeight="320px" label="Your SQL" placeholder="Write your query here" />
      <div className="ir-submit-row">
        <Button icon={<Play size={14} />} loading={runner.busy} disabled={!sql.trim()} onClick={() => run(editor.current?.runnable() ?? sql)}>Run <Kbd keys="Ctrl Enter" /></Button>
        <Button variant="primary" loading={busy} disabled={!sql.trim()} onClick={() => void check()}>Check answer</Button>
      </div>
      <ResultGrid results={runner.results} busy={runner.busy} failure={runner.failure} emptyHint="Run your query to see its rows. Check answer compares your result with the expected one." />
      {outcome && (
        <div className={`ir-result-card is-${outcome.pass ? 'ok' : 'danger'}`} role="status">
          <ScoreRing score={outcome.score} size={56} stroke={5} />
          <div className="u-grow">
            <strong>{outcome.pass ? 'Correct' : 'Not quite'}</strong>
            <MarkdownView source={outcome.feedbackMd} />
            {!outcome.feedbackMd.includes(item.explainMd.trim().slice(0, 40)) && item.explainMd && <MarkdownView source={item.explainMd} />}
          </div>
        </div>
      )}
      {attempted && (
        <div className="ir-solution">
          <Button size="sm" variant="secondary" onClick={() => setShowSolution((s) => !s)}>{showSolution ? 'Hide solution' : 'Show solution'}</Button>
          {showSolution && (
            <div className="ir-solution-body">
              <CodeBlock code={item.solution.pglite} language="sql" title="PostgreSQL (practice engine)" />
              <CodeBlock code={item.solution.mssql} language="sql" title="SQL Server (T-SQL)" />
            </div>
          )}
        </div>
      )}
      {err && <div className="ir-error" role="alert">{err}</div>}
    </div>
  )
}
