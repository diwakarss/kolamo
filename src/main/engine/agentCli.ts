import type { Engine, EngineHealth, EngineImage } from './types'
import { run } from './proc'
import { resolveClaudeBin } from './resolve'

// Drives the user's Claude subscription by shelling out to the `claude` CLI in print
// mode: `claude -p`, with the whole prompt piped on stdin (no arg-length/escaping limits).

/** The stream-json user message that carries images and text (Claude Code accepts it on stdin with --input-format stream-json). */
export function streamJsonUserMessage(prompt: string, images: EngineImage[]): string {
  const content = [
    ...images.map((i) => ({ type: 'image', source: { type: 'base64', media_type: i.mediaType, data: i.base64 } })),
    { type: 'text', text: prompt }
  ]
  return JSON.stringify({ type: 'user', message: { role: 'user', content } }) + '\n'
}

/** Pulls the final answer out of `--output-format stream-json` output (one JSON object per line). */
export function resultFromStreamJson(out: string): string {
  let result: string | null = null
  for (const line of out.split('\n')) {
    const t = line.trim()
    if (!t.startsWith('{')) continue
    try {
      const o = JSON.parse(t) as { type?: string; is_error?: boolean; result?: unknown }
      if (o.type === 'result') {
        if (o.is_error) throw new Error(typeof o.result === 'string' && o.result ? o.result : 'Claude Code reported an error')
        result = typeof o.result === 'string' ? o.result : ''
      }
    } catch (e) {
      if (e instanceof SyntaxError) continue
      throw e
    }
  }
  if (result === null) throw new Error('Claude Code returned no result')
  return result.trim()
}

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
  },
  /**
   * Images work through `claude -p --input-format stream-json`: the user turn is an SDK message whose content holds
   * base64 image blocks. Verified against Claude Code 2.1.x (a red 32x32 PNG was described as "Red"). Built-in tools are
   * switched off (`--tools ""`) so the model cannot touch files, and nothing is saved to disk.
   */
  async completeWithImages(system, user, images, timeoutMs = 180_000) {
    const bin = resolveClaudeBin()
    if (!bin) throw new Error('Claude Code CLI not found — install it and sign in')
    const prompt = system ? `${system}\n\n${user}` : user
    const out = await run(bin, ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--tools', '', '--no-session-persistence'], streamJsonUserMessage(prompt, images), timeoutMs)
    return resultFromStreamJson(out)
  },
  async supportsImages() {
    return resolveClaudeBin() !== null
  }
}
