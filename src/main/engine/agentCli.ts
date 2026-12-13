import type { Engine, EngineHealth } from './types'
import { run } from './proc'
import { resolveClaudeBin } from './resolve'

// Drives the user's Claude subscription by shelling out to the `claude` CLI in print
// mode: `claude -p`, with the whole prompt piped on stdin (no arg-length/escaping limits).

export const agentCliEngine: Engine = {
  id: 'agent-cli:claude',
  label: 'Claude Code (your subscription)',
  async health(): Promise<EngineHealth> {
    const bin = resolveClaudeBin()
    if (!bin) return { available: false, detail: 'Claude Code CLI not found — install it and sign in' }
    try {
      const v = await run(bin, ['--version'], null, 8000)
      return { available: true, detail: `Claude Code ${v.split('\n')[0]}` }
    } catch {
      return { available: false, detail: 'Claude Code CLI found but did not run — reinstall it and sign in' }
    }
  },
  async complete(system, user, timeoutMs = 120_000) {
    const bin = resolveClaudeBin()
    if (!bin) throw new Error('Claude Code CLI not found — install it and sign in')
    const prompt = system ? `${system}\n\n${user}` : user
    return run(bin, ['-p'], prompt, timeoutMs)
  }
}
