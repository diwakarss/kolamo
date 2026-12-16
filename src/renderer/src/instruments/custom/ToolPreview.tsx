// Try a tool with each of its example configs, sealed, before accepting it. Used by Studio's "Add a tool" and by the pack
// editor. Nothing it reports is saved or graded; the tool's own result is shown as plain text.
import { useState } from 'react'
import type { CustomInstrument } from '../../../../shared/pack'
import { SegmentedControl } from '../../ui'
import { SealedFrame } from './SealedFrame'
import './custom.css'

const label = (c: unknown): string => {
  try {
    const s = JSON.stringify(c)
    return s.length > 38 ? `${s.slice(0, 37)}...` : s
  } catch {
    return 'config'
  }
}

export function ToolPreview({ tool, configs, onError }: { tool: Pick<CustomInstrument, 'html' | 'title' | 'grading' | 'exampleConfigs'>; configs?: unknown[]; onError?(m: string): void }): JSX.Element {
  const list = configs ?? (tool.exampleConfigs?.length ? tool.exampleConfigs : [{}])
  const [i, setI] = useState(0)
  const [result, setResult] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const k = Math.min(i, list.length - 1)
  return (
    <div className="ct-preview">
      {list.length > 1 && (
        <SegmentedControl
          ariaLabel="Example task"
          value={String(k)}
          onChange={(v) => { setI(Number(v)); setResult(null); setErr(null) }}
          options={list.map((_c, n) => ({ value: String(n), label: `Example ${n + 1}` }))}
        />
      )}
      <div className="t-xs t-muted t-mono" style={{ wordBreak: 'break-all' }}>config: {label(list[k])}</div>
      <SealedFrame key={`${k}`} html={tool.html} config={list[k]} grading={tool.grading} title={tool.title} onError={(m) => { setErr(m); onError?.(m) }}
        onSubmit={(m) => setResult(`${m.score !== undefined ? `Score ${Math.round(m.score * 100)}%. ` : ''}${m.summary}`)} />
      {err && <div className="ct-banner" role="alert"><div className="ct-banner-main"><strong>This tool reported an error.</strong><code>{err}</code></div></div>}
      {result && <div className="in-note" role="status"><strong>The tool reported:</strong> {result}</div>}
    </div>
  )
}
