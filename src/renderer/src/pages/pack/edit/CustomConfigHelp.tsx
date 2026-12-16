// Under the JSON box of an item that uses a custom tool: what the tool reads, one-click example configs, and a live check
// that the config has the same top-level keys and types as the tool's examples.
import { useState } from 'react'
import { configShapeIssues } from '../../../../../shared/customTools'
import type { InstrumentItem, Pack } from '../../../../../shared/pack'
import { ToolPreview } from '../../../instruments/custom/ToolPreview'
import { Button } from '../../../ui'

export function CustomConfigHelp({ pack, item, set }: { pack: Pack; item: InstrumentItem; set: (p: Partial<InstrumentItem>) => void }): JSX.Element | null {
  const tool = pack.customInstruments.find((c) => c.id === item.instrument)
  const [preview, setPreview] = useState(false)
  if (!tool) return null
  const issues = configShapeIssues(item.config, tool.exampleConfigs)
  return (
    <div className="u-stack" style={{ marginTop: 'var(--s-3)' }}>
      {tool.configGuide && <p className="t-small t-muted" style={{ margin: 0 }}><strong>What {tool.title} reads:</strong> {tool.configGuide}</p>}
      {(tool.exampleConfigs?.length ?? 0) > 0 && (
        <div className="u-row">
          <span className="t-xs t-muted">Start from an example:</span>
          {tool.exampleConfigs!.map((c, i) => <Button key={i} size="sm" variant="ghost" onClick={() => set({ config: c })}>Example {i + 1}</Button>)}
        </div>
      )}
      {issues.length > 0 && (
        <ul className="in-ed-issues" aria-label="Config does not match the tool's examples">
          {issues.map((m, i) => <li key={i} className="is-warning">{m}</li>)}
        </ul>
      )}
      <div><Button size="sm" variant="ghost" onClick={() => setPreview((v) => !v)}>{preview ? 'Hide the preview' : 'Preview this config'}</Button></div>
      {preview && <ToolPreview tool={tool} configs={[item.config]} />}
    </div>
  )
}
