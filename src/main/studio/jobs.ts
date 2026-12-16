// OWNER: AI. Job queue: FIFO, one running job, state held in main, published via emitJob.
import { randomUUID } from 'node:crypto'
import type { CustomInstrument, JobKind, PackOutline, StudioJob, StudioStep } from '../../shared/pack'
import { emitJob } from '../study/events'

export interface JobCtx {
  job: StudioJob
  step(key: string, state: StudioStep['state'], detail?: string): void
  progress(p: number): void
  cancelled(): boolean
  setPackId(id: string): void
  setOutline(o: PackOutline): void
  /** A tool written in preview mode (not saved): the renderer lets the learner try it first. */
  setInstrument(i: CustomInstrument): void
}

interface Entry {
  job: StudioJob
  run: (ctx: JobCtx) => Promise<void>
  cancelRequested: boolean
  explicitProgress: boolean
  settled: Promise<void>
  resolve: () => void
}

const MAX_KEPT = 200
const entries: Entry[] = []
const queue: Entry[] = []
let running: Entry | null = null

const snapshot = (j: StudioJob): StudioJob => structuredClone(j)

function derive(e: Entry): void {
  if (e.explicitProgress) return
  const n = e.job.steps.length
  e.job.progress = n === 0 ? 0 : e.job.steps.filter((s) => s.state === 'done' || s.state === 'failed').length / n
}

function publish(e: Entry): void {
  derive(e)
  emitJob(snapshot(e.job))
}

export function enqueue(
  kind: JobKind,
  title: string,
  packId: string | null,
  steps: StudioStep[],
  run: (ctx: JobCtx) => Promise<void>
): StudioJob {
  let resolve!: () => void
  const settled = new Promise<void>((r) => (resolve = r))
  const job: StudioJob = {
    id: randomUUID(),
    kind,
    packId,
    title,
    state: 'queued',
    steps: steps.map((s) => ({ ...s, state: s.state ?? 'pending' })),
    progress: 0,
    startedAt: new Date().toISOString(),
    endedAt: null
  }
  const e: Entry = { job, run, cancelRequested: false, explicitProgress: false, settled, resolve }
  entries.push(e)
  queue.push(e)
  while (entries.length > MAX_KEPT) {
    const i = entries.findIndex((x) => x.job.state !== 'queued' && x.job.state !== 'running')
    if (i === -1) break
    entries.splice(i, 1)
  }
  publish(e)
  // start asynchronously so the caller always receives the queued snapshot first
  setTimeout(pump, 0)
  return snapshot(job)
}

function finish(e: Entry, state: StudioJob['state'], error?: string): void {
  e.job.state = state
  e.job.endedAt = new Date().toISOString()
  if (error) e.job.error = error
  if (state === 'done') {
    e.explicitProgress = true // pin: derive() must not pull it back below 1
    e.job.progress = 1
  }
  publish(e)
  e.resolve()
}

function pump(): void {
  if (running) return
  const e = queue.shift()
  if (!e) return
  running = e
  e.job.state = 'running'
  e.job.startedAt = new Date().toISOString()
  publish(e)
  const ctx: JobCtx = {
    job: e.job,
    step(key, state, detail) {
      let s = e.job.steps.find((x) => x.key === key)
      if (!s) {
        s = { key, label: key, state: 'pending' }
        e.job.steps.push(s)
      }
      s.state = state
      if (detail !== undefined) s.detail = detail
      publish(e)
    },
    progress(p) {
      e.explicitProgress = true
      e.job.progress = Math.max(0, Math.min(1, p))
      publish(e)
    },
    cancelled: () => e.cancelRequested,
    setPackId(id) {
      e.job.packId = id
      publish(e)
    },
    setOutline(o) {
      e.job.outline = o
      publish(e)
    },
    setInstrument(i) {
      e.job.instrument = i
      publish(e)
    }
  }
  void (async () => {
    try {
      await e.run(ctx)
      finish(e, e.cancelRequested ? 'cancelled' : 'done')
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      if (e.cancelRequested) finish(e, 'cancelled')
      else finish(e, 'failed', msg || 'Job failed')
    } finally {
      running = null
      setTimeout(pump, 0)
    }
  })()
}

/** Newest first. */
export async function listJobs(): Promise<StudioJob[]> {
  return entries.map((e) => snapshot(e.job)).reverse()
}

export async function cancelJob(jobId: string): Promise<StudioJob[]> {
  const e = entries.find((x) => x.job.id === jobId)
  if (e) {
    if (e.job.state === 'queued') {
      const qi = queue.indexOf(e)
      if (qi >= 0) queue.splice(qi, 1)
      finish(e, 'cancelled')
    } else if (e.job.state === 'running') {
      e.cancelRequested = true
      publish(e)
    }
  }
  return listJobs()
}

/** Test helper: resolves when the job reached a terminal state. */
export async function waitForJob(jobId: string): Promise<StudioJob> {
  const e = entries.find((x) => x.job.id === jobId)
  if (!e) throw new Error('Unknown job')
  await e.settled
  return snapshot(e.job)
}

export function resetJobsForTests(): void {
  entries.length = 0
  queue.length = 0
  running = null
}
