import { useCallback, useEffect, useState } from 'react'
import type { PackBrief, PackOutline } from '../../../../shared/pack'
import { emptyBrief } from './common'

const KEY = 'studio:draft'

/** Everything the wizard needs to resume after the person navigates away. */
export interface StudioDraft {
  /** 0 brief, 1 outline, 2 generate, 3 review */
  step: number
  brief: PackBrief
  outline: PackOutline | null
  /** Bumped whenever a new outline replaces the old one, so the editor re-initialises. */
  outlineVer: number
  /** JSON of the brief the current outline was drafted from. */
  outlineSig: string | null
  outlineJobId: string | null
  generateJobId: string | null
  packId: string | null
}

export const freshDraft = (): StudioDraft => ({ step: 0, brief: emptyBrief(), outline: null, outlineVer: 0, outlineSig: null, outlineJobId: null, generateJobId: null, packId: null })

function load(): StudioDraft {
  try {
    const raw = sessionStorage.getItem(KEY)
    if (raw) {
      const d = JSON.parse(raw) as Partial<StudioDraft>
      return { ...freshDraft(), ...d, brief: { ...emptyBrief(), ...(d.brief ?? {}) } }
    }
  } catch {
    /* storage unavailable or corrupt: start fresh */
  }
  return freshDraft()
}

export function clearDraft(): void {
  try {
    sessionStorage.removeItem(KEY)
  } catch {
    /* ignore */
  }
}

export function useDraft(): [StudioDraft, (p: Partial<StudioDraft>) => void, () => void] {
  const [d, setD] = useState<StudioDraft>(load)
  useEffect(() => {
    try {
      sessionStorage.setItem(KEY, JSON.stringify(d))
    } catch {
      /* ignore */
    }
  }, [d])
  const patch = useCallback((p: Partial<StudioDraft>) => setD((prev) => ({ ...prev, ...p })), [])
  const reset = useCallback(() => {
    clearDraft()
    setD(freshDraft())
  }, [])
  return [d, patch, reset]
}
