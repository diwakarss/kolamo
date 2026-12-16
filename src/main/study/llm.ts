// OWNER: AI. Single seam for every AI feature so tests can inject a fake engine.
import { aiStatus, complete, completeWithImages as engineImages, supportsImages as engineSupportsImages } from '../engine/registry'
import type { EngineImage } from '../engine/types'

export type { EngineImage }

export interface Llm {
  available(): Promise<boolean>
  /** timeoutMs defaults to GRADE_TIMEOUT_MS. */
  complete(system: string, user: string, timeoutMs?: number): Promise<string>
  /** Optional. True when the active engine can look at images (completeWithImages will not throw for that reason). */
  supportsImages?(): Promise<boolean>
  /** Optional. Like complete, with images on the user turn. */
  completeWithImages?(system: string, user: string, images: EngineImage[], timeoutMs?: number): Promise<string>
}

/** Grading, interview and tutor calls. */
export const GRADE_TIMEOUT_MS = 180_000
/** Pack Studio generation calls (a lesson batch or item batch can take a minute or two through the CLI). */
export const GENERATE_TIMEOUT_MS = 600_000

const real: Llm = {
  async available() {
    try {
      const s = await aiStatus()
      return !!s.activeId && s.engines.some((e) => e.id === s.activeId && e.available)
    } catch {
      return false
    }
  },
  complete: (system, user, timeoutMs = GRADE_TIMEOUT_MS) => complete(system, user, timeoutMs),
  supportsImages: () => engineSupportsImages(),
  completeWithImages: (system, user, images, timeoutMs = GRADE_TIMEOUT_MS) => engineImages(system, user, images, timeoutMs)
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
