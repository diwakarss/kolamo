import { useEffect, useState } from 'react'
import type { InstrumentInfo } from '../../../shared/pack'

let cached: Promise<InstrumentInfo[]> | null = null

/** The native instruments this build offers (main `catalog()`), loaded once. */
export function loadCatalog(): Promise<InstrumentInfo[]> {
  cached ??= window.study.instrumentCatalog().catch((e) => {
    cached = null
    throw e
  })
  return cached
}

export function useCatalog(): { catalog: InstrumentInfo[]; loading: boolean; error: string | null } {
  const [state, setState] = useState<{ catalog: InstrumentInfo[]; loading: boolean; error: string | null }>({ catalog: [], loading: true, error: null })
  useEffect(() => {
    let alive = true
    loadCatalog().then(
      (c) => alive && setState({ catalog: c, loading: false, error: null }),
      (e) => alive && setState({ catalog: [], loading: false, error: e instanceof Error ? e.message : String(e) })
    )
    return () => {
      alive = false
    }
  }, [])
  return state
}
