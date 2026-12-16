// Browser-preview only (#/_sealed): loads any HTML document into the sealed frame and shows every message that comes
// back. Used by scripts/verify-sealed-frame.cjs to prove a hostile document cannot reach the app, and handy when writing
// a custom tool by hand. Not reachable in the Electron build.
import { useState } from 'react'
import { CUSTOM_STARTER_HTML } from '../instruments/custom/starter'
import { SealedFrame } from '../instruments/custom/SealedFrame'
import { verifyToolDocument } from '../instruments/custom/verifyTool'
import { Button, Checkbox, Field, Input, Select, Textarea } from '../ui'
import type { CustomInstrument, ToolVerifyResult } from '../../../shared/pack'
import type { FrameTheme } from '../../../shared/instruments'

export default function SealedLab(): JSX.Element {
  const [html, setHtml] = useState(CUSTOM_STARTER_HTML)
  const [loaded, setLoaded] = useState<string | null>(null)
  const [timeout, setTimeoutMs] = useState('5000')
  const [trace, setTrace] = useState<{ ok: boolean; data: unknown }[]>([])
  const [submits, setSubmits] = useState<unknown[]>([])
  const [states, setStates] = useState<unknown[]>([])
  const [ready, setReady] = useState(0)
  const [sdk, setSdk] = useState(true)
  const [grading, setGrading] = useState<CustomInstrument['grading']>('computed')
  const [theme, setTheme] = useState<FrameTheme>('light')
  const [width, setWidth] = useState('900')
  const [configs, setConfigs] = useState('[{}]')
  const [verify, setVerify] = useState<ToolVerifyResult | null>(null)
  const [verifyErr, setVerifyErr] = useState('')
  const [errors, setErrors] = useState<string[]>([])
  const [loads, setLoads] = useState(0)
  return (
    <div className="page-wide u-stack" style={{ padding: 'var(--s-6)' }}>
      <h1 className="t-title">Sealed frame lab</h1>
      <Field label="Document">{(id) => <Textarea id={id} mono rows={10} value={html} onChange={(e) => setHtml(e.target.value)} />}</Field>
      <div className="u-row">
        <Checkbox checked={sdk} onChange={setSdk} label="Inject the SDK" />
        <Field label="Grading">{(id) => <Select id={id} value={grading} onChange={(e) => setGrading(e.target.value as CustomInstrument['grading'])} options={['computed', 'judged', 'self'].map((v) => ({ value: v, label: v }))} />}</Field>
        <Field label="Theme">{(id) => <Select id={id} value={theme} onChange={(e) => setTheme(e.target.value as FrameTheme)} options={[{ value: 'light', label: 'light' }, { value: 'dark', label: 'dark' }]} />}</Field>
        <Field label="Frame width">{(id) => <Input id={id} value={width} onChange={(e) => setWidth(e.target.value)} />}</Field>
        <Field label="Configs (JSON list)">{(id) => <Input id={id} value={configs} onChange={(e) => setConfigs(e.target.value)} />}</Field>
      </div>
      <div className="u-row">
        <Field label="Ready timeout (ms)">{(id) => <Input id={id} value={timeout} onChange={(e) => setTimeoutMs(e.target.value)} />}</Field>
        <Button variant="primary" onClick={() => { setTrace([]); setSubmits([]); setStates([]); setReady(0); setErrors([]); setLoads((n) => n + 1); setLoaded(html) }}>Load</Button>
        <Button
          onClick={() => {
            setVerify(null)
            setVerifyErr('')
            let list: unknown[] = [{}]
            try { list = JSON.parse(configs) as unknown[] } catch (e) { return setVerifyErr(String(e)) }
            void verifyToolDocument({ html, configs: list, grading, widths: [Number(width) || 900], themes: [theme] }).then(setVerify, (e) => setVerifyErr(String(e)))
          }}
        >
          Run live check
        </Button>
      </div>
      {loaded !== null && (
        <SealedFrame
          key={`${loads}-${loaded.length}`}
          html={loaded}
          config={{ taps: 3 }}
          saved={{ taps: 1 }}
          readyTimeoutMs={Number(timeout) || 5000}
          sdk={sdk}
          grading={grading}
          theme={theme}
          onError={(m) => setErrors((x) => [...x, m])}
          onReady={() => setReady((n) => n + 1)}
          onTrace={(t) => setTrace((x) => [...x, t])}
          onSubmit={(m) => setSubmits((x) => [...x, m])}
          onState={(s) => setStates((x) => [...x, s])}
        />
      )}
      <pre id="lab-verify" className="t-mono t-xs">{verify ? JSON.stringify(verify) : verifyErr}</pre>
      <pre id="lab-errors" className="t-mono t-xs">{JSON.stringify(errors)}</pre>
      <pre id="lab-ready" className="t-mono t-xs">{ready}</pre>
      <pre id="lab-submits" className="t-mono t-xs">{JSON.stringify(submits)}</pre>
      <pre id="lab-states" className="t-mono t-xs">{JSON.stringify(states)}</pre>
      <pre id="lab-trace" className="t-mono t-xs">{JSON.stringify(trace.map((t) => ({ ok: t.ok, t: (t.data as { t?: unknown } | null)?.t })))}</pre>
    </div>
  )
}
