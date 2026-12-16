// Browser-preview only (#/_sealed): loads any HTML document into the sealed frame and shows every message that comes
// back. Used by scripts/verify-sealed-frame.cjs to prove a hostile document cannot reach the app, and handy when writing
// a custom tool by hand. Not reachable in the Electron build.
import { useState } from 'react'
import { CUSTOM_STARTER_HTML } from '../instruments/custom/starter'
import { SealedFrame } from '../instruments/custom/SealedFrame'
import { Button, Field, Input, Textarea } from '../ui'

export default function SealedLab(): JSX.Element {
  const [html, setHtml] = useState(CUSTOM_STARTER_HTML)
  const [loaded, setLoaded] = useState<string | null>(null)
  const [timeout, setTimeoutMs] = useState('5000')
  const [trace, setTrace] = useState<{ ok: boolean; data: unknown }[]>([])
  const [submits, setSubmits] = useState<unknown[]>([])
  const [states, setStates] = useState<unknown[]>([])
  const [ready, setReady] = useState(0)
  return (
    <div className="page-wide u-stack" style={{ padding: 'var(--s-6)' }}>
      <h1 className="t-title">Sealed frame lab</h1>
      <Field label="Document">{(id) => <Textarea id={id} mono rows={10} value={html} onChange={(e) => setHtml(e.target.value)} />}</Field>
      <div className="u-row">
        <Field label="Ready timeout (ms)">{(id) => <Input id={id} value={timeout} onChange={(e) => setTimeoutMs(e.target.value)} />}</Field>
        <Button variant="primary" onClick={() => { setTrace([]); setSubmits([]); setStates([]); setReady(0); setLoaded(html) }}>Load</Button>
      </div>
      {loaded !== null && (
        <SealedFrame
          key={loaded}
          html={loaded}
          config={{ taps: 3 }}
          saved={{ taps: 1 }}
          readyTimeoutMs={Number(timeout) || 5000}
          onReady={() => setReady((n) => n + 1)}
          onTrace={(t) => setTrace((x) => [...x, t])}
          onSubmit={(m) => setSubmits((x) => [...x, m])}
          onState={(s) => setStates((x) => [...x, s])}
        />
      )}
      <pre id="lab-ready" className="t-mono t-xs">{ready}</pre>
      <pre id="lab-submits" className="t-mono t-xs">{JSON.stringify(submits)}</pre>
      <pre id="lab-states" className="t-mono t-xs">{JSON.stringify(states)}</pre>
      <pre id="lab-trace" className="t-mono t-xs">{JSON.stringify(trace.map((t) => ({ ok: t.ok, t: (t.data as { t?: unknown } | null)?.t })))}</pre>
    </div>
  )
}
