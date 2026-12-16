import type { AiStatus } from '../../shared/ipc'
import type { Engine } from './types'
import { agentCliEngine } from './agentCli'
import { anthropicApiEngine } from './apiAnthropic'
import { ollamaEngine } from './ollama'
import { getSettings, setSettings, saveApiKey } from '../services/store'
import { fakeComplete, fakeLlmEnabled } from '../study/fakeLlm'

export const ALL_ENGINES: Engine[] = [agentCliEngine, anthropicApiEngine, ollamaEngine]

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
