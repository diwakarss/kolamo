import { Code2, Plus, Sparkles, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { CustomInstrument, InstrumentId, InstrumentInfo, InstrumentUse, Pack } from '../../../../../shared/pack'
import { CUSTOM_INSTRUMENT_MAX_BYTES, isCustomInstrumentId, packInstruments, validateCustomInstrumentHtml } from '../../../../../shared/instruments'
import { CatalogModal } from '../../../instruments/CatalogModal'
import { CUSTOM_STARTER_HTML } from '../../../instruments/custom/starter'
import { instrumentIconName, instrumentTitle } from '../../../instruments/meta'
import { errMsg } from '../../../lib/format'
import { PackIcon } from '../../../lib/icons'
import { invalidatePack } from '../../../lib/study'
import { Badge, Button, Card, CodeBlock, Field, IconButton, Input, Modal, Select, Textarea, Tooltip, useToast } from '../../../ui'
import { uniqueId } from '../../studio/common'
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
  const [custom, setCustom] = useState(false)
  const [source, setSource] = useState<string | null>(null)
  const [delTool, setDelTool] = useState<CustomInstrument | null>(null)
  const [busy, setBusy] = useState(false)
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
  const removeCustom = async (): Promise<void> => {
    if (!delTool) return
    setBusy(true)
    try {
      await window.study.deleteCustomInstrument(packId, delTool.id)
      invalidatePack(packId)
      toast.success('Tool deleted', delTool.title)
      setDelTool(null)
    } catch (e) {
      toast.error('Could not delete the tool', errMsg(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card padding="lg">
      <SectionTitle
        title="Tools"
        hint="What the learner works with besides reading and quizzes, and why this pack uses it."
        actions={<div className="u-row"><Button size="sm" icon={<Plus size={14} />} onClick={() => setCatalog(true)}>Add a tool</Button><Button size="sm" icon={<Code2 size={14} />} onClick={() => setCustom(true)}>Custom tool</Button></div>}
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
                  {c && (c.origin === 'generated' ? <Badge tone="info" icon={<Sparkles size={11} />}>AI-built tool</Badge> : <Badge>Custom tool</Badge>)}
                  <Badge tone={n ? 'accent' : 'neutral'}>{n} item{n === 1 ? '' : 's'}</Badge>
                </div>
                <Field label="Why this pack uses it" className="in-tool-field">
                  {(id) => <Input id={id} size="sm" value={purposes[u.id] ?? ''} placeholder="One line, shown on the pack overview" onChange={(e) => setPurposes((p) => ({ ...p, [u.id]: e.target.value }))} onBlur={() => { if ((purposes[u.id] ?? '') !== u.purpose) void save(uses.map((x) => (x.id === u.id ? { ...x, purpose: (purposes[u.id] ?? '').trim() } : x))) }} />}
                </Field>
                {c && (
                  <div className="u-row">
                    <Button size="sm" variant="ghost" icon={<Code2 size={13} />} onClick={() => setSource(source === c.id ? null : c.id)}>{source === c.id ? 'Hide source' : 'View source'}</Button>
                  </div>
                )}
                {c && source === c.id && <div className="in-source"><CodeBlock language="html" code={c.html} maxHeight={280} /></div>}
              </div>
              {c ? (
                <IconButton icon={<Trash2 size={14} />} label="Delete this tool" size="sm" onClick={() => setDelTool(c)} />
              ) : (
                <Tooltip content={n ? `${n} item${n === 1 ? '' : 's'} use it; delete or change them first` : 'Remove from the pack'}>
                  <span><IconButton icon={<Trash2 size={14} />} label="Remove this tool" size="sm" disabled={n > 0} onClick={() => void save(uses.filter((x) => x.id !== u.id), 'Tool removed')} /></span>
                </Tooltip>
              )}
            </div>
          )
        })}
      </div>
      <CatalogModal open={catalog} onClose={() => setCatalog(false)} have={packInstruments(pack)} busyId={adding} onAdd={addNative} />
      <CustomToolModal open={custom} onClose={() => setCustom(false)} pack={pack} />
      <Modal open={!!delTool} onClose={() => !busy && setDelTool(null)} size="sm" title={`Delete "${delTool?.title ?? ''}"?`} locked={busy} footer={<><Button onClick={() => setDelTool(null)} disabled={busy}>Cancel</Button><Button variant="danger" loading={busy} onClick={() => void removeCustom()}>Delete tool</Button></>}>
        <p className="t-muted" style={{ lineHeight: 1.55 }}>The tool&apos;s document is removed from the pack. If items still use it, deleting is refused and the items are listed.</p>
      </Modal>
    </Card>
  )
}

const GRADINGS: { value: CustomInstrument['grading']; label: string; hint: string }[] = [
  { value: 'computed', label: 'The tool scores it', hint: 'The tool reports a score between 0 and 1 when the learner finishes.' },
  { value: 'judged', label: 'Judged against a rubric', hint: 'The AI engine (or the learner) scores what the tool reports against each item\'s rubric.' },
  { value: 'self', label: 'The learner rates it', hint: 'The learner marks their own result.' }
]

/** Add a hand-written custom tool: a complete HTML document that follows the sealed-frame protocol. Scanned live. */
function CustomToolModal({ open, onClose, pack }: { open: boolean; onClose: () => void; pack: Pack }): JSX.Element {
  const toast = useToast()
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [grading, setGrading] = useState<CustomInstrument['grading']>('computed')
  const [html, setHtml] = useState(CUSTOM_STARTER_HTML)
  const [busy, setBusy] = useState(false)
  const issues = validateCustomInstrumentHtml(html)
  const errors = issues.filter((i) => i.severity === 'error')
  const kb = Math.round(new TextEncoder().encode(html).length / 102.4) / 10
  const save = async (): Promise<void> => {
    if (!title.trim() || errors.length) return
    setBusy(true)
    try {
      const id = `custom:${uniqueId(title, pack.customInstruments.map((c) => c.id.replace(/^custom:/, '')))}` as InstrumentId
      await window.study.saveCustomInstrument(pack.manifest.id, { id: id as CustomInstrument['id'], title: title.trim(), description: description.trim(), html, grading, origin: 'manual' })
      invalidatePack(pack.manifest.id)
      toast.success('Tool added', title.trim())
      setTitle('')
      setDescription('')
      onClose()
    } catch (e) {
      toast.error('Could not add the tool', errMsg(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      open={open}
      onClose={() => !busy && onClose()}
      size="lg"
      title="Add a custom tool"
      description="A custom tool is one self-contained HTML page. It runs in a sealed frame: no network, no access to the app or your files."
      locked={busy}
      footer={<><Button onClick={onClose} disabled={busy}>Cancel</Button><Button variant="primary" loading={busy} disabled={!title.trim() || errors.length > 0} onClick={() => void save()}>Add tool</Button></>}
    >
      <div className="u-stack">
        <div className="in-ed-grid">
          <Field label="Name">{(id) => <Input id={id} value={title} placeholder="e.g. Symmetry checker" onChange={(e) => setTitle(e.target.value)} maxLength={60} />}</Field>
          <Field label="Checked how?" hint={GRADINGS.find((g) => g.value === grading)?.hint}>
            {(id) => <Select id={id} value={grading} onChange={(e) => setGrading(e.target.value as CustomInstrument['grading'])} options={GRADINGS.map((g) => ({ value: g.value, label: g.label }))} />}
          </Field>
        </div>
        <Field label="What it is for" optional>{(id) => <Input id={id} value={description} onChange={(e) => setDescription(e.target.value)} />}</Field>
        <Field label="HTML document" hint={`${kb} KB of ${CUSTOM_INSTRUMENT_MAX_BYTES / 1024} KB. Inline CSS and JavaScript only. It must post { t: "ready" } to its parent, and { t: "submit", submission, score?, summary } when done. The starter shows how.`}>
          {(id) => <Textarea id={id} mono rows={14} spellCheck={false} value={html} invalid={errors.length > 0} onChange={(e) => setHtml(e.target.value)} />}
        </Field>
        {issues.length > 0 && (
          <ul className="in-ed-issues" aria-label="Problems with the document">
            {issues.map((i, k) => <li key={k} className={`is-${i.severity}`}>{i.message} <span className="t-xs t-muted">({i.where})</span></li>)}
          </ul>
        )}
        {issues.length === 0 && <p className="t-small" style={{ color: 'var(--ok)' }}>The document passes the safety scan.</p>}
      </div>
    </Modal>
  )
}
