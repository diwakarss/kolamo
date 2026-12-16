import { useCallback, useEffect, useRef, useState } from 'react'
import type { AppSettings, Pack, PackProgress, PackSummary, StudioJob, StudyStats } from '../../../shared/pack'
import type { AiStatus } from '../../../shared/ipc'
import { errMsg } from './format'

// ───────── invalidation bus ─────────
// Keys: 'packs' | 'pack:<id>' | 'progress:<id>' | 'stats' | 'settings' | 'jobs' | 'ai'
type Listener = (key: string) => void
const bus = new Set<Listener>()

/** Tell every mounted hook watching `key` to reload. Call after any mutation. */
export function invalidate(key: string): void {
  bus.forEach((l) => l(key))
}
/** Common case after answering / reading: library summaries, this pack's progress and the daily stats refresh. */
export function invalidateProgress(packId: string): void {
  invalidate('packs')
  invalidate(`progress:${packId}`)
  invalidate('stats')
}
/** After editing pack content (lessons, items, manifest). */
export function invalidatePack(packId: string): void {
  invalidate('packs')
  invalidate(`pack:${packId}`)
}

export interface Async<T> {
  data: T | null
  loading: boolean
  error: string | null
  reload: () => void
  /** Replace the cached value without a round trip (e.g. a mutation returned the fresh value). */
  set: (v: T) => void
}

function useAsync<T>(keys: string[], load: () => Promise<T>, enabled = true): Async<T> {
  const keySig = keys.join('|')
  const [state, setState] = useState<{ sig: string; data: T | null; loading: boolean; error: string | null }>({ sig: keySig, data: null, loading: enabled, error: null })
  const loadRef = useRef(load)
  loadRef.current = load
  const seq = useRef(0)

  const run = useCallback(() => {
    const my = ++seq.current
    setState((s) => ({ ...s, loading: true, error: null }))
    loadRef.current().then(
      (data) => seq.current === my && setState({ sig: keySig, data, loading: false, error: null }),
      (e) => seq.current === my && setState((s) => ({ ...s, loading: false, error: errMsg(e) }))
    )
  }, [keySig])

  useEffect(() => {
    if (!enabled) {
      setState({ sig: keySig, data: null, loading: false, error: null })
      return
    }
    setState({ sig: keySig, data: null, loading: true, error: null })
    run()
    const listener: Listener = (k) => {
      if (keySig.split('|').includes(k)) run()
    }
    bus.add(listener)
    return () => {
      bus.delete(listener)
      seq.current++
    }
  }, [keySig, enabled, run])

  const set = useCallback((v: T) => setState({ sig: keySig, data: v, loading: false, error: null }), [keySig])
  // While the key has just changed (new pack id) never expose the previous key's data.
  const stale = state.sig !== keySig
  return { data: stale ? null : state.data, loading: stale ? enabled : state.loading, error: stale ? null : state.error, reload: run, set }
}

export const usePacks = (): Async<PackSummary[]> => useAsync(['packs'], () => window.study.listPacks())
export const usePack = (packId: string | undefined): Async<Pack> =>
  useAsync([`pack:${packId}`], () => window.study.getPack(packId as string), !!packId)
export const useProgress = (packId: string | undefined): Async<PackProgress> =>
  useAsync([`progress:${packId}`], () => window.study.getProgress(packId as string), !!packId)
export const useStats = (): Async<StudyStats> => useAsync(['stats'], () => window.study.stats())
export const useSettings = (): Async<AppSettings> => useAsync(['settings'], () => window.study.getSettings())
export const useAiStatus = (): Async<AiStatus> => useAsync(['ai'], () => window.ssg.aiStatus())

/** Persist a settings patch and refresh every settings consumer. */
export async function saveSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
  const s = await window.study.saveSettings(patch)
  invalidate('settings')
  return s
}

// ───────── jobs ─────────
let jobCache: StudioJob[] = []
const jobListeners = new Set<() => void>()
let jobsStarted = false
function startJobs(): void {
  if (jobsStarted) return
  jobsStarted = true
  void window.study.listJobs().then((j) => {
    // merge: events that arrived before the list returned win
    const byId = new Map(j.map((x) => [x.id, x]))
    for (const c of jobCache) byId.set(c.id, c)
    jobCache = [...byId.values()]
    jobListeners.forEach((l) => l())
  }).catch(() => undefined)
  window.study.onJob((job) => {
    const i = jobCache.findIndex((j) => j.id === job.id)
    const prev = i >= 0 ? jobCache[i] : undefined
    jobCache = i >= 0 ? jobCache.map((j) => (j.id === job.id ? job : j)) : [...jobCache, job]
    jobListeners.forEach((l) => l())
    const finished = job.state === 'done' || job.state === 'failed' || job.state === 'cancelled'
    if (!prev || prev.state !== job.state || finished) {
      invalidate('packs')
      if (job.packId) invalidate(`pack:${job.packId}`)
    }
  })
}

/** All studio jobs (queued, running, finished this session), newest first, live via study:job events. */
export function useJobs(): { jobs: StudioJob[]; running: StudioJob[]; cancel: (id: string) => Promise<void> } {
  const [, force] = useState(0)
  useEffect(() => {
    startJobs()
    const l = (): void => force((n) => n + 1)
    jobListeners.add(l)
    return () => {
      jobListeners.delete(l)
    }
  }, [])
  const jobs = [...jobCache].sort((a, b) => b.startedAt.localeCompare(a.startedAt))
  const running = jobs.filter((j) => j.state === 'running' || j.state === 'queued')
  const cancel = useCallback(async (id: string) => {
    const list = await window.study.cancelJob(id)
    for (const j of list) jobCache = jobCache.some((c) => c.id === j.id) ? jobCache.map((c) => (c.id === j.id ? j : c)) : [...jobCache, j]
    jobListeners.forEach((l) => l())
  }, [])
  return { jobs, running, cancel }
}

/** Push a job you just created (draftOutline, generatePack ...) into the live list immediately. */
export function trackJob(job: StudioJob): void {
  startJobs()
  jobCache = jobCache.some((j) => j.id === job.id) ? jobCache.map((j) => (j.id === job.id ? job : j)) : [...jobCache, job]
  jobListeners.forEach((l) => l())
}

/** Live view of one job by id (e.g. the outline job in Pack Studio). */
export function useJob(jobId: string | null | undefined): StudioJob | null {
  const { jobs } = useJobs()
  return jobId ? jobs.find((j) => j.id === jobId) ?? null : null
}

/** True when an AI engine is selected or at least one is available (engines fall back to the first available). */
export function hasAiEngine(ai: AiStatus | null | undefined): boolean {
  if (!ai) return false
  return ai.activeId != null || ai.engines.some((e) => e.available)
}
