// Messages between the renderer and the two execution workers.
export interface WorkerRequest {
  /** Random per request; the worker echoes it and the host ignores anything without it (learner code cannot forge a result). */
  nonce: string
  source: string
  entry: string | null
  args: unknown[]
  stdin: string
}

export interface WorkerRun {
  stdout: string
  stderr: string
  error?: string
  hasReturn?: boolean
  returned?: unknown
  ms?: number
}

/** Python worker protocol. */
export type PyIn =
  | { t: 'init'; base: string }
  | { t: 'run'; id: number; nonce: string; request: WorkerRequest }
export type PyOut =
  | { t: 'progress'; stage: string; frac: number }
  | { t: 'ready'; ms: number }
  | { t: 'fatal'; message: string }
  | { t: 'result'; id: number; nonce: string; run: WorkerRun }
