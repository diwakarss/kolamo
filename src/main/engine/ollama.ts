import { totalmem } from 'node:os'
import type { Engine, EngineHealth } from './types'
import { getSettings } from '../services/store'

// Local, free path: Ollama on localhost.
const BASE = 'http://127.0.0.1:11434'

function recommendedModel(): string {
  const gb = totalmem() / 1073741824
  if (gb >= 30) return 'gpt-oss:20b'
  if (gb >= 16) return 'qwen3:8b'
  return 'llama3.2:3b'
}

function model(): string {
  return getSettings().localModel ?? recommendedModel()
}

async function listModels(): Promise<string[] | null> {
  try {
    const res = await fetch(`${BASE}/api/tags`, { signal: AbortSignal.timeout(2500) })
    if (!res.ok) return null
    const json = (await res.json()) as { models?: { name: string }[] }
    return (json.models ?? []).map((m) => m.name)
  } catch {
    return null
  }
}

export const ollamaEngine: Engine = {
  id: 'local:ollama',
  label: 'Local (Ollama)',
  async health(): Promise<EngineHealth> {
    const models = await listModels()
    if (!models) return { available: false, detail: 'Ollama not running' }
    const want = model()
    if (!models.some((m) => m === want || m.startsWith(want.split(':')[0])))
      return { available: false, detail: `Ollama is running but model ${want} is not installed (ollama pull ${want})` }
    return { available: true, detail: `Ollama running (${want})` }
  },
  async complete(system, user, timeoutMs = 300_000) {
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), timeoutMs)
    try {
      const res = await fetch(`${BASE}/api/chat`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          model: model(),
          messages: [...(system ? [{ role: 'system', content: system }] : []), { role: 'user', content: user }],
          stream: false,
          options: { num_ctx: 16384 }
        }),
        signal: ctrl.signal
      })
      if (!res.ok) throw new Error(`Ollama ${res.status}: ${(await res.text()).slice(0, 200)}`)
      const json = (await res.json()) as { message?: { content?: string } }
      return (json.message?.content ?? '').trim()
    } catch (e) {
      if (e instanceof TypeError) throw new Error('Ollama not running')
      throw e
    } finally {
      clearTimeout(timer)
    }
  }
}
