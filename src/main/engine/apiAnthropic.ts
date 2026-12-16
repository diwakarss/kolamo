import type { Engine, EngineHealth, EngineImage } from './types'
import { getApiKey } from '../services/store'

// Direct Anthropic Messages API for users with an API key instead of a subscription.
export const ANTHROPIC_MODEL = 'claude-sonnet-5-5'

async function messages(system: string, content: string | unknown[], timeoutMs: number): Promise<string> {
  const key = getApiKey('anthropic')
  if (!key) throw new Error('No API key saved')
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({
        model: ANTHROPIC_MODEL,
        max_tokens: 4096,
        ...(system ? { system } : {}),
        messages: [{ role: 'user', content }]
      }),
      signal: ctrl.signal
    })
    if (!res.ok) throw new Error(`Anthropic API ${res.status}: ${(await res.text()).slice(0, 200)}`)
    const json = (await res.json()) as { content?: { type: string; text?: string }[] }
    return (json.content ?? [])
      .filter((b) => b.type === 'text' && b.text)
      .map((b) => b.text)
      .join('')
      .trim()
  } finally {
    clearTimeout(timer)
  }
}

/** Messages API content blocks: images first, then the text. */
export function imageContent(user: string, images: EngineImage[]): unknown[] {
  return [
    ...images.map((i) => ({ type: 'image', source: { type: 'base64', media_type: i.mediaType, data: i.base64 } })),
    { type: 'text', text: user }
  ]
}

export const anthropicApiEngine: Engine = {
  id: 'api:anthropic',
  label: 'Claude (API key)',
  async health(): Promise<EngineHealth> {
    return getApiKey('anthropic')
      ? { available: true, detail: `API key saved (${ANTHROPIC_MODEL})` }
      : { available: false, detail: 'No API key saved' }
  },
  complete: (system, user, timeoutMs = 180_000) => messages(system, user, timeoutMs),
  completeWithImages: (system, user, images, timeoutMs = 180_000) => messages(system, imageContent(user, images), timeoutMs),
  async supportsImages() {
    return !!getApiKey('anthropic')
  }
}
