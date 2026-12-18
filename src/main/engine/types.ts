// Minimal engine interface behind the AI adapters (Claude Code CLI, Codex CLI, Anthropic API, Ollama).

export interface EngineHealth {
  available: boolean
  detail?: string
}

export interface EngineImage {
  /** image/png, image/jpeg or image/webp */
  mediaType: string
  base64: string
}

export interface Engine {
  readonly id: string
  readonly label: string
  /** Never throws: "not installed / not running / no key" is reported as available:false. */
  health(): Promise<EngineHealth>
  /** One-shot completion. Throws with a readable message on failure. */
  complete(system: string, user: string, timeoutMs?: number): Promise<string>
  /** Optional: like complete, with images attached to the user turn. Absent = the engine cannot see images. */
  completeWithImages?(system: string, user: string, images: EngineImage[], timeoutMs?: number): Promise<string>
  /** Optional: whether completeWithImages will work right now (a vision model is installed, a key is saved ...). Never throws. */
  supportsImages?(): Promise<boolean>
}
