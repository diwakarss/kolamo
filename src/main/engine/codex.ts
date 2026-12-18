import { spawn as nodeSpawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import type { Engine, EngineHealth } from './types'

// Drives the user's ChatGPT subscription through OpenAI's Codex CLI, run non-interactively:
// `codex exec --json -` with the whole prompt on stdin. Sign-in stays in the CLI (`codex login`);
// the app never reads or stores its credentials.
//
// The model must not be able to touch the learner's computer. Defence in depth:
//   read-only sandbox, shell tool disabled, web search off, approvals "never", an empty throwaway
//   working directory, no session files (--ephemeral), the user's config and exec rules ignored.

const IS_WIN = process.platform === 'win32'
const NAMES = IS_WIN ? ['codex.exe', 'codex.cmd', 'codex'] : ['codex']
const PROBE_DIRS: string[] = IS_WIN
  ? [join(homedir(), 'AppData', 'Roaming', 'npm'), join(homedir(), '.local', 'bin'), 'C:\\Program Files\\nodejs']
  : ['/opt/homebrew/bin', '/usr/local/bin', join(homedir(), '.local', 'bin'), join(homedir(), '.npm-global', 'bin')]

export function resolveCodexBin(): string | null {
  if ((process.env['SSG_DEV_FAKE_MISSING'] ?? '').includes('codex')) return null
  const env = process.env['SSG_CODEX_BIN']
  if (env && existsSync(env)) return env
  const dirs = [...(process.env['PATH'] ?? '').split(delimiter), ...PROBE_DIRS]
  for (const dir of dirs) {
    if (!dir) continue
    for (const f of NAMES) if (existsSync(join(dir, f))) return join(dir, f)
  }
  return null
}

/** The arguments of one sandboxed, read-only, single-prompt run. The prompt itself goes over stdin (`-`). */
export function codexExecArgs(cwd: string): string[] {
  return [
    'exec', '--json', '--ephemeral', '--skip-git-repo-check', '--ignore-user-config', '--ignore-rules',
    '-s', 'read-only',
    '-c', 'approval_policy="never"',
    '-c', 'web_search="disabled"',
    '--disable', 'shell_tool',
    '-C', cwd,
    '-'
  ]
}

const SIGN_IN_AGAIN = 'ChatGPT sign-in has expired or is missing: run `codex login` in a terminal, then try again'

/** Pulls the final answer out of `codex exec --json` output (one JSON object per line). */
export function resultFromCodexJson(out: string): string {
  let text: string | null = null
  let failure: string | null = null
  for (const line of out.split('\n')) {
    const t = line.trim()
    if (!t.startsWith('{')) continue
    let o: { type?: string; item?: { type?: string; text?: unknown }; error?: { message?: unknown }; message?: unknown }
    try {
      o = JSON.parse(t)
    } catch {
      continue
    }
    if (o.type === 'item.completed' && o.item?.type === 'agent_message' && typeof o.item.text === 'string') text = o.item.text
    // `error` events alone are not fatal (the CLI emits "Reconnecting..." while it retries); turn.failed is.
    if (o.type === 'turn.failed') failure = typeof o.error?.message === 'string' ? o.error.message : 'Codex reported an error'
  }
  if (failure !== null) throw new Error(describeCodexFailure(failure))
  if (text === null) throw new Error('Codex returned no answer')
  return text.trim()
}

/** Plain-language version of a Codex failure message. */
export function describeCodexFailure(raw: string): string {
  const m = raw.toLowerCase()
  if (/sign in again|log out and sign in|not logged in|refresh token|unauthorized|401|authentication/.test(m)) return SIGN_IN_AGAIN
  if (/usage limit|rate limit|quota|too many requests|429/.test(m)) return 'Your ChatGPT plan has hit its usage limit for now: wait for it to reset, or switch engine in Settings'
  return `Codex failed: ${raw.slice(0, 300)}`
}

type SpawnFn = (bin: string, args: string[], opts: { cwd: string; shell: boolean }) => ChildProcessWithoutNullStreams

export interface CodexDeps {
  spawn: SpawnFn
  resolveBin: () => string | null
  makeWorkDir: () => string
  removeWorkDir: (dir: string) => void
  /** Stops the child and its descendants (a Windows .cmd shim runs through cmd.exe). */
  kill: (child: ChildProcessWithoutNullStreams) => void
}

const defaultDeps: CodexDeps = {
  spawn: (bin, args, { cwd, shell }) =>
    nodeSpawn(bin, args, { stdio: ['pipe', 'pipe', 'pipe'], cwd, env: { ...process.env, SSG_APP_CALL: '1' }, windowsHide: true, shell }),
  resolveBin: resolveCodexBin,
  makeWorkDir: () => mkdtempSync(join(tmpdir(), 'kolamo-codex-')),
  removeWorkDir: (d) => rmSync(d, { recursive: true, force: true }),
  kill: (child) => {
    if (IS_WIN && child.pid) {
      try {
        nodeSpawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }).on('error', () => undefined)
      } catch {
        /* fall through to kill() */
      }
    }
    child.kill('SIGKILL')
  }
}

export interface CodexRunOptions {
  timeoutMs: number
  /** Called with each complete stdout line as it arrives (JSONL events). */
  onLine?: (line: string) => void
  signal?: AbortSignal
}

/** Runs a binary with stdin, resolving stdout and stderr; rejects on timeout, abort, spawn failure. Exit code is returned, not thrown. */
function runProcess(deps: CodexDeps, bin: string, args: string[], stdin: string | null, cwd: string, o: CodexRunOptions): Promise<{ code: number | null; out: string; err: string }> {
  return new Promise((resolve, reject) => {
    let child: ChildProcessWithoutNullStreams
    try {
      // Windows npm shims (.cmd/.bat) cannot be spawned directly; every argument is a fixed literal or an app-made temp path.
      child = deps.spawn(bin, args, { cwd, shell: IS_WIN && /\.(cmd|bat)$/i.test(bin) })
    } catch (e) {
      reject(e)
      return
    }
    let out = ''
    let err = ''
    let pending = ''
    let done = false
    const finish = (fn: () => void): void => {
      if (done) return
      done = true
      clearTimeout(timer)
      o.signal?.removeEventListener('abort', onAbort)
      fn()
    }
    const timer = setTimeout(() => {
      finish(() => reject(new Error(`engine timed out after ${Math.round(o.timeoutMs / 1000)}s`)))
      deps.kill(child)
    }, o.timeoutMs)
    const onAbort = (): void => {
      finish(() => reject(new Error('cancelled')))
      deps.kill(child)
    }
    if (o.signal?.aborted) onAbort()
    else o.signal?.addEventListener('abort', onAbort, { once: true })
    child.stdout.on('data', (d) => {
      const s = String(d)
      out += s
      if (!o.onLine) return
      pending += s
      let i: number
      while ((i = pending.indexOf('\n')) >= 0) {
        const line = pending.slice(0, i).trim()
        pending = pending.slice(i + 1)
        if (line) o.onLine(line)
      }
    })
    child.stderr.on('data', (d) => (err += String(d)))
    child.on('error', (e) => finish(() => reject(e)))
    child.on('close', (code) => {
      if (o.onLine && pending.trim()) o.onLine(pending.trim())
      finish(() => resolve({ code, out, err }))
    })
    child.stdin.on('error', () => undefined)
    if (stdin !== null) child.stdin.write(stdin)
    child.stdin.end()
  })
}

const NOT_INSTALLED = 'Codex CLI is not installed. Install it with `npm install -g @openai/codex`, then run `codex login` and choose "Sign in with ChatGPT"'
const NOT_SIGNED_IN = 'Codex CLI is installed but you are not signed in. Run `codex login` in a terminal and choose "Sign in with ChatGPT", then check again'

export interface CodexEngine extends Engine {
  /** Like Engine.complete, plus an abort signal (kills the child) and a callback for each streamed JSONL event line. */
  complete(system: string, user: string, timeoutMs?: number, signal?: AbortSignal, onLine?: (line: string) => void): Promise<string>
}

export function createCodexEngine(deps: CodexDeps = defaultDeps): CodexEngine {
  return {
    id: 'agent-cli:codex',
    label: 'ChatGPT (your subscription, via Codex CLI)',
    async health(): Promise<EngineHealth> {
      const bin = deps.resolveBin()
      if (!bin) return { available: false, detail: NOT_INSTALLED }
      const cwd = tmpdir()
      let version: string
      try {
        const v = await runProcess(deps, bin, ['--version'], null, cwd, { timeoutMs: 8000 })
        if (v.code !== 0) throw new Error('bad exit')
        version = v.out.trim().split('\n')[0] ?? 'Codex'
      } catch {
        return { available: false, detail: 'Codex CLI was found but did not run: reinstall it with `npm install -g @openai/codex`' }
      }
      try {
        const s = await runProcess(deps, bin, ['login', 'status'], null, cwd, { timeoutMs: 8000 })
        if (s.code !== 0 || /not logged in/i.test(s.out + s.err)) return { available: false, detail: NOT_SIGNED_IN }
      } catch {
        return { available: false, detail: NOT_SIGNED_IN }
      }
      return { available: true, detail: `Ready: signed in with ChatGPT (${version})` }
    },
    async complete(system, user, timeoutMs = 120_000, signal, onLine) {
      const bin = deps.resolveBin()
      if (!bin) throw new Error(NOT_INSTALLED)
      const prompt = system ? `${system}\n\n${user}` : user
      const dir = deps.makeWorkDir()
      try {
        const r = await runProcess(deps, bin, codexExecArgs(dir), prompt, dir, { timeoutMs, signal, onLine })
        if (r.code !== 0) {
          // A turn.failed event carries the real reason; fall back to stderr, then the exit code.
          try {
            resultFromCodexJson(r.out)
          } catch (e) {
            if (e instanceof Error && !/no answer/.test(e.message)) throw e
          }
          const detail = r.err.trim().split('\n').filter((l) => !/^\s*\d{4}-\d\d-\d\dT/.test(l)).join(' ').trim()
          throw new Error(detail ? describeCodexFailure(detail) : `Codex exited with code ${r.code}`)
        }
        return resultFromCodexJson(r.out)
      } finally {
        deps.removeWorkDir(dir)
      }
    }
  }
}

export const codexEngine = createCodexEngine()
