// OWNER: AI. Job queue (one job at a time, state held in main, publishes via emitJob). STUBS.
import type { StudioJob } from '../../shared/pack'

export async function listJobs(): Promise<StudioJob[]> {
  return []
}
export async function cancelJob(_jobId: string): Promise<StudioJob[]> {
  return []
}
