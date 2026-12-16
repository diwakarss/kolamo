// The LIVE CHECK of a custom tool: loads the document in a hidden sealed frame (the same frame, SDK and handshake as a
// learner sees) once per config, and requires: `ready` within 5 s, no uncaught errors, a non-zero rendered height with
// some content, and, for 'computed' tools, a selfTest that resolves to { ok: true }. Pure DOM + postMessage, no app state.
// Used (a) by the main process over IPC while Pack Studio writes a tool (ToolVerifierHost), (b) directly by the pack
// editor's "Check this tool" and the Studio preview, (c) by scripts/verify-sealed-frame.cjs through the lab page.
import { FRAME_READY_TIMEOUT_MS, SEALED_FRAME_SANDBOX, parseFrameMessage, type FrameTheme, type HostMessage } from '../../../../shared/instruments'
import type { CustomInstrument, ToolVerifyResult } from '../../../../shared/pack'
import { injectToolSdk } from '../../../../shared/toolSdk'
import { frameUrl } from './SealedFrame'

export interface VerifyOptions {
  html: string
  configs: unknown[]
  grading: CustomInstrument['grading']
  /** Frame widths to rotate through, one config per width. Default [360, 900]. */
  widths?: number[]
  /** Themes to rotate through. Default light then dark. */
  themes?: FrameTheme[]
  accent?: string
  /** Hard cap for one run in ms (default 15 s). */
  runTimeoutMs?: number
}

const SETTLE_MS = 350
const PROBE_TIMEOUT_MS = 3000
const SELFTEST_TIMEOUT_MS = 4000
const AFTER_MS = 250

interface Run { failures: string[]; notes: string[] }

const short = (v: unknown, n = 70): string => {
  let s = ''
  try { s = JSON.stringify(v) ?? '' } catch { s = String(v) }
  return s.length > n ? `${s.slice(0, n - 1)}...` : s
}

function runOne(o: VerifyOptions, config: unknown, width: number, theme: FrameTheme, label: string): Promise<Run> {
  return new Promise<Run>((resolve) => {
    const failures: string[] = []
    const notes: string[] = []
    const errors: string[] = []
    const frame = document.createElement('iframe')
    frame.setAttribute('sandbox', SEALED_FRAME_SANDBOX)
    frame.setAttribute('aria-hidden', 'true')
    frame.setAttribute('tabindex', '-1')
    frame.setAttribute('referrerpolicy', 'no-referrer')
    frame.title = 'Tool check (hidden)'
    frame.style.cssText = `position:fixed;left:-20000px;top:0;width:${width}px;height:800px;border:0;visibility:hidden;pointer-events:none`
    frame.src = frameUrl()
    const accent = o.accent ?? (getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#4f46e5')
    const t0 = performance.now()
    let phase: 'boot' | 'ready' | 'probe' | 'selftest' | 'done' = 'boot'
    const timers: number[] = []
    const post = (m: HostMessage): void => frame.contentWindow?.postMessage(m, '*')
    const finish = (): void => {
      if (phase === 'done') return
      phase = 'done'
      timers.forEach((t) => window.clearTimeout(t))
      window.removeEventListener('message', onMessage)
      frame.remove()
      for (const e of [...new Set(errors)].slice(0, 3)) failures.push(`${label}: the tool reported an error: ${e}`)
      resolve({ failures, notes })
    }
    const fail = (msg: string): void => {
      failures.push(`${label}: ${msg}`)
      finish()
    }
    const later = (ms: number, fn: () => void): void => void timers.push(window.setTimeout(fn, ms))
    const onMessage = (ev: MessageEvent): void => {
      if (!frame.contentWindow || ev.source !== frame.contentWindow || phase === 'done') return
      const m = parseFrameMessage(ev.data)
      if (!m) return
      switch (m.t) {
        case 'boot':
          if (phase === 'boot') post({ t: 'doc', html: injectToolSdk(o.html, { theme, accent, grading: o.grading }) })
          return
        case 'ready':
          if (phase !== 'boot') return
          phase = 'ready'
          notes.push(`ready in ${Math.round(performance.now() - t0)} ms`)
          post({ t: 'init', config, theme, accent, saved: null })
          later(SETTLE_MS, () => {
            phase = 'probe'
            post({ t: 'probe' })
            later(PROBE_TIMEOUT_MS, () => { if (phase === 'probe') fail('the tool did not answer the check (its scripts may be stuck in a loop)') })
          })
          return
        case 'error':
          errors.push(m.message)
          return
        case 'probe-result': {
          if (phase !== 'probe') return
          if (m.height <= 0) failures.push(`${label}: the tool has no height, so nothing is drawn`)
          else if (m.text === 0 && m.controls === 0) failures.push(`${label}: the tool shows nothing (no text and no controls)`)
          else notes.push(`rendered ${m.height} px high at ${width} px`)
          phase = 'selftest'
          post({ t: 'selftest' })
          later(SELFTEST_TIMEOUT_MS, () => { if (phase === 'selftest') fail('tool.selfTest did not finish within 4 seconds') })
          return
        }
        case 'selftest-result': {
          if (phase !== 'selftest') return
          if (m.absent) {
            if (o.grading === 'computed') failures.push(`${label}: a 'computed' tool must define tool.selfTest (known-right answer scores 1, known-wrong scores 0)`)
          } else if (!m.ok) failures.push(`${label}: tool.selfTest failed${m.message ? `: ${m.message}` : ''}`)
          else notes.push('selfTest passed')
          later(AFTER_MS, finish) // catch errors thrown a moment later
          return
        }
        default:
          return
      }
    }
    window.addEventListener('message', onMessage)
    later(o.runTimeoutMs ?? 15_000, () => fail('the check took too long'))
    later(FRAME_READY_TIMEOUT_MS, () => {
      if (phase === 'boot') fail(`the tool did not report ready within ${FRAME_READY_TIMEOUT_MS / 1000} seconds`)
    })
    document.body.appendChild(frame)
  })
}

/** Live-checks a document with each config. Never throws. */
export async function verifyToolDocument(o: VerifyOptions): Promise<ToolVerifyResult> {
  const widths = o.widths?.length ? o.widths : [360, 900]
  const themes = o.themes?.length ? o.themes : (['light', 'dark'] as FrameTheme[])
  const configs = o.configs.length ? o.configs : [{}]
  const failures: string[] = []
  const notes: string[] = []
  for (let i = 0; i < configs.length; i++) {
    const width = widths[i % widths.length]
    const theme = themes[i % themes.length]
    try {
      const r = await runOne(o, configs[i], width, theme, `config ${i + 1} ${short(configs[i])} (${width} px, ${theme})`)
      failures.push(...r.failures)
      if (i === 0 || r.failures.length) notes.push(...r.notes.map((n) => `config ${i + 1}: ${n}`))
    } catch (e) {
      failures.push(`config ${i + 1}: the check itself failed (${e instanceof Error ? e.message : String(e)})`)
    }
  }
  if (!failures.length) notes.unshift(`Loaded with ${configs.length} config${configs.length === 1 ? '' : 's'}; no errors; rendered; ${o.grading === 'computed' ? 'selfTest passed' : 'ran in a sealed frame'}`)
  return { ok: failures.length === 0, notes: notes.slice(0, 12), failures }
}
