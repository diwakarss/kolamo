// The sealed frame for custom instruments: <iframe sandbox="allow-scripts" src="sandbox-frame.html"> plus the message
// protocol of docs/INSTRUMENTS.md. The frame has an opaque origin and a CSP without network access, so a tool can only
// talk to this component, by postMessage. Every message is validated (shared parseFrameMessage) and must come from the
// frame's own window.
import { AlertTriangle, RotateCcw } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { FRAME_HEIGHT_MIN, FRAME_READY_TIMEOUT_MS, SEALED_FRAME_SANDBOX, parseFrameMessage, type FrameMessage, type FrameTheme, type HostMessage } from '../../../../shared/instruments'
import { injectToolSdk } from '../../../../shared/toolSdk'
import { Button } from '../../ui'
import '../instruments.css'

export type SealedSubmit = Extract<FrameMessage, { t: 'submit' }>

export interface SealedFrameProps {
  /** The tool's complete HTML document. Sent to the frame after it boots. */
  html: string
  /** Handed to the tool in `init`. */
  config: unknown
  /** The last persisted state for this item (null when none). */
  saved?: unknown
  theme?: FrameTheme
  accent?: string
  /** The tool asked to persist state (already validated, at most 50 KB). */
  onState?(state: unknown): void
  onSubmit?(msg: SealedSubmit): void
  onReady?(): void
  /** The tool's SDK reported an uncaught error (before or after ready). Plain text, at most 300 characters. */
  onError?(message: string): void
  /** The tool's grading mode; the SDK uses it to reject a missing score while the author is testing. */
  grading?: 'computed' | 'judged' | 'self'
  /** Test hook: do not inject the SDK (the lab uses it to prove a document that never says ready times out). Default true. */
  sdk?: boolean
  /** The frame's state changed (for the host's own messages: "Starting the tool...", the timeout). */
  onStatus?(status: 'loading' | 'ready' | 'timeout'): void
  /** Shown as a button in the error state ("Regenerate"). */
  onRegenerate?(): void
  /** Test hook / diagnostics: every message that came from the frame, valid or not. */
  onTrace?(entry: { ok: boolean; data: unknown }): void
  readyTimeoutMs?: number
  className?: string
  title?: string
}

type Status = 'loading' | 'ready' | 'timeout'

export function frameUrl(): string {
  return new URL('sandbox-frame.html', document.baseURI).href
}

function currentTheme(): FrameTheme {
  const t = document.documentElement.getAttribute('data-theme')
  return t === 'dark' || (t !== 'light' && window.matchMedia?.('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light'
}

function currentAccent(): string {
  return getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()
}

export function SealedFrame(props: SealedFrameProps): JSX.Element {
  const { html, onRegenerate } = props
  const ref = useRef<HTMLIFrameElement>(null)
  const [status, setStatus] = useState<Status>('loading')
  const [height, setHeight] = useState(FRAME_HEIGHT_MIN + 80)
  const [nonce, setNonce] = useState(0)
  // always call the latest callbacks without re-registering listeners
  const cb = useRef(props)
  cb.current = props
  const booted = useRef(false)
  const ready = useRef(false)

  useEffect(() => {
    booted.current = false
    ready.current = false
    setStatus('loading')
    const frame = ref.current
    if (!frame) return
    const post = (m: HostMessage): void => {
      frame.contentWindow?.postMessage(m, '*') // the frame's origin is opaque, so '*' is the only possible target
    }
    const timer = window.setTimeout(() => {
      if (!ready.current) setStatus('timeout')
    }, props.readyTimeoutMs ?? FRAME_READY_TIMEOUT_MS)
    const onMessage = (ev: MessageEvent): void => {
      if (!frame.contentWindow || ev.source !== frame.contentWindow) return // only the frame itself
      const msg = parseFrameMessage(ev.data)
      cb.current.onTrace?.({ ok: msg !== null, data: ev.data })
      if (!msg) return
      switch (msg.t) {
        case 'boot':
          if (booted.current) return
          booted.current = true
          post({ t: 'doc', html: cb.current.sdk === false ? cb.current.html : injectToolSdk(cb.current.html, { theme: cb.current.theme ?? currentTheme(), accent: cb.current.accent ?? currentAccent(), grading: cb.current.grading }) })
          return
        case 'ready':
          if (ready.current || !booted.current) return
          ready.current = true
          window.clearTimeout(timer)
          setStatus('ready')
          post({ t: 'init', config: cb.current.config, theme: cb.current.theme ?? currentTheme(), accent: cb.current.accent ?? currentAccent(), saved: cb.current.saved ?? null })
          cb.current.onReady?.()
          return
        case 'resize':
          if (ready.current) setHeight(msg.height)
          return
        case 'error':
          cb.current.onError?.(msg.message)
          return
        case 'probe-result':
        case 'selftest-result':
          return // answers to the hidden live check; a visible tool never asks
        case 'state':
          if (ready.current) cb.current.onState?.(msg.state)
          return
        case 'submit':
          if (ready.current) cb.current.onSubmit?.(msg)
          return
      }
    }
    window.addEventListener('message', onMessage)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('message', onMessage)
    }
    // The frame is restarted only when the document or the retry counter changes; config and saved are read at `ready`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [html, nonce])

  useEffect(() => {
    cb.current.onStatus?.(status)
  }, [status])
  // follow the app's light/dark switch while the tool is open
  useEffect(() => {
    const mo = new MutationObserver(() => {
      if (ready.current) ref.current?.contentWindow?.postMessage({ t: 'theme', theme: cb.current.theme ?? currentTheme(), accent: cb.current.accent ?? currentAccent() } satisfies HostMessage, '*')
    })
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'style'] })
    return () => mo.disconnect()
  }, [])

  const failed = status === 'timeout'
  const frameKey = useMemo(() => `${nonce}-${Math.random().toString(36).slice(2)}`, [html, nonce]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className={`in-frame ${props.className ?? ''}`}>
      <iframe
        key={frameKey}
        ref={ref}
        title={props.title ?? 'Tool'}
        src={frameUrl()}
        sandbox={SEALED_FRAME_SANDBOX}
        referrerPolicy="no-referrer"
        style={{ height: failed ? 0 : height, visibility: status === 'ready' ? 'visible' : 'hidden' }}
      />
      {status === 'loading' && <div className="in-frame-state" style={{ position: 'absolute', inset: 0 }} role="status">Starting the tool…</div>}
      {failed && (
        <div className="in-frame-state" role="alert">
          <div className="u-row"><AlertTriangle size={16} /> <strong>The tool did not start.</strong></div>
          <p className="t-small t-muted">It did not report that it was ready within {Math.round((props.readyTimeoutMs ?? FRAME_READY_TIMEOUT_MS) / 1000)} seconds, so it probably has an error.</p>
          <div className="u-row">
            <Button size="sm" icon={<RotateCcw size={14} />} onClick={() => setNonce((n) => n + 1)}>Try again</Button>
            {onRegenerate && <Button size="sm" variant="primary" onClick={onRegenerate}>Report a problem</Button>}
          </div>
        </div>
      )}
    </div>
  )
}
