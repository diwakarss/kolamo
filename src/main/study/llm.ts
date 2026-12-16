// OWNER: AI. Single seam for every AI feature so tests can inject a fake engine.
import { aiStatus, complete } from '../engine/registry'

export interface Llm {
  available(): Promise<boolean>
  complete(system: string, user: string): Promise<string>
}

// Note: engine/registry.complete does not take a timeout; the engines apply their own
// defaults (Claude Code CLI: 120 s). Threading a longer timeout needs an engine-file change.
const real: Llm = {
  async available() {
    try {
      const s = await aiStatus()
      return !!s.activeId && s.engines.some((e) => e.id === s.activeId && e.available)
    } catch {
      return false
    }
  },
  complete: (system, user) => complete(system, user)
}

let override: Llm | null = null

export function getLlm(): Llm {
  return override ?? real
}

export function setLlmForTests(llm: Llm | null): void {
  override = llm
}

/** Wraps untrusted text (learner answer, fetched pages, pasted material) in labelled delimiters. */
export function untrusted(label: string, text: string): string {
  const safe = String(text ?? '').replace(/<<<|>>>/g, '< < <')
  return `<<<${label}\n${safe}\n${label} END>>>`
}
