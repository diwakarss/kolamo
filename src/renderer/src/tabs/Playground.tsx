import { useEffect, useRef, useState } from 'react'
import {
  Check,
  ChevronDown,
  ChevronRight,
  FilePlus2,
  Loader2,
  Pencil,
  Play,
  Presentation,
  Save,
  Table2,
  Trash2,
  X
} from 'lucide-react'
import type { SavedQuery } from '../../../shared/ipc'
import { QueryEditor, type QueryEditorHandle } from '../components/QueryEditor'
import { ResultGrid } from '../components/ResultGrid'
import { errMsg, storeGet, storeSet } from '../lib/format'
import type { WorkProps } from '../lib/nav'
import { PRACTICE_TABLES } from '../lib/schema'
import { useRunner } from '../lib/useRunner'

const DRAFT_KEY = 'ssg.playground.sql'
const DEFAULT_SQL = 'SELECT * FROM Customers'

export function Playground(
  props: WorkProps & {
    seed: { sql: string; nonce: number } | null
    presenting: boolean
    onPresenting: (p: boolean) => void
  }
): JSX.Element {
  const { active, dialect, onCtx, seed, presenting, onPresenting } = props
  const [sqlText, setSql] = useState<string>(() => storeGet(DRAFT_KEY) ?? DEFAULT_SQL)
  const runner = useRunner()
  const editor = useRef<QueryEditorHandle>(null)
  const [saved, setSaved] = useState<SavedQuery[] | null>(null)
  const [savedErr, setSavedErr] = useState<string | null>(null)
  const [currentId, setCurrentId] = useState<string | undefined>()
  const [saving, setSaving] = useState(false) // name field open
  const [name, setName] = useState('')
  const [renameId, setRenameId] = useState<string | null>(null)
  const [renameVal, setRenameVal] = useState('')
  const [deleteId, setDeleteId] = useState<string | null>(null)
  const [openTables, setOpenTables] = useState<Set<string>>(new Set())
  const [lastRunSql, setLastRunSql] = useState<string>('')

  useEffect(() => {
    let alive = true
    window.ssg
      .savedQueries()
      .then((q) => alive && setSaved(q))
      .catch((e) => alive && setSavedErr(errMsg(e)))
    return () => {
      alive = false
    }
  }, [])

  useEffect(() => {
    if (seed) {
      setSql(seed.sql)
      setCurrentId(undefined)
      runner.clear()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seed?.nonce])

  useEffect(() => storeSet(DRAFT_KEY, sqlText), [sqlText])
  useEffect(() => {
    if (active) onCtx({ sql: lastRunSql || sqlText, error: runner.lastError })
  }, [active, sqlText, lastRunSql, runner.lastError, onCtx])

  const run = (text: string): void => {
    setLastRunSql(text)
    void runner.run(text)
  }

  const guard = async (fn: () => Promise<SavedQuery[]>): Promise<boolean> => {
    setSavedErr(null)
    try {
      setSaved(await fn())
      return true
    } catch (e) {
      setSavedErr(errMsg(e))
      return false
    }
  }

  const save = async (): Promise<void> => {
    const n = name.trim()
    if (!n) return
    setSavedErr(null)
    try {
      const list = await window.ssg.saveQuery({ id: currentId, name: n, sql: sqlText })
      setSaved(list)
      if (!currentId) setCurrentId(list.find((q) => q.name === n && q.sql === sqlText)?.id)
      setSaving(false)
      setName('')
    } catch (e) {
      setSavedErr(errMsg(e))
    }
  }

  const sortedSaved = [...(saved ?? [])].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  const current = saved?.find((q) => q.id === currentId)

  const toggleTable = (t: string): void =>
    setOpenTables((s) => {
      const n = new Set(s)
      if (n.has(t)) n.delete(t)
      else n.add(t)
      return n
    })

  return (
    <div className="split">
      <aside className="split-side" aria-label="Schema and saved queries">
        <div className="side-title">Practice schema</div>
        {PRACTICE_TABLES.map((t) => {
          const open = openTables.has(t.name)
          return (
            <div key={t.name}>
              <div className="tbl-row">
                <button
                  className="list-btn"
                  onClick={() => toggleTable(t.name)}
                  aria-expanded={open}
                  title={`Show columns of ${t.name}`}
                >
                  {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                  <Table2 size={14} />
                  <span className="grow tbl-name">{t.name}</span>
                </button>
                <button
                  className="icon-btn"
                  title={`Query ${t.name}`}
                  aria-label={`Put SELECT * FROM ${t.name} in the editor`}
                  onClick={() => {
                    setSql(`SELECT * FROM ${t.name}`)
                    setCurrentId(undefined)
                  }}
                >
                  <Play size={13} />
                </button>
              </div>
              {open && (
                <ul className="col-list">
                  {t.columns.map((c) => (
                    <li key={c.name} title={c.note}>
                      <span className="col-name">{c.name}</span>
                      <span className="col-type">
                        {c.type}
                        {c.note ? ` · ${c.note.split(' ')[0]}` : ''}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )
        })}

        <div className="side-title">
          Saved queries
          <button
            className="icon-btn"
            title="New empty query"
            aria-label="New empty query"
            onClick={() => {
              setSql('')
              setCurrentId(undefined)
              runner.clear()
            }}
          >
            <FilePlus2 size={14} />
          </button>
        </div>
        {savedErr && <div className="banner err">{savedErr}</div>}
        {!saved && !savedErr && (
          <div className="state-row">
            <Loader2 size={14} className="spin" /> Loading…
          </div>
        )}
        {saved && sortedSaved.length === 0 && <div className="hint-text" style={{ padding: '0 4px' }}>Nothing saved yet.</div>}
        {sortedSaved.map((q) => (
          <div className="saved-item" key={q.id}>
            {renameId === q.id ? (
              <>
                <input
                  className="input"
                  value={renameVal}
                  autoFocus
                  aria-label="New name"
                  onChange={(e) => setRenameVal(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') setRenameId(null)
                    if (e.key === 'Enter' && renameVal.trim())
                      void guard(() => window.ssg.saveQuery({ id: q.id, name: renameVal.trim(), sql: q.sql })).then(() => setRenameId(null))
                  }}
                />
                <button
                  className="icon-btn"
                  aria-label="Confirm rename"
                  disabled={!renameVal.trim()}
                  onClick={() =>
                    void guard(() => window.ssg.saveQuery({ id: q.id, name: renameVal.trim(), sql: q.sql })).then(() => setRenameId(null))
                  }
                >
                  <Check size={14} />
                </button>
                <button className="icon-btn" aria-label="Cancel rename" onClick={() => setRenameId(null)}>
                  <X size={14} />
                </button>
              </>
            ) : deleteId === q.id ? (
              <>
                <span className="small grow" style={{ padding: '0 6px' }}>
                  Delete “{q.name}”?
                </span>
                <button
                  className="btn danger sm"
                  onClick={() =>
                    void guard(() => window.ssg.deleteQuery(q.id)).then(() => {
                      setDeleteId(null)
                      if (currentId === q.id) setCurrentId(undefined)
                    })
                  }
                >
                  Delete
                </button>
                <button className="icon-btn" aria-label="Cancel delete" onClick={() => setDeleteId(null)}>
                  <X size={14} />
                </button>
              </>
            ) : (
              <>
                <button
                  className={'list-btn' + (q.id === currentId ? ' active' : '')}
                  title={q.sql}
                  onClick={() => {
                    setSql(q.sql)
                    setCurrentId(q.id)
                    runner.clear()
                  }}
                >
                  <span className="grow">{q.name}</span>
                </button>
                <button
                  className="icon-btn"
                  aria-label={`Rename ${q.name}`}
                  title="Rename"
                  onClick={() => {
                    setRenameId(q.id)
                    setRenameVal(q.name)
                  }}
                >
                  <Pencil size={13} />
                </button>
                <button className="icon-btn" aria-label={`Delete ${q.name}`} title="Delete" onClick={() => setDeleteId(q.id)}>
                  <Trash2 size={13} />
                </button>
              </>
            )}
          </div>
        ))}
      </aside>

      <section className="split-main" aria-label="Query playground">
        <QueryEditor
          ref={editor}
          value={sqlText}
          onChange={setSql}
          onRun={run}
          dialect={dialect}
          minHeight={presenting ? '220px' : '170px'}
          maxHeight="50vh"
          label="Playground SQL editor"
          placeholder="Write a query…"
        />
        <div className="toolbar">
          <button className="btn primary" onClick={() => run(editor.current?.runnable() ?? sqlText)} disabled={runner.busy || !sqlText.trim()}>
            {runner.busy ? <Loader2 size={14} className="spin" /> : <Play size={14} />} Run
          </button>
          <span className="hint-text">
            <kbd>Ctrl</kbd>/<kbd>⌘</kbd>+<kbd>Enter</kbd> runs the selection, or everything if nothing is selected
          </span>
          <span className="grow" />
          {saving ? (
            <form
              className="row"
              onSubmit={(e) => {
                e.preventDefault()
                void save()
              }}
            >
              <input
                className="input"
                value={name}
                autoFocus
                placeholder="Query name"
                aria-label="Query name"
                onChange={(e) => setName(e.target.value)}
                onKeyDown={(e) => e.key === 'Escape' && setSaving(false)}
              />
              <button className="btn primary sm" type="submit" disabled={!name.trim()}>
                Save
              </button>
              <button className="btn ghost sm" type="button" onClick={() => setSaving(false)}>
                Cancel
              </button>
            </form>
          ) : (
            <button
              className="btn"
              disabled={!sqlText.trim()}
              onClick={() => {
                setName(current?.name ?? '')
                setSaving(true)
              }}
              title={current ? `Update “${current.name}”` : 'Save as a new query'}
            >
              <Save size={14} /> {current ? 'Update saved' : 'Save'}
            </button>
          )}
          {!presenting && (
            <button className="btn" onClick={() => onPresenting(true)} title="Bigger fonts, no surrounding chrome">
              <Presentation size={14} /> Presentation mode
            </button>
          )}
          <button className="btn present-exit" onClick={() => onPresenting(false)}>
            <X size={14} /> Exit presentation (Esc)
          </button>
        </div>
        <ResultGrid
          results={runner.results}
          busy={runner.busy}
          failure={runner.failure}
          tall
          emptyHint="Results appear here."
        />
      </section>
    </div>
  )
}
