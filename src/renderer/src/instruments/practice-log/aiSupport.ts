import type { AiStatus } from '../../../../shared/ipc'

export interface ImageSupport {
  /** yes: the engine reads photos; maybe: depends on the model (Ollama); no: nothing connected. */
  state: 'yes' | 'maybe' | 'no'
  label: string
  /** Why the AI option is unavailable or uncertain, for the learner. */
  reason?: string
}

/** What the renderer can tell about the active engine; the main process makes the real decision when grading. */
export function imageSupport(ai: AiStatus | null | undefined): ImageSupport {
  const engine = ai ? ai.engines.find((e) => e.id === ai.activeId) ?? ai.engines.find((e) => e.available) : undefined
  if (!engine || !engine.available) return { state: 'no', label: 'No AI engine', reason: 'No AI engine is connected. Connect one in Settings to have your photo assessed.' }
  if (engine.id === 'local:ollama') return { state: 'maybe', label: engine.label, reason: 'Local models can only see photos if the model supports images. If yours does not, you will be asked to assess it yourself.' }
  return { state: 'yes', label: engine.label }
}
