import { Check, Loader2, Play, Plus, Trash2, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { CodeConfig } from '../../../../shared/instruments'
import { CODE_DEFAULT_TIME_LIMIT_MS, describeExpected, solutionIssues, usesEntry, validateCodeConfig, type CodeTest, type CodeTestResult } from '../../../../shared/code'
import { Button, Checkbox, Field, Input, Select, Textarea } from '../../ui'
import type { EditorProps } from '../registry'
import { CodeEditor } from './CodeEditor'
import { checkSolution, runTests } from './engine'
import { PythonStatus } from './PythonStatus'
import './code.css'

const STARTERS: Record<CodeConfig['language'], { starter: string; solution: string }> = {
  python: { starter: 'def add(a, b):\n    # return the sum of a and b\n    pass\n', solution: 'def add(a, b):\n    return a + b\n' },
  javascript: { starter: 'function add(a, b) {\n  // return the sum of a and b\n}\n', solution: 'function add(a, b) {\n  return a + b\n}\n' }
}

export const defaultCodeConfig = (): CodeConfig => ({
  language: 'python',
  ...STARTERS.python,
  entry: 'add',
  tests: [
    { name: 'small numbers', args: [2, 3], expected: 5 },
    { name: 'negative number', args: [-1, 1], expected: 0 },
    { name: 'large numbers', args: [1000000, 2000000], expected: 3000000, hidden: true }
  ]
})

/** A text box holding JSON. It keeps what you type while it is invalid and only passes valid values up. */
function JsonBox({ label, value, onValue, accept, rows, placeholder }: { label: string; value: unknown; onValue(v: unknown): void; accept?: (v: unknown) => string | null; rows?: number; placeholder?: string }): JSX.Element {
  const fmt = (v: unknown): string => (v === undefined ? '' : JSON.stringify(v))
  const [text, setText] = useState(fmt(value))
  const committed = useRef(fmt(value))
  const [bad, setBad] = useState<string | null>(null)
  useEffect(() => {
    if (fmt(value) !== committed.current) {
      committed.current = fmt(value)
      setText(fmt(value))
      setBad(null)
    }
  }, [value])
  const change = (t: string): void => {
    setText(t)
    try {
      const v = JSON.parse(t)
      const why = accept?.(v) ?? null
      if (why) return setBad(why)
      setBad(null)
      committed.current = JSON.stringify(v)
      onValue(v)
    } catch {
      setBad('Not valid JSON yet')
    }
  }
  return (
    <label className="in-code-ed-cell">
      <span>{label}</span>
      {rows ? <Textarea rows={rows} value={text} invalid={!!bad} placeholder={placeholder} onChange={(e) => change(e.target.value)} spellCheck={false} /> : <Input value={text} invalid={!!bad} placeholder={placeholder} onChange={(e) => change(e.target.value)} spellCheck={false} />}
      {bad && <span className="in-code-ed-cell-msg">{bad}</span>}
    </label>
  )
}

interface Check { key: string; state: 'running' | 'done'; results: CodeTestResult[]; extra: { message: string; severity: 'error' | 'warning' }[] }

/** Form for a code item: language, starter, solution, entry, tests table, time limit, and "Run solution against tests". */
export function CodeEditorForm({ config, onChange, issues }: EditorProps<CodeConfig>): JSX.Element {
  const c: CodeConfig = config && typeof config === 'object' && Array.isArray(config.tests) ? config : defaultCodeConfig()
  const entryMode = usesEntry(c)
  const set = (p: Partial<CodeConfig>): void => onChange({ ...c, ...p })
  const setTest = (i: number, p: Partial<CodeTest>): void => set({ tests: c.tests.map((t, k) => (k === i ? { ...t, ...p } : t)) })
  const [check, setCheck] = useState<Check | null>(null)
  const key = useMemo(() => JSON.stringify([c.language, c.entry, c.solution, c.starter, c.tests, c.timeLimitMs]), [c])
  const stale = !!check && check.state === 'done' && check.key !== key
  const checked = validateCodeConfig(c, 'config')

  const verify = async (): Promise<void> => {
    const v = validateCodeConfig(c, 'config')
    if (!v.ok) return setCheck({ key, state: 'done', results: [], extra: v.issues.filter((i) => i.severity === 'error').map((i) => ({ message: i.message, severity: 'error' })) })
    setCheck({ key, state: 'running', results: [], extra: [] })
    const sol = await runTests(v.ok, v.ok.solution, v.ok.tests)
    const found = await checkSolution(v.ok).catch(() => [])
    const extra = [...solutionIssues(v.ok, sol.results), ...found.filter((i) => i.severity === 'warning')].map((i) => ({ message: i.message, severity: i.severity as 'error' | 'warning' }))
    // de-duplicate (checkSolution repeats the solution failures)
    const seen = new Set<string>()
    setCheck({ key, state: 'done', results: sol.results, extra: extra.filter((e) => (seen.has(e.message) ? false : (seen.add(e.message), true))) })
  }
  const failures = check?.extra.filter((e) => e.severity === 'error') ?? []
  const allPass = !!check && check.state === 'done' && !stale && failures.length === 0 && check.results.length > 0 && check.results.every((r) => r.pass)

  return (
    <div className="in-code-ed">
      <div className="in-ed-grid">
        <Field label="Language">
          {(id) => (
            <Select id={id} value={c.language} onChange={(e) => {
              const language = e.target.value as CodeConfig['language']
              const untouched = c.starter === STARTERS[c.language].starter && c.solution === STARTERS[c.language].solution
              set({ language, ...(untouched ? STARTERS[language] : {}) })
            }}>
              <option value="python">Python</option>
              <option value="javascript">JavaScript</option>
            </Select>
          )}
        </Field>
        <Field label="Function name" optional hint="Tests call this function. Leave empty to test a program that reads input and prints.">
          {(id) => <Input id={id} value={c.entry ?? ''} placeholder="add" onChange={(e) => set({ entry: e.target.value.trim() || undefined })} spellCheck={false} />}
        </Field>
        <Field label="Time limit per test" optional hint="Milliseconds; 5000 if empty.">
          {(id) => <Input id={id} type="number" min={200} max={30000} step={100} value={c.timeLimitMs ?? ''} placeholder={String(CODE_DEFAULT_TIME_LIMIT_MS)} onChange={(e) => set({ timeLimitMs: e.target.value === '' ? undefined : Number(e.target.value) })} />}
        </Field>
      </div>

      <Field label="Starter code" hint="What the learner sees first. It must fail at least one test.">
        {() => <CodeEditor value={c.starter} onChange={(v) => set({ starter: v })} language={c.language} label="Starter code" minHeight="110px" maxHeight="280px" />}
      </Field>
      <Field label="Solution" hint="A correct answer. Shown to the learner after they try, and used to check the tests below.">
        {() => <CodeEditor value={c.solution} onChange={(v) => set({ solution: v })} language={c.language} label="Solution" minHeight="110px" maxHeight="280px" />}
      </Field>

      <div className="in-code-ed-tests" role="group" aria-label="Tests">
        <div className="t-eyebrow">Tests</div>
        {c.tests.map((t, i) => {
          const r = check?.state === 'done' && !stale ? check.results.find((x) => x.name === t.name) : undefined
          return (
            <div key={i} className={`in-code-ed-test${r ? (r.pass ? ' is-pass' : ' is-fail') : ''}`}>
              <label className="in-code-ed-cell">
                <span>Name</span>
                <Input value={t.name} onChange={(e) => setTest(i, { name: e.target.value })} />
              </label>
              {entryMode ? (
                <JsonBox label="Arguments (a JSON list)" value={t.args ?? []} placeholder="[2, 3]" accept={(v) => (Array.isArray(v) ? null : 'Use a list such as [2, 3]')} onValue={(v) => setTest(i, { args: v as unknown[] })} />
              ) : (
                <label className="in-code-ed-cell">
                  <span>Input (stdin)</span>
                  <Textarea rows={2} value={t.stdin ?? ''} onChange={(e) => setTest(i, { stdin: e.target.value })} spellCheck={false} />
                </label>
              )}
              {entryMode ? (
                <JsonBox label="Expected result (JSON)" value={t.expected} placeholder="5" onValue={(v) => setTest(i, { expected: v })} />
              ) : (
                <label className="in-code-ed-cell">
                  <span>Expected output</span>
                  <Textarea rows={2} value={typeof t.expected === 'string' ? t.expected : String(t.expected ?? '')} onChange={(e) => setTest(i, { expected: e.target.value })} spellCheck={false} />
                </label>
              )}
              <div className="in-code-ed-side">
                <Checkbox checked={!!t.hidden} onChange={(h) => setTest(i, { hidden: h || undefined })} label="Hidden" />
                <Button variant="ghost" size="sm" icon={<Trash2 size={14} />} aria-label={`Delete test ${t.name}`} onClick={() => set({ tests: c.tests.filter((_, k) => k !== i) })} />
              </div>
              {r && !r.pass && <div className="in-code-ed-got">{r.error ?? `The solution returned ${r.got ?? '(nothing)'}; expected ${describeExpected(c, t)}`}</div>}
            </div>
          )
        })}
        <div>
          <Button size="sm" icon={<Plus size={14} />} onClick={() => set({ tests: [...c.tests, entryMode ? { name: `Test ${c.tests.length + 1}`, args: [], expected: null } : { name: `Test ${c.tests.length + 1}`, stdin: '', expected: '' }] })}>Add test</Button>
        </div>
      </div>

      {c.language === 'python' && check?.state === 'running' && <PythonStatus />}
      <div className="in-code-ed-verify">
        <Button variant="secondary" icon={check?.state === 'running' ? <Loader2 size={14} className="ui-spin" /> : <Play size={14} />} disabled={check?.state === 'running' || !checked.ok} onClick={() => void verify()}>Run solution against tests</Button>
        {!check && <span className="in-code-ed-verdict is-stale">Not checked yet. A valid item has a solution that passes every test.</span>}
        {stale && <span className="in-code-ed-verdict is-stale">Changed since the last check: run it again.</span>}
        {allPass && <span className="in-code-ed-verdict is-ok"><Check size={14} /> The solution passes all {check.results.length} tests.</span>}
        {check?.state === 'done' && !stale && failures.length > 0 && <span className="in-code-ed-verdict is-bad"><X size={14} /> {failures.length === 1 ? '1 problem' : `${failures.length} problems`}: this item is not valid yet.</span>}
      </div>

      {(issues.length > 0 || (check?.state === 'done' && !stale && check.extra.length > 0)) && (
        <ul className="in-ed-issues" aria-label="Problems with this configuration">
          {issues.map((i, k) => <li key={`i${k}`} className={`is-${i.severity}`}>{i.message}</li>)}
          {check?.state === 'done' && !stale && check.extra.map((e, k) => <li key={`c${k}`} className={`is-${e.severity}`}>{e.message}</li>)}
        </ul>
      )}
    </div>
  )
}
