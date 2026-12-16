// OWNER: CORE. AppSettings persisted in settings.json. STUB: in-memory only until CORE implements it.
import type { AppSettings } from '../../shared/pack'

let current: AppSettings = { theme: 'system', dailyGoalMinutes: 30, onboarded: false, lastPackId: null, generationModel: null }

export async function getSettings(): Promise<AppSettings> {
  return { ...current }
}
export async function saveSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
  current = { ...current, ...patch }
  return { ...current }
}
