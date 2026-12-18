import type { AiStatus } from '../../shared/ipc'
import type { Engine, EngineImage } from './types'
import { agentCliEngine } from './agentCli'
import { codexEngine } from './codex'
import { anthropicApiEngine } from './apiAnthropic'
import { ollamaEngine } from './ollama'
import { getSettings, setSettings, saveApiKey } from '../services/store'
import { fakeComplete, fakeLlmEnabled } from '../study/fakeLlm'

export type { EngineImage }

export const ALL_ENGINES: Engine[] = [agentCliEngine, codexEngine, anthropicApiEngine, ollamaEngine]

export async function aiStatus(): Promise<AiStatus> {
  if (fakeLlmEnabled()) return { activeId: 'fake', engines: [{ id: 'fake', label: 'Test engine (fake)', available: true, detail: 'STUDY_FAKE_LLM=1' }] }
  const engines = await Promise.all(
    ALL_ENGINES.map(async (e) => {
      const h = await e.health()
      return { id: e.id, label: e.label, available: h.available, detail: h.detail }
    })
  )
  const stored = getSettings().activeAi
  const activeId = stored && engines.some((e) => e.id === stored && e.available) ? stored : null
  return { activeId, engines }
}

export async function aiUse(id: string): Promise<AiStatus> {
  if (!ALL_ENGINES.some((e) => e.id === id)) throw new Error(`Unknown AI engine: ${id}`)
  setSettings({ activeAi: id })
  return aiStatus()
}

export async function aiSetApiKey(provider: 'anthropic', key: string): Promise<AiStatus> {
  saveApiKey(provider, key)
  setSettings({ activeAi: anthropicApiEngine.id })
  return aiStatus()
}

/** Complete with the chosen engine (never silently falls back to a paid one); if none is chosen, the first available. */
export async function complete(system: string, user: string, timeoutMs?: number): Promise<string> {
  if (fakeLlmEnabled()) return fakeComplete(system, user)
  const stored = getSettings().activeAi
  const chosen = ALL_ENGINES.find((e) => e.id === stored)
  if (chosen) {
    const h = await chosen.health()
    if (!h.available) throw new Error(`${chosen.label} is not available: ${h.detail ?? 'unknown reason'}`)
    return chosen.complete(system, user, timeoutMs)
  }
  for (const e of ALL_ENGINES) {
    if ((await e.health()).available) return e.complete(system, user, timeoutMs)
  }
  throw new Error('No AI engine is connected')
}

/** The engine complete() would use, or null when none is connected. Never throws. */
async function activeEngine(): Promise<Engine | null> {
  const stored = getSettings().activeAi
  const chosen = ALL_ENGINES.find((e) => e.id === stored)
  if (chosen) return (await chosen.health()).available ? chosen : null
  for (const e of ALL_ENGINES) if ((await e.health()).available) return e
  return null
}

/** Can the active engine look at images right now? */
export async function supportsImages(): Promise<boolean> {
  if (fakeLlmEnabled()) return true
  try {
    const e = await activeEngine()
    return !!e?.completeWithImages && (e.supportsImages ? await e.supportsImages() : true)
  } catch {
    return false
  }
}

/** Like complete(), with images on the user turn. Throws a readable error when the engine cannot see images. */
export async function completeWithImages(system: string, user: string, images: EngineImage[], timeoutMs?: number): Promise<string> {
  if (fakeLlmEnabled()) return fakeComplete(system, `${user}\n[${images.length} image(s) attached]`)
  const e = await activeEngine()
  if (!e) throw new Error('No AI engine is connected')
  if (!e.completeWithImages) throw new Error(`${e.label} cannot look at images`)
  return e.completeWithImages(system, user, images, timeoutMs)
}
