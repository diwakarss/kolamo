import { totalmem } from 'node:os'
import type { Engine, EngineHealth, EngineImage } from './types'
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

const VISION_NAME = /llava|bakllava|vision|minicpm-v|gemma3|qwen2\.?5?-?vl|moondream|granite3\.2-vision|mistral-small3/i

/** True when the configured model accepts images: /api/show capabilities when the server reports them, else the model name. */
async function modelSeesImages(): Promise<boolean> {
  const name = model()
  try {
    const res = await fetch(`${BASE}/api/show`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: name }), signal: AbortSignal.timeout(2500) })
    if (res.ok) {
      const json = (await res.json()) as { capabilities?: string[] }
      if (Array.isArray(json.capabilities)) return json.capabilities.includes('vision')
    }
  } catch {
    /* fall through to the name check */
  }
  return VISION_NAME.test(name)
}

async function chat(system: string, user: string, images: EngineImage[] | undefined, timeoutMs: number): Promise<string> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    const res = await fetch(`${BASE}/api/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        model: model(),
        messages: [...(system ? [{ role: 'system', content: system }] : []), { role: 'user', content: user, ...(images?.length ? { images: images.map((i) => i.base64) } : {}) }],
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
  complete: (system, user, timeoutMs = 300_000) => chat(system, user, undefined, timeoutMs),
  async completeWithImages(system, user, images, timeoutMs = 300_000) {
    if (!(await modelSeesImages())) throw new Error(`The local model ${model()} does not accept images`)
    return chat(system, user, images, timeoutMs)
  },
  supportsImages: () => modelSeesImages()
}
