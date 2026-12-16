// A custom tool inside a lesson (```instrument block with "instrument": "custom:<id>"): an explorable. Read-only: nothing
// it reports is graded or recorded, and it keeps no state between visits.
import { useState } from 'react'
import type { Pack } from '../../../../shared/pack'
import { SealedFrame } from './SealedFrame'
import { ToolBadge, ToolPanel } from './ToolPanel'
import './custom.css'

export function CustomEmbed({ pack, id, config, caption }: { pack: Pack; id: string; config: unknown; caption?: string }): JSX.Element {
  const tool = pack.customInstruments.find((c) => c.id === id)
  const [open, setOpen] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  if (!tool) return <div className="in-error" role="alert">This lesson uses a tool ({id}) that is not in the pack.</div>
  return (
    <figure className="in-embed" style={{ margin: 'var(--s-4) 0' }}>
      <div className="in-badge-row" style={{ marginBottom: 'var(--s-2)' }}>
        <ToolBadge tool={tool} onClick={() => setOpen(true)} />
        <strong>{tool.title}</strong>
      </div>
      <SealedFrame html={tool.html} config={config ?? {}} grading={tool.grading} title={tool.title} onSubmit={() => setNote('This is an explorable: nothing is graded or recorded here. Practise it in the Practise tab.')} />
      {note && <div className="in-note" role="status">{note}</div>}
      {caption && <figcaption className="t-small t-muted" style={{ marginTop: 'var(--s-2)' }}>{caption}</figcaption>}
      <ToolPanel open={open} onClose={() => setOpen(false)} pack={pack} tool={tool} />
    </figure>
  )
}
