import { AlertTriangle, Copy, Eye, ListChecks, Pencil, Plus, Save, Search, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import type { ItemType, Pack, PackItem } from '../../../../../shared/pack'
import { ErrorBoundary } from '../../../components/ErrorBoundary'
import { ItemRunner } from '../../../components/items/ItemRunner'
import { errMsg } from '../../../lib/format'
import { paths } from '../../../lib/router'
import { invalidatePack } from '../../../lib/study'
import { Badge, Button, Card, CodeBlock, EmptyState, Field, Input, MarkdownView, Modal, SegmentedControl, Select, cx, useToast } from '../../../ui'
import { ITEM_TYPES, typeLabel, uniqueId, type GenItemType } from '../../studio/common'
import { ConfirmModal, useDirtyGuard, type SectionProps } from './common'
import { ItemFields } from './ItemFields'
import { DIFFICULTIES, checkItem } from './validate'

export function blankItem(type: GenItemType, moduleId: string): PackItem {
  const base = { id: '', moduleId, difficulty: 'basic' as const, tags: [] as string[], title: '' }
  switch (type) {
    case 'recall': return { ...base, type, promptMd: '', answerMd: '' }
    case 'mcq': return { ...base, type, promptMd: '', choices: ['', '', ''], correct: [], explainMd: '' }
    case 'explain': return { ...base, type, promptMd: '', rubric: [{ point: '', weight: 1 }, { point: '', weight: 1 }, { point: '', weight: 1 }], modelAnswerMd: '', followUps: [], personal: false }
    case 'diagnose': return { ...base, type, artifact: { kind: 'log', text: '' }, questionMd: 'What is wrong, and what would you do next?', expectedFindings: [{ point: '', weight: 1 }], askFor: [], modelAnswerMd: '' }
    case 'sequence': return { ...base, type, promptMd: '', steps: ['', ''], explainMd: '' }
  }
}

const TYPE_TONE: Record<ItemType, 'neutral' | 'accent' | 'info' | 'ok' | 'warn'> = { recall: 'neutral', mcq: 'info', explain: 'accent', diagnose: 'warn', sequence: 'ok', sql: 'neutral' }

export function Items(props: SectionProps & { pack: Pack; subId?: string }): JSX.Element {
  const { pack, subId, packId, go } = props
  const [q, setQ] = useState('')
  const [fType, setFType] = useState('all')
  const [fMod, setFMod] = useState('all')
  const [pick, setPick] = useState(false)
  const mods = [...pack.manifest.modules].sort((a, b) => a.order - b.order)
  const modName = (id: string): string => pack.manifest.modules.find((m) => m.id === id)?.title ?? 'No module'
  const list = useMemo(() => {
    const n = q.trim().toLowerCase()
    return pack.items.filter((i) => (fType === 'all' || i.type === fType) && (fMod === 'all' || i.moduleId === fMod) && (!n || i.title.toLowerCase().includes(n)))
  }, [pack.items, q, fType, fMod])
  const newType = subId?.startsWith('new-') ? (subId.slice(4) as GenItemType) : null
  const selected = subId && !newType ? pack.items.find((i) => i.id === subId) : undefined
  const typesUsed = ITEM_TYPES.filter((t) => pack.items.some((i) => i.type === t.type))
  const hasSql = pack.items.some((i) => i.type === 'sql')

  return (
    <div className="ed-split">
      <aside className="ed-listcol">
        <div className="ed-list-tools">
          <Input icon={<Search size={14} />} aria-label="Search items" placeholder="Search items" value={q} onChange={(e) => setQ(e.target.value)} />
          <Button icon={<Plus size={15} />} onClick={() => setPick(true)}>New</Button>
        </div>
        <div className="ed-filters">
          <Select size="sm" aria-label="Filter by type" value={fType} onChange={(e) => setFType(e.target.value)}>
            <option value="all">All types</option>
            {typesUsed.map((t) => <option key={t.type} value={t.type}>{t.label}</option>)}
            {hasSql && <option value="sql">SQL</option>}
          </Select>
          <Select size="sm" aria-label="Filter by module" value={fMod} onChange={(e) => setFMod(e.target.value)}>
            <option value="all">All modules</option>
            {mods.map((m) => <option key={m.id} value={m.id}>{m.title}</option>)}
          </Select>
        </div>
        <div className="ed-list-count">{list.length} of {pack.items.length} {pack.items.length === 1 ? "item" : "items"}</div>
        <div className="ed-list-scroll">
          {pack.items.length === 0 && <p className="t-muted t-small" style={{ padding: 'var(--s-3)' }}>No items yet. Press New to write a flash card, a question or a diagnosis exercise.</p>}
          {list.map((i) => (
            <button key={i.id} type="button" className={cx('ed-li', subId === i.id && 'is-on')} onClick={() => go(paths.pack(packId, 'edit', 'items', i.id))}>
              <span className="ed-li-title">{i.title || '(untitled)'}</span>
              <span className="ed-li-meta"><Badge tone={TYPE_TONE[i.type]}>{typeLabel(i.type)}</Badge> {modName(i.moduleId)}</span>
            </button>
          ))}
          {pack.items.length > 0 && list.length === 0 && <p className="t-muted t-small" style={{ padding: 'var(--s-3)' }}>No item matches those filters.</p>}
        </div>
      </aside>
      <div className="ed-editcol">
        {newType && ITEM_TYPES.some((t) => t.type === newType) ? (
          <ItemForm key={subId} item={undefined} newType={newType} {...props} />
        ) : selected ? (
          selected.type === 'sql' ? <SqlView item={selected} /> : <ItemForm key={subId} item={selected} {...props} />
        ) : subId ? (
          <EmptyState icon={<AlertTriangle size={22} />} title="That item was not found" description="It may have been deleted. Pick another from the list." />
        ) : (
          <EmptyState icon={<ListChecks size={22} />} title="Pick an item to edit" description="Choose one on the left, or write a new one. Use Preview as learner to see exactly what the learner will see." action={<Button variant="primary" icon={<Plus size={15} />} onClick={() => setPick(true)}>New item</Button>} />
        )}
      </div>

      <Modal open={pick} onClose={() => setPick(false)} title="New item" description="What kind of practice item do you want to write?" size="md">
        <div className="ed-typepick">
          {ITEM_TYPES.map((t) => (
            <button key={t.type} type="button" onClick={() => { setPick(false); go(paths.pack(packId, 'edit', 'items', `new-${t.type}`)) }}>
              <b>{t.label}</b>
              <span>{t.hint}</span>
            </button>
          ))}
        </div>
      </Modal>
    </div>
  )
}

function SqlView({ item }: { item: Extract<PackItem, { type: 'sql' }> }): JSX.Element {
  return (
    <div className="ed-form">
      <div className="ed-form-head"><div><div className="t-eyebrow">SQL item · view only</div><h2 className="ed-form-title">{item.title}</h2></div><Badge>Read-only</Badge></div>
      <Card padding="lg"><div className="u-stack"><p className="t-muted t-small">SQL exercises come from the SQL sandbox content and cannot be edited here.</p><MarkdownView source={item.promptMd} />{item.hint && <p className="t-small"><b>Hint:</b> {item.hint}</p>}<CodeBlock language="sql" title="Solution (PGlite)" code={item.solution.pglite} /></div></Card>
    </div>
  )
}

function ItemForm(props: SectionProps & { pack: Pack; item?: PackItem; newType?: GenItemType }): JSX.Element {
  const { pack, packId, go, onDirty } = props
  const toast = useToast()
  const mods = [...pack.manifest.modules].sort((a, b) => a.order - b.order)
  const isNew = !props.item
  const propBase = props.item ?? blankItem(props.newType ?? 'recall', mods[0]?.id ?? '')
  const [base, setBase] = useState<PackItem>(propBase)
  const [f, setF] = useState<PackItem>(propBase)
  const [view, setView] = useState<'edit' | 'preview'>('edit')
  const [tried, setTried] = useState(false)
  const [saving, setSaving] = useState(false)
  const [del, setDel] = useState(false)
  const [busy, setBusy] = useState(false)
  const [tagText, setTagText] = useState(propBase.tags.join(', '))

  const dirty = JSON.stringify(f) !== JSON.stringify(base)
  useDirtyGuard(dirty, onDirty)
  const sig = JSON.stringify(propBase)
  useEffect(() => {
    if (!dirty && !isNew) {
      setBase(propBase)
      setF(propBase)
      setTagText(propBase.tags.join(', '))
    }
  }, [sig]) // eslint-disable-line react-hooks/exhaustive-deps

  const set = (p: Partial<PackItem>): void => setF((x) => ({ ...x, ...p }) as PackItem)
  const lessons = pack.lessons.filter((l) => l.moduleId === f.moduleId)
  const checked = useMemo(() => checkItem(f, mods, pack.lessons.map((l) => l.id)), [f, pack]) // eslint-disable-line react-hooks/exhaustive-deps
  const errors = tried ? checked.errors : {}

  const clean = (): PackItem => {
    const tags = tagText.split(',').map((t) => t.trim()).filter(Boolean)
    const it = { ...f, title: f.title.trim(), tags, id: f.id || uniqueId(f.title, pack.items.map((i) => i.id)) } as PackItem
    if (it.type === 'mcq') {
      // drop nothing: choices are validated non-empty
    }
    return it
  }

  const save = async (): Promise<void> => {
    setTried(true)
    if (Object.keys(checked.errors).length) {
      toast.error('Fix the highlighted fields first')
      setView('edit')
      return
    }
    setSaving(true)
    try {
      const it = clean()
      await window.study.saveItem(packId, it)
      setBase(it)
      setF(it)
      invalidatePack(packId)
      toast.success('Item saved', it.title)
      if (isNew) {
        onDirty(false)
        go(paths.pack(packId, 'edit', 'items', it.id))
      }
    } catch (e) {
      toast.error('Could not save the item', errMsg(e))
    } finally {
      setSaving(false)
    }
  }
  const duplicate = async (): Promise<void> => {
    try {
      const copy = { ...clean(), id: uniqueId(`${f.title} copy`, pack.items.map((i) => i.id)), title: `${f.title} (copy)` } as PackItem
      await window.study.saveItem(packId, copy)
      invalidatePack(packId)
      toast.success('Item duplicated')
      go(paths.pack(packId, 'edit', 'items', copy.id))
    } catch (e) {
      toast.error('Could not duplicate', errMsg(e))
    }
  }
  const remove = async (): Promise<void> => {
    setBusy(true)
    try {
      await window.study.deleteItem(packId, f.id)
      invalidatePack(packId)
      toast.success('Item deleted')
      setDel(false)
      onDirty(false)
      go(paths.pack(packId, 'edit', 'items'))
    } catch (e) {
      toast.error('Could not delete', errMsg(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="ed-form">
      <div className="ed-form-head">
        <div>
          <div className="t-eyebrow">{isNew ? 'New item' : 'Item'} · {typeLabel(f.type)}</div>
          <h2 className="ed-form-title">{f.title || 'Untitled item'}</h2>
        </div>
        <div className="u-row">
          {dirty && <Badge tone="warn" dot>Unsaved</Badge>}
          <SegmentedControl size="sm" ariaLabel="Edit or preview" value={view} onChange={setView} options={[{ value: 'edit', label: 'Edit', icon: <Pencil size={13} /> }, { value: 'preview', label: 'Preview as learner', icon: <Eye size={13} /> }]} />
          {!isNew && <Button icon={<Copy size={14} />} onClick={() => void duplicate()}>Duplicate</Button>}
          {!isNew && <Button variant="danger" icon={<Trash2 size={14} />} onClick={() => setDel(true)}>Delete</Button>}
          <Button variant="primary" icon={<Save size={15} />} loading={saving} disabled={!dirty} onClick={() => void save()}>Save item</Button>
        </div>
      </div>

      {view === 'preview' ? (
        <Card padding="lg" className="ed-preview">
          <div className="ed-preview-note"><Eye size={14} /> This is the learner's view of your current edits, read-only. Switch back to Edit to change it.</div>
          <div className="ed-preview-body" {...({ inert: '' } as object)}>
            <ErrorBoundary resetKey={JSON.stringify(f)}>
              <ItemRunner pack={{ ...pack, items: pack.items.some((i) => i.id === f.id) ? pack.items.map((i) => (i.id === f.id ? f : i)) : [...pack.items, { ...f, id: f.id || 'preview' } as PackItem] }} item={{ ...f, id: f.id || 'preview' } as PackItem} onDone={() => undefined} />
            </ErrorBoundary>
          </div>
        </Card>
      ) : (
        <>
          <Card padding="lg">
            <div className="ed-fields">
              <Field label="Title" error={errors.title} hint="A short label for lists and the palette." className="ed-span2">{(id) => <Input id={id} value={f.title} invalid={!!errors.title} onChange={(e) => set({ title: e.target.value })} />}</Field>
              <Field label="Module" error={errors.moduleId}>{(id) => <Select id={id} value={f.moduleId} invalid={!!errors.moduleId} onChange={(e) => set({ moduleId: e.target.value, lessonId: undefined })}>{mods.map((m) => <option key={m.id} value={m.id}>{m.title || 'Untitled module'}</option>)}</Select>}</Field>
              <Field label="Lesson" optional hint="Links the item to a lesson for “practise this lesson”.">
                {(id) => (
                  <Select id={id} value={f.lessonId ?? ''} onChange={(e) => set({ lessonId: e.target.value || undefined })}>
                    <option value="">Not linked</option>
                    {lessons.map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}
                  </Select>
                )}
              </Field>
              <Field label="Difficulty">{(id) => <Select id={id} value={f.difficulty} onChange={(e) => set({ difficulty: e.target.value as PackItem['difficulty'] })} options={DIFFICULTIES.map((d) => ({ value: d, label: d[0].toUpperCase() + d.slice(1) }))} />}</Field>
              <Field label="Tags" optional hint="Comma separated.">{(id) => <Input id={id} value={tagText} onChange={(e) => setTagText(e.target.value)} onBlur={() => set({ tags: tagText.split(',').map((t) => t.trim()).filter(Boolean) })} />}</Field>
            </div>
          </Card>
          <Card padding="lg"><div className="u-stack-lg"><ItemFields item={f} set={set} errors={errors} /></div></Card>
          {tried && checked.warnings.length > 0 && Object.keys(checked.errors).length === 0 && <div className="t-xs" style={{ color: 'var(--warn)' }}>{checked.warnings.join(' ')}</div>}
        </>
      )}

      <ConfirmModal open={del} title="Delete this item?" danger confirm="Delete item" busy={busy} onClose={() => setDel(false)} onConfirm={() => void remove()} body={<>"{f.title}" and the learner's progress on it will be removed.</>} />
    </div>
  )
}
