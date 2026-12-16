// Web Worker that runs ONE JavaScript test. A fresh worker is created for every test and terminated afterwards (or on
// timeout), so no state leaks between tests and an infinite loop only costs the worker.
//
// No network: fetch, XMLHttpRequest, WebSocket, EventSource, importScripts, Worker, indexedDB, caches and sendBeacon are
// replaced with stubs that throw BEFORE the learner's code runs, and the code runs inside a Function whose parameters shadow
// the same names. The worker also has no access to window.study (workers have no window, and the bridge is never passed in).
// The app's CSP is a second layer for the document, but a bundled worker loaded from file: does not inherit it, so the stubs
// are the mechanism we rely on and test (see test/instrument-code-browser).
import type { WorkerRequest, WorkerRun } from './protocol'

interface WorkerScope { postMessage(m: unknown): void; onmessage: ((e: MessageEvent<WorkerRequest>) => unknown) | null; navigator: Navigator }
const ctx = self as unknown as WorkerScope
const send = ctx.postMessage.bind(ctx)
const MAX_OUT = 20_000

function show(v: unknown, depth = 0): string {
  if (typeof v === 'string') return v
  if (v === undefined) return 'undefined'
  if (typeof v === 'function') return `[Function${v.name ? ': ' + v.name : ''}]`
  if (typeof v === 'bigint') return `${v}n`
  if (v instanceof Error) return `${v.name}: ${v.message}`
  if (typeof v === 'object' && v !== null && depth === 0) {
    try {
      const seen = new WeakSet<object>()
      return JSON.stringify(
        v,
        (_k, x) => {
          if (typeof x === 'bigint') return `${x}n`
          if (x instanceof Map) return { Map: [...x.entries()] }
          if (x instanceof Set) return { Set: [...x.values()] }
          if (typeof x === 'object' && x !== null) {
            if (seen.has(x)) return '[Circular]'
            seen.add(x)
          }
          if (typeof x === 'function') return `[Function]`
          if (x === undefined) return null
          return x
        },
        undefined
      )
    } catch {
      return String(v)
    }
  }
  return String(v)
}

/** Make any returned value JSON-comparable (Map, Set, typed arrays, undefined, functions, dates). */
function toJson(v: unknown, depth = 0): unknown {
  if (v === undefined || v === null) return null
  if (depth > 40) return '<too deeply nested>'
  const t = typeof v
  if (t === 'number' || t === 'boolean' || t === 'string') return v
  if (t === 'bigint') return Number(v)
  if (t === 'function') return `[Function${(v as Function).name ? ': ' + (v as Function).name : ''}]`
  if (t === 'symbol') return String(v)
  if (Array.isArray(v)) return v.map((x) => toJson(x, depth + 1))
  if (v instanceof Set) return [...v].map((x) => toJson(x, depth + 1)).sort((a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1))
  if (v instanceof Map) return Object.fromEntries([...v.entries()].map(([k, x]) => [String(k), toJson(x, depth + 1)]))
  if (ArrayBuffer.isView(v) && !(v instanceof DataView)) return Array.from(v as unknown as ArrayLike<number>)
  if (v instanceof Date) return v.toISOString()
  if (v instanceof Error) return `${v.name}: ${v.message}`
  const o: Record<string, unknown> = {}
  for (const k of Object.keys(v as object)) o[k] = toJson((v as Record<string, unknown>)[k], depth + 1)
  return o
}

function lineOf(e: unknown): number | null {
  const stack = e instanceof Error ? e.stack ?? '' : ''
  // code built with new Function starts at line 4 of the generated function (two header lines and "use strict")
  const m = /<anonymous>:(\d+):\d+/.exec(stack)
  return m ? Math.max(1, Number(m[1]) - 3) : null
}

function describe(e: unknown): string {
  if (e instanceof Error) {
    const line = lineOf(e)
    return `${e.name}: ${e.message}${line ? ` (line ${line})` : ''}`
  }
  return `Error: ${show(e)}`
}

const BLOCKED = ['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'importScripts', 'Worker', 'SharedWorker', 'indexedDB', 'caches', 'BroadcastChannel', 'WebTransport', 'postMessage', 'close']

function lockDown(): void {
  const stub = (name: string) => function (): never {
    throw new Error(`${name} is not available: code exercises run offline`)
  }
  for (const name of BLOCKED) {
    try {
      Object.defineProperty(ctx, name, { value: stub(name), writable: false, configurable: false })
    } catch {
      /* already locked */
    }
  }
  try {
    Object.defineProperty(ctx.navigator, 'sendBeacon', { value: stub('sendBeacon'), configurable: false })
  } catch {
    /* ignore */
  }
}

ctx.onmessage = async (ev) => {
  const req = ev.data
  const started = Date.now()
  const stdout: string[] = []
  const stderr: string[] = []
  let size = 0
  const push = (list: string[], parts: unknown[]): void => {
    const line = parts.map((p) => show(p)).join(' ')
    size += line.length + 1
    if (size <= MAX_OUT) list.push(line)
    else if (size - line.length - 1 <= MAX_OUT) list.push('… output cut: too long')
  }
  const fakeConsole = {
    log: (...a: unknown[]) => push(stdout, a),
    info: (...a: unknown[]) => push(stdout, a),
    debug: (...a: unknown[]) => push(stdout, a),
    warn: (...a: unknown[]) => push(stderr, a),
    error: (...a: unknown[]) => push(stderr, a),
    table: (...a: unknown[]) => push(stdout, a),
    assert: (c: unknown, ...a: unknown[]) => { if (!c) push(stderr, ['Assertion failed:', ...a]) },
    group: () => undefined,
    groupEnd: () => undefined,
    time: () => undefined,
    timeEnd: () => undefined,
    clear: () => undefined,
    trace: () => undefined,
    dir: (...a: unknown[]) => push(stdout, a)
  }
  const lines = req.stdin.replace(/\r\n?/g, '\n').split('\n')
  if (lines.length && lines[lines.length - 1] === '') lines.pop()
  let cursor = 0
  const readLine = (): string | null => (cursor < lines.length ? lines[cursor++] : null)
  const readAll = (): string => req.stdin
  const done = (run: WorkerRun): void => send({ nonce: req.nonce, run: { ...run, ms: Date.now() - started } })
  lockDown()
  try {
    const entry = req.entry
    const body = `"use strict";\n${req.source}\n;return ${entry ? `(typeof ${entry} === "function" ? ${entry} : undefined)` : 'undefined'}`
    const shadow = ['console', 'readLine', 'readAll', 'input', 'stdin', 'fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'importScripts', 'Worker', 'self', 'globalThis', 'postMessage', 'indexedDB', 'caches']
    // eslint-disable-next-line @typescript-eslint/no-implied-eval
    const factory = new Function(...shadow, body)
    const blocked = (n: string) => function (): never { throw new Error(`${n} is not available: code exercises run offline`) }
    const values = [fakeConsole, readLine, readAll, readLine, req.stdin, blocked('fetch'), blocked('XMLHttpRequest'), blocked('WebSocket'), blocked('EventSource'), blocked('importScripts'), blocked('Worker'), undefined, undefined, blocked('postMessage'), undefined, undefined]
    const fn = factory(...values)
    if (entry) {
      if (typeof fn !== 'function') return done({ stdout: '', stderr: '', error: `Your code must define a function called ${entry}(...).` })
      const value = await Promise.resolve(fn(...(req.args ?? [])))
      return done({ stdout: stdout.join('\n'), stderr: stderr.join('\n'), hasReturn: true, returned: value === undefined ? undefined : toJson(value) })
    }
    done({ stdout: stdout.join('\n'), stderr: stderr.join('\n') })
  } catch (e) {
    done({ stdout: stdout.join('\n'), stderr: stderr.join('\n'), error: describe(e) })
  }
}
