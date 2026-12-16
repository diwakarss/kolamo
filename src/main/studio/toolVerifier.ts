// The live check of a custom tool runs in the RENDERER (it needs a real browser engine: a hidden sealed frame). Main asks
// over IPC: it sends `study:verify-tool` to a window; the renderer answers through the `verifyToolResult` method, first an
// ack (so main knows someone is listening), then the result. With no window (or no answer) the check is "unavailable" and
// the tool is saved as unverified. Tests inject a verifier with setToolVerifierForTests.
import { randomUUID } from 'node:crypto'
import type { ToolVerifyRequest, ToolVerifyResponse, ToolVerifyResult } from '../../shared/pack'

export type LiveCheck = ({ available: true } & ToolVerifyResult) | { available: false; reason: string }

type Verifier = (req: Omit<ToolVerifyRequest, 'id'>) => Promise<LiveCheck>

let override: Verifier | null = null
export function setToolVerifierForTests(fn: Verifier | null): void {
  override = fn
}

/** Time for a window to acknowledge a request. */
export let ACK_TIMEOUT_MS = 4_000
/** Tests shorten the wait for a window's ack. */
export function setAckTimeoutForTests(ms: number): void {
  ACK_TIMEOUT_MS = ms
}
const PER_RUN_MS = 20_000

interface Pending { ack: () => void; done: (r: ToolVerifyResult) => void }
const pending = new Map<string, Pending>()

/** Called by the `verifyToolResult` IPC method. Unknown ids are ignored. */
export function handleVerifyResponse(res: ToolVerifyResponse): void {
  const p = res && typeof res.id === 'string' ? pending.get(res.id) : undefined
  if (!p) return
  if (res.ack) return p.ack()
  const r = res.result
  if (r && typeof r.ok === 'boolean' && Array.isArray(r.notes) && Array.isArray(r.failures)) {
    p.done({ ok: r.ok, notes: r.notes.map(String).slice(0, 30), failures: r.failures.map(String).slice(0, 30) })
  }
}

export async function liveCheckTool(req: Omit<ToolVerifyRequest, 'id'>): Promise<LiveCheck> {
  if (override) return override(req)
  let wins: { isDestroyed(): boolean; webContents: { send(channel: string, ...a: unknown[]): void } }[] = []
  try {
    const e = await import('electron')
    wins = e.BrowserWindow?.getAllWindows?.().filter((w) => !w.isDestroyed()) ?? []
  } catch {
    wins = []
  }
  if (!wins.length) return { available: false, reason: 'no app window is open to run the check in' }
  const id = randomUUID()
  const runs = Math.max(1, req.configs.length) * (req.widths?.length ?? 2)
  return new Promise<LiveCheck>((resolve) => {
    let acked = false
    const finish = (r: LiveCheck): void => {
      clearTimeout(ackTimer)
      clearTimeout(doneTimer)
      pending.delete(id)
      resolve(r)
    }
    const ackTimer = setTimeout(() => { if (!acked) finish({ available: false, reason: 'the app window did not answer' }) }, ACK_TIMEOUT_MS)
    const doneTimer = setTimeout(() => finish({ available: true, ok: false, notes: [], failures: ['The live check did not finish in time.'] }), ACK_TIMEOUT_MS + runs * PER_RUN_MS)
    pending.set(id, { ack: () => { acked = true; clearTimeout(ackTimer) }, done: (r) => finish({ available: true, ...r }) })
    try {
      wins[0].webContents.send('study:verify-tool', { ...req, id } satisfies ToolVerifyRequest)
    } catch {
      finish({ available: false, reason: 'the app window could not be reached' })
    }
  })
}
