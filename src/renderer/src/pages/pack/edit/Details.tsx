import { ArrowDown, ArrowUp, Plus, Save, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import type { Pack, PackGoal, PackModule } from '../../../../../shared/pack'
import { errMsg } from '../../../lib/format'
import { PackIcon } from '../../../lib/icons'
import { invalidatePack } from '../../../lib/study'
import { Badge, Button, Card, Field, IconButton, Input, Modal, Select, Textarea, cx, useToast } from '../../../ui'
import { ACCENTS, GOALS, ICON_CHOICES, PackCardPreview, plural, uniqueId } from '../../studio/common'
import { SectionTitle, useDirtyGuard, type SectionProps } from './common'
import { CustomToolsCard } from './CustomTools'
import { InstrumentsCard } from './Instruments'

interface Form { title: string; subtitle: string; description: string; goal: PackGoal; icon: string; accent: string; modules: PackModule[] }
const fromPack = (p: Pack): Form => ({ title: p.manifest.title, subtitle: p.manifest.subtitle, description: p.manifest.description, goal: p.manifest.goal, icon: p.manifest.icon, accent: p.manifest.accent, modules: [...p.manifest.modules].sort((a, b) => a.order - b.order).map((m) => ({ ...m })) })
const renumber = (ms: PackModule[]): PackModule[] => ms.map((m, i) => ({ ...m, order: i + 1 }))

export function Details({ pack, onDirty }: SectionProps & { pack: Pack }): JSX.Element {
  const toast = useToast()
  const packId = pack.manifest.id
  const [base, setBase] = useState<Form>(() => fromPack(pack))
  const [form, setForm] = useState<Form>(base)
  const [saving, setSaving] = useState(false)
  const [tried, setTried] = useState(false)
  const [del, setDel] = useState<string | null>(null)
  const [target, setTarget] = useState('')
  const [moving, setMoving] = useState(false)

  const dirty = JSON.stringify(form) !== JSON.stringify(base)
  useDirtyGuard(dirty, onDirty)
  const propSig = JSON.stringify(fromPack(pack))
  useEffect(() => {
    if (!dirty) {
      const f = fromPack(pack)
      setBase(f)
      setForm(f)
    }
  }, [propSig]) // eslint-disable-line react-hooks/exhaustive-deps

  const set = (p: Partial<Form>): void => setForm((f) => ({ ...f, ...p }))
  const setMod = (i: number, p: Partial<PackModule>): void => set({ modules: form.modules.map((m, j) => (j === i ? { ...m, ...p } : m)) })
  const move = (i: number, d: number): void => {
    const n = [...form.modules]
    ;[n[i], n[i + d]] = [n[i + d], n[i]]
    set({ modules: renumber(n) })
  }
  const usage = (id: string): { lessons: Pack['lessons']; items: Pack['items'] } => ({ lessons: pack.lessons.filter((l) => l.moduleId === id), items: pack.items.filter((x) => x.moduleId === id) })

  const errors = useMemo(() => {
    const e: Record<string, string> = {}
    if (!form.title.trim()) e.title = 'The pack needs a title.'
    form.modules.forEach((m, i) => {
      if (!m.title.trim()) e[`m${i}`] = 'Give the module a title.'
    })
    return e
  }, [form])

  const save = async (): Promise<void> => {
    setTried(true)
    if (Object.keys(errors).length) return
    setSaving(true)
    try {
      const out = await window.study.saveManifest(packId, { title: form.title.trim(), subtitle: form.subtitle.trim(), description: form.description.trim(), goal: form.goal, icon: form.icon, accent: form.accent, modules: renumber(form.modules) })
      const f = fromPack(out)
      setBase(f)
      setForm(f)
      invalidatePack(packId)
      toast.success('Details saved')
    } catch (e) {
      toast.error('Could not save', errMsg(e))
    } finally {
      setSaving(false)
    }
  }

  const addModule = (): void => {
    const id = uniqueId(`module-${form.modules.length + 1}`, form.modules.map((m) => m.id))
    set({ modules: renumber([...form.modules, { id, title: '', summary: '', order: form.modules.length + 1 }]) })
  }

  const askDelete = (id: string): void => {
    const u = usage(id)
    if (u.lessons.length + u.items.length === 0) {
      set({ modules: renumber(form.modules.filter((m) => m.id !== id)) })
      return
    }
    setTarget(form.modules.find((m) => m.id !== id)?.id ?? '')
    setDel(id)
  }
  const confirmMove = async (): Promise<void> => {
    if (!del || !target) return
    setMoving(true)
    try {
      const u = usage(del)
      for (const l of u.lessons) await window.study.saveLesson(packId, { ...l, moduleId: target })
      for (const it of u.items) await window.study.saveItem(packId, { ...it, moduleId: target })
      const mods = renumber(form.modules.filter((m) => m.id !== del))
      const out = await window.study.saveManifest(packId, { modules: mods })
      set({ modules: fromPack(out).modules })
      setBase((b) => ({ ...b, modules: fromPack(out).modules }))
      invalidatePack(packId)
      toast.success('Module deleted', `${u.lessons.length} lessons and ${u.items.length} items moved.`)
      setDel(null)
    } catch (e) {
      toast.error('Could not move the content', errMsg(e))
    } finally {
      setMoving(false)
    }
  }
  const delUsage = del ? usage(del) : null
  const delMod = form.modules.find((m) => m.id === del)

  return (
    <div className="ed-pane">
      <div className="ed-details-grid">
        <div className="u-stack-lg">
          <Card padding="lg">
            <SectionTitle title="About this pack" hint="Shown on the library card and the overview." />
            <div className="u-stack">
              <Field label="Title" error={tried ? errors.title : undefined}>{(id) => <Input id={id} value={form.title} invalid={tried && !!errors.title} onChange={(e) => set({ title: e.target.value })} maxLength={80} />}</Field>
              <Field label="Subtitle">{(id) => <Input id={id} value={form.subtitle} placeholder="One line: who it is for or what it covers" onChange={(e) => set({ subtitle: e.target.value })} maxLength={140} />}</Field>
              <Field label="Description">{(id) => <Textarea id={id} rows={4} value={form.description} onChange={(e) => set({ description: e.target.value })} />}</Field>
              <Field label="Goal" hint={GOALS.find((g) => g.value === form.goal)?.blurb}>
                {(id) => <Select id={id} value={form.goal} onChange={(e) => set({ goal: e.target.value as PackGoal })} options={GOALS.map((g) => ({ value: g.value, label: g.label }))} />}
              </Field>
              <div>
                <div className="st-label">Icon</div>
                <div className="st-icons">
                  {ICON_CHOICES.map((n) => (
                    <button key={n} type="button" aria-label={n} title={n} aria-pressed={form.icon === n} className={cx('st-icon-btn', form.icon === n && 'is-on')} onClick={() => set({ icon: n })}><PackIcon name={n} size={17} /></button>
                  ))}
                </div>
              </div>
              <div>
                <div className="st-label">Colour</div>
                <div className="st-swatches">
                  {[...(ACCENTS.includes(form.accent.toLowerCase()) ? [] : [form.accent]), ...ACCENTS].map((c) => (
                    <button key={c} type="button" aria-label={c} aria-pressed={form.accent.toLowerCase() === c.toLowerCase()} className={cx('st-swatch', form.accent.toLowerCase() === c.toLowerCase() && 'is-on')} style={{ background: c }} onClick={() => set({ accent: c })} />
                  ))}
                </div>
              </div>
            </div>
          </Card>

          <Card padding="lg">
            <SectionTitle title="Modules" hint="Lessons and items belong to a module. Order here is the order in Learn." actions={<Button size="sm" icon={<Plus size={14} />} onClick={addModule}>Add module</Button>} />
            {form.modules.length === 0 && <p className="t-muted t-small">No modules yet. Add one before you write lessons.</p>}
            <div className="ed-mods">
              {form.modules.map((m, i) => {
                const u = usage(m.id)
                return (
                  <div key={m.id} className="ed-mod">
                    <div className="ed-mod-main">
                      <Input aria-label={`Module ${i + 1} title`} placeholder="Module title" value={m.title} invalid={tried && !!errors[`m${i}`]} onChange={(e) => setMod(i, { title: e.target.value })} />
                      <Textarea rows={2} aria-label={`Module ${i + 1} summary`} placeholder="What this module covers" value={m.summary} onChange={(e) => setMod(i, { summary: e.target.value })} />
                      {tried && errors[`m${i}`] && <div className="ui-field-error">{errors[`m${i}`]}</div>}
                      <div className="t-xs t-muted">{plural(u.lessons.length, 'lesson')} · {plural(u.items.length, 'item')}</div>
                    </div>
                    <div className="ed-row-tools is-col">
                      <IconButton icon={<ArrowUp size={14} />} label="Move up" size="sm" disabled={i === 0} onClick={() => move(i, -1)} />
                      <IconButton icon={<ArrowDown size={14} />} label="Move down" size="sm" disabled={i === form.modules.length - 1} onClick={() => move(i, 1)} />
                      <IconButton icon={<Trash2 size={14} />} label="Delete module" size="sm" onClick={() => askDelete(m.id)} />
                    </div>
                  </div>
                )
              })}
            </div>
          </Card>

          <InstrumentsCard pack={pack} />
          <div id="custom-tools"><CustomToolsCard pack={pack} /></div>
        </div>

        <div className="ed-details-side">
          <div className="st-label">Library card preview</div>
          <PackCardPreview title={form.title} subtitle={form.subtitle} icon={form.icon} accent={form.accent} lessons={pack.lessons.length} items={pack.items.length} origin={pack.manifest.origin === 'generated' ? 'AI-generated' : pack.manifest.origin === 'imported' ? 'Imported' : 'Manual'} />
          <div className="ed-savebox">
            <Button variant="primary" icon={<Save size={15} />} loading={saving} disabled={!dirty} onClick={() => void save()}>Save details</Button>
            {dirty ? <Badge tone="warn" dot>Unsaved changes</Badge> : <span className="t-xs t-muted">Saved · version {pack.manifest.version}</span>}
            {dirty && <Button variant="ghost" size="sm" onClick={() => setForm(base)}>Discard changes</Button>}
          </div>
        </div>
      </div>

      <Modal
        open={!!del}
        onClose={() => !moving && setDel(null)}
        locked={moving}
        title={`Delete module "${delMod?.title || 'Untitled'}"?`}
        description="This module still has content. Deleting it would orphan the lessons and items below, so move them first."
        footer={<><Button onClick={() => setDel(null)} disabled={moving}>Cancel</Button><Button variant="danger" loading={moving} disabled={!target} onClick={() => void confirmMove()}>Move content and delete</Button></>}
      >
        {delUsage && (
          <div className="u-stack">
            <div className="ed-orphans">
              {delUsage.lessons.slice(0, 5).map((l) => <div key={l.id}><Badge>Lesson</Badge> {l.title}</div>)}
              {delUsage.items.slice(0, 5).map((x) => <div key={x.id}><Badge>{x.type}</Badge> {x.title}</div>)}
              {delUsage.lessons.length + delUsage.items.length > 10 && <div className="t-xs t-muted">and {delUsage.lessons.length + delUsage.items.length - Math.min(5, delUsage.lessons.length) - Math.min(5, delUsage.items.length)} more</div>}
              <div className="t-small t-muted" style={{ marginTop: 6 }}>{plural(delUsage.lessons.length, 'lesson')} and {plural(delUsage.items.length, 'item')} in total.</div>
            </div>
            {form.modules.length > 1 ? (
              <Field label="Move this content to" hint="This applies immediately and also saves the module list.">
                {(id) => <Select id={id} value={target} onChange={(e) => setTarget(e.target.value)} options={form.modules.filter((m) => m.id !== del).map((m) => ({ value: m.id, label: m.title || 'Untitled module' }))} />}
              </Field>
            ) : (
              <p className="t-small" style={{ color: 'var(--warn)' }}>This is the only module. Add another module to move the content into, or delete the lessons and items first.</p>
            )}
          </div>
        )}
      </Modal>
    </div>
  )
}
