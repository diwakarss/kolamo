// Execution engine of the code instrument (renderer only). JavaScript: a fresh Web Worker per test. Python: one warm Pyodide
// worker, recreated after a timeout or a crash. Both are killed with Worker.terminate(), so an infinite loop cannot hang the UI.
// The learner's code never runs in the main process and has no access to window.study.
import type { ValidationIssue } from '../../../../../shared/pack'
import { judgeRun, solutionIssues, timeLimitOf, usesEntry, type CodeLanguage, type CodeTest, type CodeTestResult, type RawRun } from '../../../../../shared/code'
import type { CodeConfig } from '../../../../../shared/instruments'
import type { PyIn, PyOut, WorkerRequest, WorkerRun } from './protocol'

export interface RunRequest { language: CodeLanguage; source: string; entry?: string; args?: unknown[]; stdin?: string }
export interface RunOutcome extends RawRun { ms: number }

const newNonce = (): string => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('')
const timeoutMessage = (limitMs: number): string => `Time limit exceeded: the code ran for more than ${limitMs >= 1000 ? `${Math.round(limitMs / 100) / 10} s` : `${limitMs} ms`}. Look for a loop that never ends.`

const toOutcome = (r: WorkerRun, extra?: Partial<RawRun>): RunOutcome => ({
  stdout: r.stdout,
  stderr: r.stderr,
  ...(r.error ? { error: r.error } : {}),
  ...(r.hasReturn ? { returned: r.returned } : {}),
  ms: r.ms ?? 0,
  ...extra
})

// ───────────────────────── JavaScript ─────────────────────────

function runJs(req: RunRequest, limitMs: number): Promise<RunOutcome> {
  return new Promise((resolve) => {
    const started = performance.now()
    let w: Worker
    try {
      w = new Worker(new URL('./jsWorker.ts', import.meta.url), { type: 'module' })
    } catch (e) {
      return resolve({ stdout: '', error: `Could not start the JavaScript runner: ${e instanceof Error ? e.message : String(e)}`, ms: 0 })
    }
    const nonce = newNonce()
    let settled = false
    const finish = (o: RunOutcome): void => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      w.terminate()
      resolve(o)
    }
    const timer = setTimeout(() => finish({ stdout: '', error: timeoutMessage(limitMs), timedOut: true, ms: Math.round(performance.now() - started) }), limitMs)
    w.onmessage = (e: MessageEvent<{ nonce?: string; run?: WorkerRun }>) => {
      if (e.data?.nonce !== nonce || !e.data.run) return // anything the learner's code posts is ignored
      finish(toOutcome(e.data.run))
    }
    w.onerror = (e) => {
      e.preventDefault()
      finish({ stdout: '', error: e.message ? `Error: ${e.message}` : 'The JavaScript runner stopped unexpectedly.', ms: Math.round(performance.now() - started) })
    }
    const msg: WorkerRequest = { nonce, source: req.source, entry: req.entry ?? null, args: req.args ?? [], stdin: req.stdin ?? '' }
    w.postMessage(msg)
  })
}

// ───────────────────────── Python ─────────────────────────

export interface PythonStatus {
  state: 'idle' | 'loading' | 'ready' | 'error'
  stage: string
  /** 0..1 */
  progress: number
  /** Milliseconds the last cold start took (null until one finished). */
  coldMs: number | null
  error: string | null
}

type Listener = () => void

class PythonHost {
  private worker: Worker | null = null
  private starting: Promise<void> | null = null
  private nextId = 1
  private listeners = new Set<Listener>()
  private snapshot: PythonStatus = { state: 'idle', stage: '', progress: 0, coldMs: null, error: null }

  subscribe = (l: Listener): (() => void) => {
    this.listeners.add(l)
    return () => this.listeners.delete(l)
  }
  getSnapshot = (): PythonStatus => this.snapshot
  private set(p: Partial<PythonStatus>): void {
    this.snapshot = { ...this.snapshot, ...p }
    for (const l of this.listeners) l()
  }

  /** Start Python if it is not running. Resolves when ready; rejects with a readable message. */
  ensure(): Promise<void> {
    if (this.starting) return this.starting
    this.set({ state: 'loading', stage: 'Loading the Python runtime', progress: 0.02, error: null })
    const p = new Promise<void>((resolve, reject) => {
      let w: Worker
      try {
        w = new Worker(new URL('./pyWorker.ts', import.meta.url), { type: 'module' })
      } catch (e) {
        return reject(e instanceof Error ? e : new Error(String(e)))
      }
      this.worker = w
      w.onmessage = (e: MessageEvent<PyOut>) => {
        const m = e.data
        if (m.t === 'progress') this.set({ stage: m.stage, progress: m.frac })
        else if (m.t === 'ready') {
          this.set({ state: 'ready', stage: 'Ready', progress: 1, coldMs: m.ms })
          resolve()
        } else if (m.t === 'fatal') reject(new Error(m.message))
      }
      w.onerror = (e) => {
        e.preventDefault()
        reject(new Error(e.message || 'The Python worker could not start'))
      }
      const base = new URL('pyodide/', document.baseURI).href
      w.postMessage({ t: 'init', base } satisfies PyIn)
    })
    this.starting = p
    p.catch((e: Error) => {
      this.kill()
      this.set({ state: 'error', error: e.message })
    })
    return p
  }

  /** Terminate the worker (after a timeout or crash) so the next run starts a fresh one. */
  kill(): void {
    this.worker?.terminate()
    this.worker = null
    this.starting = null
    if (this.snapshot.state !== 'error') this.set({ state: 'idle', stage: '', progress: 0 })
  }

  async run(req: RunRequest, limitMs: number): Promise<RunOutcome> {
    try {
      await this.ensure()
    } catch (e) {
      return { stdout: '', error: `Python could not start: ${e instanceof Error ? e.message : String(e)}`, ms: 0 }
    }
    const w = this.worker
    if (!w) return { stdout: '', error: 'Python is not running.', ms: 0 }
    return new Promise<RunOutcome>((resolve) => {
      const started = performance.now()
      const id = this.nextId++
      const nonce = newNonce()
      let settled = false
      const finish = (o: RunOutcome, kill: boolean): void => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        w.removeEventListener('message', onMsg)
        w.removeEventListener('error', onErr)
        if (kill) this.kill()
        resolve(o)
      }
      const timer = setTimeout(() => finish({ stdout: '', error: timeoutMessage(limitMs), timedOut: true, ms: Math.round(performance.now() - started) }, true), limitMs)
      const onMsg = (e: MessageEvent<PyOut>): void => {
        const m = e.data
        if (m?.t === 'result' && m.id === id && m.nonce === nonce) finish(toOutcome(m.run), false)
      }
      const onErr = (): void => finish({ stdout: '', error: 'The Python engine stopped unexpectedly. It will restart on the next run.', ms: Math.round(performance.now() - started) }, true)
      w.addEventListener('message', onMsg)
      w.addEventListener('error', onErr)
      const request: WorkerRequest = { nonce, source: req.source, entry: req.entry ?? null, args: req.args ?? [], stdin: req.stdin ?? '' }
      w.postMessage({ t: 'run', id, nonce, request } satisfies PyIn)
    })
  }
}

export const python = new PythonHost()

// ───────────────────────── running tests ─────────────────────────

/** Run the code once (no test): the Run box of a lesson snippet. */
export function runOnce(req: RunRequest, limitMs = 5000): Promise<RunOutcome> {
  return req.language === 'python' ? python.run(req, limitMs) : runJs(req, limitMs)
}

export interface TestLog { name: string; hidden: boolean; stdout: string; stderr: string; error?: string; ms: number }
export interface TestReport {
  results: CodeTestResult[]
  logs: TestLog[]
  timeouts: number
}

const MAX_TIMEOUTS = 2

/**
 * Run `tests` against `source`, one after the other. A timeout kills the worker; after two timeouts the rest are not run
 * (they count as failed), and a syntax error is reported once for every test instead of being run again.
 */
export async function runTests(cfg: Pick<CodeConfig, 'language' | 'entry' | 'timeLimitMs'>, source: string, tests: CodeTest[], onProgress?: (done: number, total: number, result: CodeTestResult, log: TestLog) => void): Promise<TestReport> {
  const limit = timeLimitOf(cfg)
  const report: TestReport = { results: [], logs: [], timeouts: 0 }
  let stop: string | null = null
  let i = 0
  for (const t of tests) {
    let o: RunOutcome
    if (stop) o = { stdout: '', error: stop, ms: 0 }
    else {
      o = await runOnce({ language: cfg.language, source, entry: usesEntry(cfg) ? cfg.entry : undefined, args: t.args, stdin: t.stdin }, limit)
      if (o.timedOut) report.timeouts++
      if (/^SyntaxError|^IndentationError|^TabError/.test(o.error ?? '')) stop = o.error ?? null
      else if (report.timeouts >= MAX_TIMEOUTS) stop = 'Not run: the code already ran out of time on two tests.'
    }
    const r = judgeRun(cfg, t, o)
    const log: TestLog = { name: t.name, hidden: !!t.hidden, stdout: o.stdout, stderr: o.stderr ?? '', ...(o.error ? { error: o.error } : {}), ms: o.ms }
    report.results.push(r)
    report.logs.push(log)
    onProgress?.(++i, tests.length, r, log)
  }
  return report
}

/**
 * "Run solution against tests": the check the editor must pass before an item is valid. Errors for every failing test;
 * a warning when the starter already passes everything (nothing for the learner to do).
 */
export async function checkSolution(cfg: CodeConfig, where = 'config'): Promise<ValidationIssue[]> {
  const sol = await runTests(cfg, cfg.solution, cfg.tests)
  const issues = solutionIssues(cfg, sol.results, where)
  if (issues.length === 0 && cfg.starter.trim()) {
    const st = await runTests(cfg, cfg.starter, cfg.tests)
    if (st.results.every((r) => r.pass)) issues.push({ severity: 'warning', where, message: 'The starter code already passes every test: remove the answer from it so there is something to do.' })
  }
  return issues
}
