// Web Worker that hosts Pyodide (CPython compiled to WebAssembly) for the code instrument. Fully offline: the runtime is
// loaded from this app's own origin (`<app>/pyodide/`, copied from node_modules/pyodide at build time; see build/pyodideAssets.ts).
// micropip and every network package install are never used. One warm worker serves consecutive runs; the host terminates
// and recreates it after a timeout or a crash.
import { PY_HARNESS } from '../../../../../shared/codeHarness'
import type { PyIn, PyOut } from './protocol'

interface WorkerScope { postMessage(m: unknown): void; onmessage: ((e: MessageEvent<PyIn>) => unknown) | null }
const ctx = self as unknown as WorkerScope
const send = (m: PyOut): void => ctx.postMessage(m)
let runCase: ((json: string) => string) | null = null

async function init(base: string): Promise<void> {
  const t0 = performance.now()
  send({ t: 'progress', stage: 'Loading the Python runtime', frac: 0.05 })
  const mod = (await import(/* @vite-ignore */ base + 'pyodide.mjs')) as { loadPyodide(o: Record<string, unknown>): Promise<PyodideLike> }
  send({ t: 'progress', stage: 'Starting Python', frac: 0.2 })
  const pyodide = await mod.loadPyodide({ indexURL: base, lockFileURL: base + 'pyodide-lock.json', packageCacheDir: base, stdout: () => undefined, stderr: () => undefined })
  send({ t: 'progress', stage: 'Preparing the test runner', frac: 0.9 })
  // Offline guard: no package can be installed and nothing is fetched after start-up.
  pyodide.runPython(PY_HARNESS)
  const fn = pyodide.globals.get('__payirchi_run')
  runCase = (json: string) => String(fn(json))
  send({ t: 'ready', ms: Math.round(performance.now() - t0) })
}

interface PyodideLike {
  runPython(code: string): unknown
  globals: { get(name: string): (a: string) => unknown }
}

ctx.onmessage = (ev) => {
  const m = ev.data
  if (m.t === 'init') {
    init(m.base).catch((e) => send({ t: 'fatal', message: e instanceof Error ? e.message : String(e) }))
    return
  }
  if (m.t === 'run') {
    const r = m.request
    if (!runCase) return send({ t: 'result', id: m.id, nonce: m.nonce, run: { stdout: '', stderr: '', error: 'Python is not ready yet.' } })
    const started = Date.now()
    try {
      const out = JSON.parse(runCase(JSON.stringify({ source: r.source, entry: r.entry, args: r.args, stdin: r.stdin, maxOut: 20000 }))) as { stdout: string; stderr: string; error: string | null; hasReturn: boolean; returned: unknown }
      send({ t: 'result', id: m.id, nonce: m.nonce, run: { stdout: out.stdout, stderr: out.stderr, ...(out.error ? { error: out.error } : {}), hasReturn: out.hasReturn, returned: out.returned, ms: Date.now() - started } })
    } catch (e) {
      send({ t: 'result', id: m.id, nonce: m.nonce, run: { stdout: '', stderr: '', error: `Python stopped: ${e instanceof Error ? e.message : String(e)}`, ms: Date.now() - started } })
    }
  }
}
