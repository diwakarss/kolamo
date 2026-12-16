import { Plus, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { InstrumentInfo, InstrumentUse, Pack } from '../../../../../shared/pack'
import { isCustomInstrumentId, packInstruments } from '../../../../../shared/instruments'
import { CatalogModal } from '../../../instruments/CatalogModal'
import { ToolBadge } from '../../../instruments/custom/ToolPanel'
import { instrumentIconName, instrumentTitle } from '../../../instruments/meta'
import { errMsg } from '../../../lib/format'
import { PackIcon } from '../../../lib/icons'
import { invalidatePack } from '../../../lib/study'
import { Badge, Button, Card, Field, IconButton, Input, Tooltip, useToast } from '../../../ui'
import { SectionTitle } from './common'
import '../../../instruments/instruments.css'

/** Details section: the tools this pack uses and why. Changes save immediately (a tool that items use cannot be removed). */
export function InstrumentsCard({ pack }: { pack: Pack }): JSX.Element {
  const toast = useToast()
  const packId = pack.manifest.id
  const uses = pack.manifest.instruments
  const [purposes, setPurposes] = useState<Record<string, string>>({})
  const [catalog, setCatalog] = useState(false)
  const [adding, setAdding] = useState<string | null>(null)
  useEffect(() => setPurposes(Object.fromEntries(uses.map((u) => [u.id, u.purpose]))), [JSON.stringify(uses)]) // eslint-disable-line react-hooks/exhaustive-deps
  const implied = pack.manifest.capabilities.includes('sql') && !uses.some((u) => u.id === 'sql')
  const used = (id: string): number => pack.items.filter((i) => i.type === 'instrument' && i.instrument === id).length

  const save = async (next: InstrumentUse[], ok?: string): Promise<void> => {
    try {
      await window.study.saveManifest(packId, { instruments: next })
      invalidatePack(packId)
      if (ok) toast.success(ok)
    } catch (e) {
      toast.error('Could not save the tools', errMsg(e))
      setPurposes(Object.fromEntries(uses.map((u) => [u.id, u.purpose])))
    }
  }
  const addNative = async (info: InstrumentInfo): Promise<void> => {
    setAdding(info.id)
    await save([...uses, { id: info.id, purpose: info.description }], `${info.title} added`)
    setAdding(null)
    setCatalog(false)
  }
  return (
    <Card padding="lg">
      <SectionTitle
        title="Tools"
        hint="What the learner works with besides reading and quizzes, and why this pack uses it."
        actions={<div className="u-row"><Button size="sm" icon={<Plus size={14} />} onClick={() => setCatalog(true)}>Add a tool</Button></div>}
      />
      {uses.length === 0 && !implied && <p className="t-muted t-small">This pack uses no tools. Add one when the subject needs the learner to calculate, draw, write code or make something.</p>}
      <div className="in-tools">
        {implied && (
          <div className="in-tool">
            <span className="in-tool-icon"><PackIcon name="Database" size={16} /></span>
            <div className="in-tool-main"><div className="in-tool-title">SQL sandbox <Badge>From the pack&apos;s SQL capability</Badge></div><div className="in-tool-sub">Queries run against the sandbox database.</div></div>
          </div>
        )}
        {uses.map((u) => {
          const n = used(u.id)
          const c = isCustomInstrumentId(u.id) ? pack.customInstruments.find((x) => x.id === u.id) : undefined
          return (
            <div key={u.id} className="in-tool">
              <span className="in-tool-icon"><PackIcon name={instrumentIconName(u.id)} size={16} /></span>
              <div className="in-tool-main">
                <div className="in-tool-title">
                  {instrumentTitle(u.id, pack)}
                  {c && <ToolBadge tool={c} onClick={() => document.getElementById('custom-tools')?.scrollIntoView({ behavior: 'smooth', block: 'start' })} />}
                  <Badge tone={n ? 'accent' : 'neutral'}>{n} item{n === 1 ? '' : 's'}</Badge>
                </div>
                <Field label="Why this pack uses it" className="in-tool-field">
                  {(id) => <Input id={id} size="sm" value={purposes[u.id] ?? ''} placeholder="One line, shown on the pack overview" onChange={(e) => setPurposes((p) => ({ ...p, [u.id]: e.target.value }))} onBlur={() => { if ((purposes[u.id] ?? '') !== u.purpose) void save(uses.map((x) => (x.id === u.id ? { ...x, purpose: (purposes[u.id] ?? '').trim() } : x))) }} />}
                </Field>
                {c && <p className="t-xs t-muted" style={{ margin: 0 }}>Source, versions, changes and removal are under Custom tools below.</p>}
              </div>
              {c ? null : (
                <Tooltip content={n ? `${n} item${n === 1 ? '' : 's'} use it; delete or change them first` : 'Remove from the pack'}>
                  <span><IconButton icon={<Trash2 size={14} />} label="Remove this tool" size="sm" disabled={n > 0} onClick={() => void save(uses.filter((x) => x.id !== u.id), 'Tool removed')} /></span>
                </Tooltip>
              )}
            </div>
          )
        })}
      </div>
      <CatalogModal open={catalog} onClose={() => setCatalog(false)} have={packInstruments(pack)} busyId={adding} onAdd={addNative} />
    </Card>
  )
}
