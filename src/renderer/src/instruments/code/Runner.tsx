import { Check, ChevronRight, CircleDashed, Eye, Lightbulb, Loader2, Lock, Play, RotateCcw, Send, Terminal, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { CodeConfig } from '../../../../shared/instruments'
import { describeCall, describeExpected, timeLimitOf, validateCodeConfig, visibleTests, type CodeTest, type CodeTestResult } from '../../../../shared/code'
import { Button, CodeBlock, Kbd, Modal } from '../../ui'
import type { RunnerProps } from '../registry'
import { CodeEditor } from './CodeEditor'
import { runTests, python, type TestLog } from './engine'
import { PythonStatus, usePythonStatus } from './PythonStatus'
import './code.css'

type Status = 'idle' | 'running' | 'pass' | 'fail'
interface Row { status: Status; result?: CodeTestResult }
interface Draft { source: string }

const isDraft = (v: unknown): v is Draft => !!v && typeof v === 'object' && typeof (v as Draft).source === 'string'

/** The coding environment: editor, Run (visible tests), Submit (all tests), tests, console, hint, reset, draft autosave. */
export function CodeRunner({ pack, item, config, disabled, onSubmit }: RunnerProps<CodeConfig>): JSX.Element {
  const checked = useMemo(() => validateCodeConfig(config, item.id), [config, item.id])
  const cfg = checked.ok
  if (!cfg) return <div className="in-embed is-error" role="alert">This code item is not set up correctly: {checked.issues.find((i) => i.severity === 'error')?.message}</div>
  return <Env key={item.id} packId={pack.manifest.id} itemId={item.id} cfg={cfg} disabled={disabled} onSubmit={onSubmit} />
}

function Env({ packId, itemId, cfg, disabled, onSubmit }: { packId: string; itemId: string; cfg: CodeConfig; disabled: boolean; onSubmit: RunnerProps['onSubmit'] }): JSX.Element {
  const [source, setSource] = useState(cfg.starter)
  const [restored, setRestored] = useState(false)
  const [rows, setRows] = useState<Record<string, Row>>({})
  const [logs, setLogs] = useState<TestLog[]>([])
  const [busy, setBusy] = useState<null | 'run' | 'submit'>(null)
  const [attempted, setAttempted] = useState(false)
  const [showSolution, setShowSolution] = useState(false)
  const [open, setOpen] = useState<Set<string>>(new Set())
  const [hinted, setHinted] = useState<string | null>(null)
  const [confirmReset, setConfirmReset] = useState(false)
  const [note, setNote] = useState('')
  const dirty = useRef(false)
  const py = usePythonStatus()
  const visible = useMemo(() => visibleTests(cfg), [cfg])
  const limit = timeLimitOf(cfg)

  // Python is loaded only when a Python item is opened (never at app start).
  useEffect(() => {
    if (cfg.language === 'python') void python.ensure().catch(() => undefined)
  }, [cfg.language])

  // restore the draft
  useEffect(() => {
    let live = true
    window.study.getItemScratch(packId, itemId).then(
      (s) => {
        if (live && !dirty.current && isDraft(s) && s.source !== cfg.starter) {
          setSource(s.source)
          setRestored(true)
        }
      },
      () => undefined
    )
    return () => {
      live = false
    }
  }, [packId, itemId, cfg.starter])

  // autosave the draft (debounced; flushed when the runner goes away)
  const pending = useRef<string | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const flush = useCallback(() => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
    if (pending.current === null) return
    const s = pending.current
    pending.current = null
    void window.study.saveItemScratch(packId, itemId, { source: s }).catch(() => undefined)
  }, [packId, itemId])
  useEffect(() => flush, [flush])
  const edit = (v: string): void => {
    dirty.current = true
    setSource(v)
    pending.current = v
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(flush, 500)
  }

  const frozen = disabled || busy !== null

  const exec = async (mode: 'run' | 'submit'): Promise<void> => {
    if (frozen) return
    const tests = mode === 'run' ? visible : cfg.tests
    if (tests.length === 0) return
    flush()
    setBusy(mode)
    setNote('')
    setHinted(null)
    setRows((r) => {
      const next = { ...r }
      for (const t of tests) next[t.name] = { status: 'running' }
      return next
    })
    try {
      const rep = await runTests(cfg, source, tests, (_d, _n, res) => setRows((r) => ({ ...r, [res.name]: { status: res.pass ? 'pass' : 'fail', result: res } })))
      setLogs(rep.logs)
      setAttempted(true)
      const failed = rep.results.filter((r) => !r.pass).length
      if (mode === 'run') {
        setNote(failed === 0 ? `All ${tests.length} visible test${tests.length === 1 ? ' passes' : 's pass'}.${cfg.tests.some((t) => t.hidden) ? ' Submit to check the hidden tests too.' : ' Submit when you are happy with it.'}` : `${tests.length - failed} of ${tests.length} visible test${tests.length === 1 ? '' : 's'} pass${tests.length === 1 ? 'es' : ''}.`)
      } else {
        // submit always sends every test; the framework grades it and shows the result
        onSubmit({ source, results: rep.results })
      }
    } finally {
      setBusy(null)
    }
  }
  const execRef = useRef(exec)
  execRef.current = exec

  const firstFail = visible.find((t) => rows[t.name]?.status === 'fail')
  const hint = (): void => {
    if (!firstFail) return
    setHinted(firstFail.name)
    setOpen((o) => new Set(o).add(firstFail.name))
    requestAnimationFrame(() => document.getElementById(rowId(firstFail.name))?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }))
  }
  const toggle = (name: string): void => setOpen((o) => { const n = new Set(o); if (n.has(name)) n.delete(name); else n.add(name); return n })
  const reset = (): void => {
    setConfirmReset(false)
    dirty.current = true
    setSource(cfg.starter)
    setRestored(false)
    pending.current = null
    void window.study.saveItemScratch(packId, itemId, null).catch(() => undefined)
    setRows({})
    setLogs([])
    setNote('')
    setHinted(null)
  }

  const errors = [...new Set(logs.filter((l) => l.error).map((l) => l.error as string))]
  const printed = logs.filter((l) => !l.hidden && (l.stdout || l.stderr))
  const lang = cfg.language === 'python' ? 'Python' : 'JavaScript'
  const statusText = busy === 'run' ? 'Running tests…' : busy === 'submit' ? 'Running every test…' : py.state === 'loading' && cfg.language === 'python' ? 'Waiting for Python to load…' : note

  return (
    <div className="in-code">
      <div className="in-code-bar">
        <span className="in-code-lang" title={`${lang} ${cfg.language === 'python' ? 'runs in the app, offline' : 'runs in a sandboxed worker, offline'}`}>{lang}</span>
        <div className="in-code-actions">
          <Button variant="secondary" size="sm" icon={busy === 'run' ? <Loader2 size={14} className="ui-spin" /> : <Play size={14} />} disabled={frozen || visible.length === 0} onClick={() => void exec('run')} aria-keyshortcuts="Control+Enter">
            Run <Kbd keys="Ctrl Enter" />
          </Button>
          <Button variant="primary" size="sm" icon={busy === 'submit' ? <Loader2 size={14} className="ui-spin" /> : <Send size={14} />} disabled={frozen} onClick={() => void exec('submit')} aria-keyshortcuts="Control+Shift+Enter">
            Submit <Kbd keys="Ctrl Shift Enter" />
          </Button>
        </div>
        <div className="in-code-tools">
          <Button variant="ghost" size="sm" icon={<Lightbulb size={14} />} disabled={frozen || !firstFail} onClick={hint} title={firstFail ? 'Show the input and expected result of the first failing test' : 'Run the tests first; a hint appears when one fails'}>Hint</Button>
          <Button variant="ghost" size="sm" icon={<RotateCcw size={14} />} disabled={frozen || source === cfg.starter} onClick={() => setConfirmReset(true)}>Reset</Button>
        </div>
      </div>

      <CodeEditor value={source} onChange={edit} language={cfg.language} readOnly={disabled} onRun={() => void execRef.current('run')} onSubmit={() => void execRef.current('submit')} label={`${lang} code`} minHeight="220px" maxHeight="520px" />
      <div className="in-code-foot">
        <span>{restored ? 'Draft restored. ' : ''}Tab indents; press Esc then Tab to leave the editor.</span>
        <span className="in-code-limit">Time limit {limit / 1000} s per test</span>
      </div>

      {cfg.language === 'python' && <PythonStatus />}

      <section className="in-code-panel" aria-label="Tests">
        <header className="in-code-panel-head">
          <h3>Tests</h3>
          <span className="in-code-status" role="status" aria-live="polite">{statusText}</span>
        </header>
        <ul className="in-code-tests">
          {cfg.tests.map((t) => (
            <TestRow key={t.name} cfg={cfg} test={t} row={rows[t.name]} open={open.has(t.name)} hinted={hinted === t.name} onToggle={() => toggle(t.name)} />
          ))}
        </ul>
      </section>

      <section className="in-code-panel" aria-label="Console">
        <header className="in-code-panel-head"><h3><Terminal size={13} /> Console</h3></header>
        <div className="in-code-console" tabIndex={0}>
          {errors.map((e) => <pre key={e} className="in-code-err">{e}</pre>)}
          {printed.map((l) => (
            <div key={l.name} className="in-code-out">
              {(printed.length > 1 || errors.length > 0) && <div className="in-code-out-name">{l.name}</div>}
              {l.stdout && <pre>{l.stdout}</pre>}
              {l.stderr && <pre className="is-stderr">{l.stderr}</pre>}
            </div>
          ))}
          {errors.length === 0 && printed.length === 0 && <p className="in-code-empty">{attempted ? 'Nothing was printed.' : cfg.language === 'python' ? 'What your code prints appears here. Try print(...) while you work.' : 'What your code logs appears here. Try console.log(...) while you work.'}</p>}
        </div>
      </section>

      {attempted && (
        <div className="in-code-sol">
          <Button variant="ghost" size="sm" icon={<Eye size={14} />} onClick={() => setShowSolution((s) => !s)} aria-expanded={showSolution}>{showSolution ? 'Hide solution' : 'Show solution'}</Button>
          {showSolution && <CodeBlock code={cfg.solution} language={`${cfg.language} · reference solution`} maxHeight={320} />}
        </div>
      )}

      <Modal open={confirmReset} onClose={() => setConfirmReset(false)} title="Reset to the starter code?" description="Your current code in this editor will be replaced." size="sm" footer={<><Button variant="ghost" onClick={() => setConfirmReset(false)}>Keep my code</Button><Button variant="danger" onClick={reset}>Reset</Button></>}>
        <p className="t-small t-muted">The reference solution is not affected.</p>
      </Modal>
    </div>
  )
}

const rowId = (name: string): string => `in-code-t-${name.replace(/[^\w-]+/g, '_')}`

function TestRow({ cfg, test, row, open, hinted, onToggle }: { cfg: CodeConfig; test: CodeTest; row?: Row; open: boolean; hinted: boolean; onToggle: () => void }): JSX.Element {
  const st: Status = row?.status ?? 'idle'
  const hidden = !!test.hidden
  const res = row?.result
  const icon = st === 'running' ? <Loader2 size={15} className="ui-spin" /> : st === 'pass' ? <Check size={15} /> : st === 'fail' ? <X size={15} /> : hidden ? <Lock size={13} /> : <CircleDashed size={15} />
  const label = st === 'pass' ? 'passed' : st === 'fail' ? 'failed' : st === 'running' ? 'running' : 'not run'
  const short = !hidden && st === 'fail' && res ? (res.error ? res.error.split('\n')[0] : `got ${res.got ?? ''}`) : ''
  return (
    <li id={rowId(test.name)} className={`in-code-test is-${st}${hinted ? ' is-hinted' : ''}`}>
      {hidden ? (
        <div className="in-code-test-head is-static">
          <span className="in-code-test-icon" aria-hidden="true">{icon}</span>
          <span className="in-code-test-name">{test.name}</span>
          <span className="in-code-test-tag">hidden</span>
          <span className="sr-only">{label}</span>
          <span className="in-code-test-state">{st === 'idle' ? 'Checked on submit' : st === 'running' ? 'Running…' : st === 'pass' ? 'Passed' : 'Failed'}</span>
        </div>
      ) : (
        <>
          <button type="button" className="in-code-test-head" onClick={onToggle} aria-expanded={open}>
            <span className="in-code-test-icon" aria-hidden="true">{icon}</span>
            <span className="in-code-test-name">{test.name}</span>
            <span className="sr-only">{label}</span>
            {short && !open && <span className="in-code-test-short">{short}</span>}
            <ChevronRight size={14} className="in-code-test-chev" aria-hidden="true" />
          </button>
          {open && (
            <dl className="in-code-test-body">
              <dt>Input</dt><dd><code>{describeCall(cfg, test)}</code></dd>
              <dt>Expected</dt><dd><code>{describeExpected(cfg, test) || '(nothing)'}</code></dd>
              {res && !res.error && <><dt>You got</dt><dd><code>{res.got !== undefined && res.got !== '' ? res.got : '(nothing)'}</code></dd></>}
              {res?.error && <><dt>Problem</dt><dd><code className="is-danger">{res.error}</code></dd></>}
            </dl>
          )}
        </>
      )}
    </li>
  )
}
