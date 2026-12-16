// OWNER: CORE. AppSettings persisted inside the existing settings.json under a `study` key.
import type { AppSettings } from '../../shared/pack'
import { getSettings as getStored, setSettings as setStored, type StoredSettings } from '../services/store'

export const DEFAULT_APP_SETTINGS: AppSettings = { theme: 'system', dailyGoalMinutes: 30, onboarded: false, lastPackId: null, generationModel: null }

function normalise(raw: unknown): AppSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<AppSettings>
  const goal = Number(r.dailyGoalMinutes)
  return {
    theme: r.theme === 'light' || r.theme === 'dark' || r.theme === 'system' ? r.theme : DEFAULT_APP_SETTINGS.theme,
    dailyGoalMinutes: Number.isFinite(goal) && goal > 0 ? Math.min(600, Math.round(goal)) : DEFAULT_APP_SETTINGS.dailyGoalMinutes,
    onboarded: r.onboarded === true,
    lastPackId: typeof r.lastPackId === 'string' && r.lastPackId ? r.lastPackId : null,
    generationModel: typeof r.generationModel === 'string' && r.generationModel.trim() ? r.generationModel.trim() : null
  }
}

/** Synchronous read. Never throws: any problem reading the file yields defaults. */
export function loadAppSettings(): AppSettings {
  try {
    return normalise((getStored() as StoredSettings & { study?: unknown }).study)
  } catch {
    return { ...DEFAULT_APP_SETTINGS }
  }
}

export async function getSettings(): Promise<AppSettings> {
  return loadAppSettings()
}

export async function saveSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
  const next = normalise({ ...loadAppSettings(), ...patch })
  setStored({ study: next } as unknown as Partial<StoredSettings>)
  return next
}
