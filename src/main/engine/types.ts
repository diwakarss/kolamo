// Minimal engine interface behind the three AI adapters (Claude Code CLI, Anthropic API, Ollama).

export interface EngineHealth {
  available: boolean
  detail?: string
}

export interface Engine {
  readonly id: string
  readonly label: string
  /** Never throws: "not installed / not running / no key" is reported as available:false. */
  health(): Promise<EngineHealth>
  /** One-shot completion. Throws with a readable message on failure. */
  complete(system: string, user: string, timeoutMs?: number): Promise<string>
}
