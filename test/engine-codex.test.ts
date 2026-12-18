import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'
import { codexExecArgs, createCodexEngine, describeCodexFailure, resultFromCodexJson, type CodexDeps } from '../src/main/engine/codex'
import { ALL_ENGINES } from '../src/main/engine/registry'

interface Script {
  stdout?: string[]
  stderr?: string
  code?: number
  hang?: boolean
  spawnError?: Error
}

/** A fake child process: replays a script when stdin ends, or hangs until killed. */
function fakeDeps(scripts: Record<string, Script>, bin: string | null = 'codex') {
  const calls: { args: string[]; cwd: string; stdin: string }[] = []
  const killed: number[] = []
  const removed: string[] = []
  const deps: CodexDeps = {
    resolveBin: () => bin,
    makeWorkDir: () => 'WORK',
    removeWorkDir: (d) => void removed.push(d),
    kill: (c) => {
      killed.push(1)
      ;(c as unknown as EventEmitter).emit('close', null)
    },
    spawn: (_bin, args, opts) => {
      const key = args[0] === 'exec' ? 'exec' : args.join(' ')
      const script = scripts[key] ?? { code: 0 }
      const child = new EventEmitter() as unknown as ReturnType<CodexDeps['spawn']>
      const stdin = new PassThrough()
      const rec = { args, cwd: opts.cwd, stdin: '' }
      calls.push(rec)
      stdin.on('data', (d) => (rec.stdin += String(d)))
      Object.assign(child, { stdin, stdout: new PassThrough(), stderr: new PassThrough(), pid: 1, kill: () => true })
      if (script.spawnError) {
        queueMicrotask(() => (child as unknown as EventEmitter).emit('error', script.spawnError))
        return child
      }
      stdin.on('end', () => {
        if (script.hang) return
        setTimeout(() => {
          for (const l of script.stdout ?? []) (child.stdout as PassThrough).write(l + '\n')
          if (script.stderr) (child.stderr as PassThrough).write(script.stderr)
          setTimeout(() => (child as unknown as EventEmitter).emit('close', script.code ?? 0), 5)
        }, 5)
      })
      return child
    }
  }
  return { deps, calls, killed, removed }
}

const OK = [
  '{"type":"thread.started","thread_id":"t"}',
  '{"type":"turn.started"}',
  '{"type":"item.completed","item":{"id":"i0","type":"agent_message","text":" hello world "}}',
  '{"type":"turn.completed","usage":{}}'
]

describe('codex engine', () => {
  it('is registered as the fourth engine with a stable id', () => {
    expect(ALL_ENGINES.map((e) => e.id)).toContain('agent-cli:codex')
  })

  it('runs read-only in an empty working directory, prompt over stdin', async () => {
    const f = fakeDeps({ exec: { stdout: OK } })
    const out = await createCodexEngine(f.deps).complete('SYS', 'USER', 5000)
    expect(out).toBe('hello world')
    const call = f.calls[0]
    expect(call.stdin).toBe('SYS\n\nUSER')
    expect(call.cwd).toBe('WORK')
    expect(call.args).toEqual(codexExecArgs('WORK'))
    expect(call.args).toContain('read-only')
    expect(call.args).toContain('shell_tool')
    expect(call.args).toContain('--ephemeral')
    expect(call.args).not.toContain('--dangerously-bypass-approvals-and-sandbox')
    expect(call.args.join(' ')).not.toContain('USER') // the prompt never travels in argv
    expect(f.removed).toEqual(['WORK']) // the throwaway directory is always removed
  })

  it('streams each event line as it arrives', async () => {
    const f = fakeDeps({ exec: { stdout: OK } })
    const seen: string[] = []
    await createCodexEngine(f.deps).complete('', 'u', 5000, undefined, (l) => seen.push(l))
    expect(seen).toHaveLength(4)
    expect(JSON.parse(seen[2]).item.text).toContain('hello')
  })

  it('times out, kills the child and cleans up', async () => {
    const f = fakeDeps({ exec: { hang: true } })
    await expect(createCodexEngine(f.deps).complete('', 'u', 30)).rejects.toThrow(/timed out/)
    expect(f.killed).toHaveLength(1)
    expect(f.removed).toEqual(['WORK'])
  })

  it('cancels through an AbortSignal', async () => {
    const f = fakeDeps({ exec: { hang: true } })
    const ctrl = new AbortController()
    const p = createCodexEngine(f.deps).complete('', 'u', 5000, ctrl.signal)
    setTimeout(() => ctrl.abort(), 20)
    await expect(p).rejects.toThrow(/cancelled/)
    expect(f.killed).toHaveLength(1)
    // an already-aborted signal never even leaves the child running
    const g = fakeDeps({ exec: { hang: true } })
    const done = new AbortController()
    done.abort()
    await expect(createCodexEngine(g.deps).complete('', 'u', 5000, done.signal)).rejects.toThrow(/cancelled/)
  })

  it('reports a non-zero exit with the reason from turn.failed', async () => {
    const f = fakeDeps({ exec: { stdout: ['{"type":"turn.failed","error":{"message":"model exploded"}}'], code: 1 } })
    await expect(createCodexEngine(f.deps).complete('', 'u', 5000)).rejects.toThrow(/Codex failed: model exploded/)
  })

  it('falls back to stderr, then to the exit code', async () => {
    const a = fakeDeps({ exec: { stderr: '2026-12-18T13:06:38Z ERROR noise\nsomething broke', code: 2 } })
    await expect(createCodexEngine(a.deps).complete('', 'u', 5000)).rejects.toThrow(/something broke/)
    const b = fakeDeps({ exec: { code: 101 } })
    await expect(createCodexEngine(b.deps).complete('', 'u', 5000)).rejects.toThrow(/exited with code 101/)
  })

  it('maps an expired sign-in to plain steps', async () => {
    const f = fakeDeps({
      exec: {
        stdout: [
          '{"type":"error","message":"Your access token could not be refreshed. Please log out and sign in again."}',
          '{"type":"turn.failed","error":{"message":"Your access token could not be refreshed. Please log out and sign in again."}}'
        ],
        code: 1
      }
    })
    await expect(createCodexEngine(f.deps).complete('', 'u', 5000)).rejects.toThrow(/codex login/)
  })

  it('a non-fatal error event (reconnecting) does not fail a run that answers', () => {
    const out = ['{"type":"error","message":"Reconnecting... 1/5"}', ...OK].join('\n')
    expect(resultFromCodexJson(out)).toBe('hello world')
    expect(() => resultFromCodexJson('{"type":"turn.started"}')).toThrow(/no answer/)
  })

  it('maps usage limits', () => {
    expect(describeCodexFailure('You have hit your usage limit')).toMatch(/usage limit/)
  })

  it('not installed: health says what to install and complete refuses', async () => {
    const f = fakeDeps({}, null)
    const e = createCodexEngine(f.deps)
    const h = await e.health()
    expect(h.available).toBe(false)
    expect(h.detail).toMatch(/not installed/)
    expect(h.detail).toMatch(/npm install -g @openai\/codex/)
    await expect(e.complete('', 'u')).rejects.toThrow(/not installed/)
    expect(f.calls).toHaveLength(0)
  })

  it('installed but not signed in', async () => {
    const f = fakeDeps({ '--version': { stdout: ['codex-cli 0.145.0'] }, 'login status': { stdout: ['Not logged in'], code: 1 } })
    const h = await createCodexEngine(f.deps).health()
    expect(h.available).toBe(false)
    expect(h.detail).toMatch(/not signed in/)
    expect(h.detail).toMatch(/codex login/)
  })

  it('ready: installed and signed in', async () => {
    const f = fakeDeps({ '--version': { stdout: ['codex-cli 0.145.0'] }, 'login status': { stdout: ['Logged in using ChatGPT'] } })
    const h = await createCodexEngine(f.deps).health()
    expect(h).toEqual({ available: true, detail: expect.stringContaining('codex-cli 0.145.0') })
  })

  it('found but will not run', async () => {
    const f = fakeDeps({ '--version': { spawnError: new Error('EINVAL') } })
    const h = await createCodexEngine(f.deps).health()
    expect(h.available).toBe(false)
    expect(h.detail).toMatch(/did not run/)
  })

  it('never touches credential files', () => {
    const src = readFileSync(join(__dirname, '../src/main/engine/codex.ts'), 'utf8')
    expect(src).not.toMatch(/auth\.json|readFile|\.codex/)
  })
})
