import { ArrowDown, ArrowUp, FilePlus2, Plus, Sparkles, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { InstrumentInfo, InstrumentUse, OutlineCustomSpec, OutlineModule, OutlineTab, PackBrief, PackOutline, PackSectionId } from '../../../../shared/pack'
import { INSTRUMENT_INFO, isCustomInstrumentId, isNativeInstrumentId } from '../../../../shared/instruments'
import { MAX_PAGES, MAX_TAB_LABEL, SECTION_LABEL, isPageTab } from '../../../../shared/tabs'
import { CatalogModal } from '../../instruments/CatalogModal'
import { instrumentIconName, instrumentTitle } from '../../instruments/meta'
import '../../instruments/index'
import { PackIcon } from '../../lib/icons'
import { Badge, Button, Card, Field, IconButton, Input, Select, Textarea, Tree, cx, type TreeNode } from '../../ui'
import { ToolIdeaChips, ToolLimitsNote, type ToolIdea } from './ToolIdeas'
import { ACCENTS, ICON_CHOICES, ITEM_TYPES, MIN_PER_ITEM, estimateCalls, estimateTime, NumberStepper, PackCardPreview, fmtHours, plural, uid, uniqueId, type GenItemType } from './common'

type Plan = OutlineModule['itemPlan']
type NData = { kind: 'module'; summary: string; plan: Plan } | { kind: 'lesson'; summary: string; minutes: number }
type N = TreeNode<NData>

const planTotal = (p: Plan): number => Object.values(p).reduce<number>((a, b) => a + (b ?? 0), 0)

function toTree(o: PackOutline): N[] {
  return o.modules.map((m) => ({
    id: m.id,
    label: m.title,
    data: { kind: 'module', summary: m.summary, plan: { ...m.itemPlan } },
    children: m.lessons.map((l) => ({ id: uid('l'), label: l.title, data: { kind: 'lesson', summary: l.summary, minutes: l.minutes } }))
  }))
}
function toModules(nodes: N[]): OutlineModule[] {
  return nodes.map((n) => {
    const d = n.data as Extract<NData, { kind: 'module' }>
    return {
      id: n.id,
      title: n.label,
      summary: d.summary,
      itemPlan: d.plan,
      lessons: (n.children ?? []).map((c) => {
        const ld = c.data as Extract<NData, { kind: 'lesson' }>
        return { title: c.label, summary: ld.summary, minutes: ld.minutes }
      })
    }
  })
}

const withLessons = (mods: OutlineModule[]): boolean => mods.some((m) => m.lessons.length > 0)
const withItems = (mods: OutlineModule[]): boolean => mods.some((m) => planTotal(m.itemPlan) > 0)
const withOpenQuestions = (mods: OutlineModule[]): boolean => mods.some((m) => (m.itemPlan.explain ?? 0) + (m.itemPlan.diagnose ?? 0) > 0)

/** The tabs an outline without a tab list stands for. */
export function defaultOutlineTabs(mods: OutlineModule[], goal: PackBrief['goal']): OutlineTab[] {
  const sec = (id: PackSectionId): OutlineTab => ({ id, label: SECTION_LABEL[id] })
  return [...(withLessons(mods) ? [sec('learn')] : []), ...(withItems(mods) ? [sec('practise')] : []), ...(goal === 'interview' && withOpenQuestions(mods) ? [sec('interview')] : []), sec('reference')]
}

/** Keeps Learn and Practise in step with the modules: they are there when there are lessons or practice, and not otherwise. */
function syncTabs(tabs: OutlineTab[] | undefined, mods: OutlineModule[]): OutlineTab[] | undefined {
  if (!tabs) return tabs
  let out = tabs.filter((t) => (t.id !== 'learn' || withLessons(mods)) && (t.id !== 'practise' || withItems(mods)))
  if (withLessons(mods) && !out.some((t) => t.id === 'learn')) out = [{ id: 'learn', label: SECTION_LABEL.learn }, ...out]
  if (withItems(mods) && !out.some((t) => t.id === 'practise')) {
    const at = out.findIndex((t) => t.id === 'learn') + 1
    out = [...out.slice(0, at), { id: 'practise', label: SECTION_LABEL.practise }, ...out.slice(at)]
  }
  return out
}

/** Gives each page of an outline an id from its name, unless the model already gave it a real one. Called as the outline is handed to generate. */
export function finalizeOutline(o: PackOutline): PackOutline {
  if (!o.tabs) return o
  const taken = new Set(o.tabs.filter((t) => isPageTab(t.id) && !/^page:page(-\d+)?$/.test(t.id)).map((t) => t.id.slice(5)))
  return { ...o, tabs: o.tabs.map((t) => {
    if (!isPageTab(t.id) || !/^page:page(-\d+)?$/.test(t.id)) return t
    const id = uniqueId(t.label.trim() || 'page', taken)
    taken.add(id)
    return { ...t, id: `page:${id}` }
  }) }
}

export interface OutlineTotals { modules: number; lessons: number; items: number; byType: Record<GenItemType, number>; byInstrument: Record<string, number>; hours: number }
export function outlineTotals(modules: OutlineModule[]): OutlineTotals {
  const byType: Record<GenItemType, number> = { recall: 0, mcq: 0, explain: 0, diagnose: 0, sequence: 0 }
  const byInstrument: Record<string, number> = {}
  let lessons = 0
  let minutes = 0
  for (const m of modules) {
    lessons += m.lessons.length
    minutes += m.lessons.reduce((a, l) => a + l.minutes, 0)
    for (const t of ITEM_TYPES) byType[t.type] += m.itemPlan[t.type] ?? 0
    for (const [k, v] of Object.entries(m.itemPlan)) if (k.startsWith('instrument:') && v) byInstrument[k.slice('instrument:'.length)] = (byInstrument[k.slice('instrument:'.length)] ?? 0) + v
  }
  const items = Object.values(byType).reduce((a, b) => a + b, 0) + Object.values(byInstrument).reduce((a, b) => a + b, 0)
  return { modules: modules.length, lessons, items, byType, byInstrument, hours: (minutes + items * MIN_PER_ITEM) / 60 }
}

export function outlineProblems(o: PackOutline): string[] {
  const out: string[] = []
  if (!o.title.trim()) out.push('The pack needs a title.')
  if (o.modules.length === 0) out.push('Add at least one module.')
  for (const c of o.customSpecs ?? []) if (!c.title.trim() || !c.spec.trim()) out.push('Every custom tool needs a name and a description of what it does.')
  for (const m of o.modules) {
    if (m.lessons.length === 0 && planTotal(m.itemPlan) === 0) out.push(`Module "${m.title}" has no lessons and no practice.`)
    if (m.lessons.some((l) => !l.title.trim())) out.push(`A lesson in "${m.title}" has no title.`)
  }
  for (const t of o.tabs ?? []) if (isPageTab(t.id) && (!t.label.trim() || !t.summary?.trim())) { out.push('Every page needs a name and a description of what it holds.'); break }
  return out
}

export function OutlineEditor(props: { outline: PackOutline; goal?: PackBrief['goal']; onChange: (o: PackOutline) => void }): JSX.Element {
  const { goal = 'general', onChange } = props
  const outline = props.outline
  const [tree, setTree] = useState<N[]>(() => toTree(outline))
  const [sel, setSel] = useState<string | null>(() => outline.modules[0]?.id ?? null)

  const emit = (next: N[]): void => {
    setTree(next)
    const modules = toModules(next)
    onChange({ ...outline, modules, ...(outline.tabs ? { tabs: syncTabs(outline.tabs, modules) } : {}) })
  }
  const totals = useMemo(() => outlineTotals(toModules(tree)), [tree])
  const tabs = outline.tabs ?? defaultOutlineTabs(toModules(tree), goal)
  const est = useMemo(() => estimateTime(estimateCalls(toModules(tree).map((m) => ({ lessons: m.lessons.length, items: Object.values(m.itemPlan).reduce<number>((a, b) => a + (b ?? 0), 0) })), false, { reference: tabs.some((t) => t.id === 'reference'), pages: tabs.filter((t) => isPageTab(t.id)).length })), [tree, outline.tabs]) // eslint-disable-line react-hooks/exhaustive-deps

  const find = (nodes: N[], id: string | null): { node: N; parent: N | null } | null => {
    if (!id) return null
    for (const n of nodes) {
      if (n.id === id) return { node: n, parent: null }
      for (const c of n.children ?? []) if (c.id === id) return { node: c, parent: n }
    }
    return null
  }
  const mapNode = (nodes: N[], id: string, fn: (n: N) => N): N[] =>
    nodes.map((n) => (n.id === id ? fn(n) : n.children ? { ...n, children: n.children.map((c) => (c.id === id ? fn(c) : c)) } : n))

  const found = find(tree, sel)
  const patchData = (id: string, p: Partial<Extract<NData, { kind: 'module' }>> | Partial<Extract<NData, { kind: 'lesson' }>>): void =>
    emit(mapNode(tree, id, (n) => ({ ...n, data: { ...(n.data as NData), ...p } as NData })))

  const setTabs = (next: OutlineTab[]): void => onChange({ ...outline, modules: toModules(tree), tabs: next })
  const moveTab = (i: number, d: number): void => {
    const n = [...tabs]
    ;[n[i], n[i + d]] = [n[i + d], n[i]]
    setTabs(n)
  }
  const modCount = tree.length
  const setMeta = (p: Partial<PackOutline>): void => onChange({ ...outline, ...p, modules: toModules(tree) })

  // tools: instruments (native, and custom specs) chosen for the pack
  const instruments = outline.instruments ?? []
  const specs = outline.customSpecs ?? []
  const [catalogOpen, setCatalogOpen] = useState(false)
  const titleOf = (id: string): string => (isCustomInstrumentId(id) ? specs.find((c) => c.id === id)?.title || id.replace(/^custom:/, '') : instrumentTitle(id))
  const setTools = (nextInst: InstrumentUse[], nextSpecs: OutlineCustomSpec[], dropKeys: string[] = []): void => {
    const nextTree = dropKeys.length
      ? tree.map((n) => {
          const d = n.data as Extract<NData, { kind: 'module' }>
          const plan = { ...d.plan }
          for (const k of dropKeys) delete (plan as Record<string, number>)[k]
          return { ...n, data: { ...d, plan } as NData }
        })
      : tree
    if (nextTree !== tree) setTree(nextTree)
    const modules = toModules(nextTree)
    onChange({ ...outline, modules, ...(outline.tabs ? { tabs: syncTabs(outline.tabs, modules) } : {}), instruments: nextInst, customSpecs: nextSpecs })
  }
  const addNative = (info: InstrumentInfo): void => {
    if (instruments.some((u) => u.id === info.id)) return
    setTools([...instruments, { id: info.id, purpose: info.description }], specs)
    setCatalogOpen(false)
  }
  const addCustom = (idea?: ToolIdea): void => {
    const base = idea ? idea.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') : 'tool'
    let n = 1
    let id = `custom:${base}` as `custom:${string}`
    while (specs.some((c) => c.id === id)) id = `custom:${base}-${++n}`
    setTools([...instruments, { id, purpose: idea?.title ?? 'New custom tool' }], [...specs, { id, title: idea?.title ?? 'New tool', spec: idea?.spec ?? '', grading: idea?.grading ?? 'self' }])
  }
  const removeTool = (id: string): void => setTools(instruments.filter((u) => u.id !== id), specs.filter((c) => c.id !== id), [`instrument:${id}`])
  const patchSpec = (id: string, p: Partial<OutlineCustomSpec>): void => {
    const nextSpecs = specs.map((c) => (c.id === id ? { ...c, ...p } : c))
    setTools(p.title !== undefined ? instruments.map((u) => (u.id === id ? { ...u, purpose: p.title || u.purpose } : u)) : instruments, nextSpecs)
  }

  return (
    <div className="st-outline">
      <div className="st-totals" aria-live="polite">
        <div className="st-total"><b>{totals.modules}</b><span>modules</span></div>
        <div className="st-total"><b>{totals.lessons}</b><span>lessons</span></div>
        <div className="st-total"><b>{totals.items}</b><span>practice items</span></div>
        <div className="st-total"><b>~{fmtHours(totals.hours)}</b><span>of study</span></div>
        <div className="st-total" title={`${est.calls} AI calls of roughly 40 to 90 seconds each through the Claude Code CLI`}><b>{est.label}</b><span>to write ({est.calls} AI calls)</span></div>
        <div className="st-total-types">
          {ITEM_TYPES.filter((t) => totals.byType[t.type] > 0).map((t) => <span key={t.type} className="st-typepill"><b>{totals.byType[t.type]}</b> {t.plural.toLowerCase()}</span>)}
          {Object.entries(totals.byInstrument).filter(([, n]) => n > 0).map(([id, n]) => <span key={id} className="st-typepill"><b>{n}</b> {titleOf(id).toLowerCase()}</span>)}
        </div>
      </div>

      <div className="st-outline-grid">
        <Card padding="sm" className="st-tree-card">
          <p className="st-hint">Click a module or lesson to edit its summary. Double-click a name to rename it; use the arrows to reorder.</p>
          <Tree<NData>
            nodes={tree}
            onChange={emit}
            selectedId={sel}
            onSelect={(id) => setSel(id)}
            createNode={(parent) =>
              parent
                ? { id: uid('l'), label: 'New lesson', data: { kind: 'lesson', summary: '', minutes: 6 } }
                : { id: uid('module'), label: `Module ${modCount + 1}`, data: { kind: 'module', summary: '', plan: { recall: 4, mcq: 3 } }, children: [] }
            }
            addLabel={(parent) => (parent ? 'Add lesson' : 'Add module')}
            renderMeta={(n) => {
              const d = n.data
              if (!d) return null
              if (d.kind === 'module') return <span className="st-meta">{plural(n.children?.length ?? 0, 'lesson')} · {plural(planTotal(d.plan), 'item')}</span>
              return <span className="st-meta">{d.minutes} min</span>
            }}
            emptyLabel="No modules yet."
          />
        </Card>

        <div className="st-side">
          <Card padding="md" className="st-sel">
            {!found ? (
              <p className="t-muted t-small">Select a module or lesson in the outline to edit it here.</p>
            ) : found.node.data?.kind === 'module' ? (
              <ModulePanel node={found.node} instruments={instruments.map((u) => ({ id: u.id, label: titleOf(u.id) }))} onPatch={(p) => patchData(found.node.id, p)} />
            ) : (
              <LessonPanel node={found.node} module={found.parent} onPatch={(p) => patchData(found.node.id, p)} />
            )}
          </Card>
        </div>
      </div>

      <section className="st-section" style={{ marginTop: 'var(--s-6)' }} aria-label="Tabs">
        <header className="st-section-head">
          <h2 className="t-h2">Tabs</h2>
          <p className="t-muted">What learners see along the top, in this order. Review and Notes come by themselves.</p>
        </header>
        <Card padding="md">
          <div className="ed-list">
            {tabs.map((t, i) => {
              const page = isPageTab(t.id)
              const fixed = t.id === 'learn' || t.id === 'practise'
              const set = (p: Partial<OutlineTab>): void => setTabs(tabs.map((x) => (x.id === t.id ? { ...x, ...p } : x)))
              return (
                <div key={t.id} className="ed-tabrow is-outline">
                  <Input aria-label={page ? `Page ${i + 1} name` : `Name of ${SECTION_LABEL[t.id as PackSectionId]}`} maxLength={MAX_TAB_LABEL} value={t.label} invalid={page && !t.label.trim()} placeholder={page ? 'Page name' : SECTION_LABEL[t.id as PackSectionId]} onChange={(e) => set({ label: e.target.value })} />
                  {page ? <Input aria-label={`What page ${i + 1} holds`} value={t.summary ?? ''} invalid={!(t.summary ?? '').trim()} placeholder="What it holds" onChange={(e) => set({ summary: e.target.value })} /> : <span />}
                  <div className="ed-slots">
                    <IconButton icon={<ArrowUp size={14} />} label="Move up" size="sm" disabled={i === 0} onClick={() => moveTab(i, -1)} />
                    <IconButton icon={<ArrowDown size={14} />} label="Move down" size="sm" disabled={i === tabs.length - 1} onClick={() => moveTab(i, 1)} />
                    {!fixed ? <IconButton icon={<Trash2 size={14} />} label={`Remove ${t.label || 'tab'}`} size="sm" onClick={() => setTabs(tabs.filter((x) => x.id !== t.id))} /> : <span />}
                  </div>
                </div>
              )
            })}
          </div>
          <div className="u-row" style={{ marginTop: 'var(--s-3)', flexWrap: 'wrap' }}>
            {!tabs.some((t) => t.id === 'interview') && <Button size="sm" icon={<Plus size={14} />} disabled={!withOpenQuestions(toModules(tree))} title={withOpenQuestions(toModules(tree)) ? undefined : 'Needs explain or diagnose questions'} onClick={() => setTabs([...tabs, { id: 'interview', label: SECTION_LABEL.interview }])}>Add interview</Button>}
            {!tabs.some((t) => t.id === 'reference') && <Button size="sm" icon={<Plus size={14} />} onClick={() => setTabs([...tabs, { id: 'reference', label: SECTION_LABEL.reference }])}>Add reference</Button>}
            <Button size="sm" icon={<FilePlus2 size={14} />} disabled={tabs.filter((t) => isPageTab(t.id)).length >= MAX_PAGES} onClick={() => setTabs([...tabs, { id: `page:${uniqueId('page', tabs.map((t) => t.id.slice(5)))}`, label: '', summary: '' }])}>Add a page</Button>
          </div>
        </Card>
      </section>

      <section className="st-section" style={{ marginTop: 'var(--s-6)' }} aria-label="Tools">
        <header className="st-section-head">
          <div className="u-row" style={{ justifyContent: 'space-between', alignItems: 'flex-end', gap: 'var(--s-4)', flexWrap: 'wrap' }}>
            <div style={{ flex: '1 1 360px', maxWidth: 640 }}>
              <h2 className="t-h2">Tools</h2>
              <p className="t-muted">What the learner works with besides reading and quizzes. Keep it empty when the subject is all knowledge. Each tool you keep can get practice items in the modules above.</p>
            </div>
            <div className="u-row">
              <Button size="sm" icon={<Plus size={14} />} onClick={() => setCatalogOpen(true)}>Add a tool</Button>
              <Button size="sm" icon={<Sparkles size={14} />} onClick={() => addCustom()}>Describe a custom tool</Button>
            </div>
          </div>
        </header>
        <div className="u-stack" style={{ marginBottom: 'var(--s-4)' }}>
          <ToolLimitsNote />
          <ToolIdeaChips onPick={(i) => addCustom(i)} />
        </div>
        {instruments.length === 0 ? (
          <p className="t-muted t-small st-tools-empty">No tools chosen. Practice will be flash cards, questions and diagnoses.</p>
        ) : (
          <div className="st-tools">
            {instruments.map((u) => {
              const spec = specs.find((c) => c.id === u.id)
              const native = isNativeInstrumentId(u.id) ? INSTRUMENT_INFO[u.id] : null
              return (
                <Card key={u.id} padding="md" className="st-tool">
                  <div className="st-tool-head">
                    <span className="st-tool-icon"><PackIcon name={instrumentIconName(u.id)} size={17} /></span>
                    <div className="u-grow">
                      <div className="st-tool-title">{spec ? spec.title || 'Custom tool' : titleOf(u.id)} {spec ? <Badge tone="info" icon={<Sparkles size={11} />}>Written for this pack</Badge> : native && <Badge>{native.grading === 'computed' ? 'Checked by the app' : native.grading === 'compared' ? 'Compared with a reference' : native.grading === 'judged' ? 'Judged' : 'Self-rated'}</Badge>}</div>
                      {native && <div className="t-xs t-muted">{native.description}</div>}
                    </div>
                    <IconButton icon={<Trash2 size={14} />} label={`Remove ${titleOf(u.id)}`} size="sm" onClick={() => removeTool(u.id)} />
                  </div>
                  {spec ? (
                    <div className="u-stack">
                      <Field label="Name">{(id) => <Input id={id} value={spec.title} onChange={(e) => patchSpec(spec.id, { title: e.target.value })} maxLength={60} />}</Field>
                      <Field label="What it does" hint="What the tool shows, what the learner does with it, and how the result is checked.">{(id) => <Textarea id={id} rows={3} value={spec.spec} onChange={(e) => patchSpec(spec.id, { spec: e.target.value })} />}</Field>
                      <Field label="Checked how?">
                        {(id) => (
                          <Select id={id} value={spec.grading} onChange={(e) => patchSpec(spec.id, { grading: e.target.value as OutlineCustomSpec['grading'] })} options={[{ value: 'computed', label: 'The tool scores it' }, { value: 'judged', label: 'Judged against a rubric' }, { value: 'self', label: 'The learner rates it' }]} />
                        )}
                      </Field>
                    </div>
                  ) : (
                    <Field label="Why this pack uses it">{(id) => <Input id={id} value={u.purpose} onChange={(e) => setTools(instruments.map((x) => (x.id === u.id ? { ...x, purpose: e.target.value } : x)), specs)} />}</Field>
                  )}
                </Card>
              )
            })}
          </div>
        )}
        <CatalogModal open={catalogOpen} onClose={() => setCatalogOpen(false)} have={instruments.map((u) => u.id)} onAdd={addNative} />
      </section>

      <section className="st-section" style={{ marginTop: 'var(--s-6)' }}>
        <header className="st-section-head">
          <h2 className="t-h2">Name and look</h2>
          <p className="t-muted">How the pack appears in your library. You can change all of this later in the editor.</p>
        </header>
        <div className="st-identity">
          <div className="st-identity-fields">
            <Field label="Title">{(id) => <Input id={id} value={outline.title} invalid={!outline.title.trim()} onChange={(e) => setMeta({ title: e.target.value })} maxLength={80} />}</Field>
            <Field label="Subtitle">{(id) => <Input id={id} value={outline.subtitle} onChange={(e) => setMeta({ subtitle: e.target.value })} maxLength={120} />}</Field>
            <div>
              <div className="st-label">Icon</div>
              <div className="st-icons" role="radiogroup" aria-label="Icon">
                {ICON_CHOICES.map((n) => (
                  <button key={n} type="button" role="radio" aria-checked={outline.icon === n} aria-label={n} title={n} className={cx('st-icon-btn', outline.icon === n && 'is-on')} onClick={() => setMeta({ icon: n })}>
                    <PackIcon name={n} size={17} />
                  </button>
                ))}
              </div>
            </div>
            <div>
              <div className="st-label">Colour</div>
              <div className="st-swatches" role="radiogroup" aria-label="Accent colour">
                {ACCENTS.map((c) => (
                  <button key={c} type="button" role="radio" aria-checked={outline.accent.toLowerCase() === c} aria-label={c} className={cx('st-swatch', outline.accent.toLowerCase() === c && 'is-on')} style={{ background: c }} onClick={() => setMeta({ accent: c })} />
                ))}
              </div>
            </div>
          </div>
          <div className="st-identity-preview">
            <div className="st-label">Preview</div>
            <PackCardPreview title={outline.title} subtitle={outline.subtitle} icon={outline.icon} accent={outline.accent} lessons={totals.lessons} items={totals.items} />
          </div>
        </div>
      </section>
    </div>
  )
}

function ModulePanel({ node, instruments, onPatch }: { node: N; instruments: { id: string; label: string }[]; onPatch: (p: Partial<Extract<NData, { kind: 'module' }>>) => void }): JSX.Element {
  const d = node.data as Extract<NData, { kind: 'module' }>
  const plan = d.plan as Record<string, number | undefined>
  return (
    <div className="u-stack">
      <div>
        <div className="t-eyebrow">Module</div>
        <h3 className="st-sel-title">{node.label}</h3>
      </div>
      <Field label="What this module covers">
        {(id) => <Textarea id={id} rows={3} value={d.summary} onChange={(e) => onPatch({ summary: e.target.value })} />}
      </Field>
      <div>
        <div className="st-label">Practice items to write <span className="st-total-chip">{planTotal(d.plan)} total</span></div>
        <ul className="st-plan">
          {ITEM_TYPES.map((t) => (
            <li key={t.type}>
              <div className="st-plan-name"><span>{t.label}</span><small>{t.hint}</small></div>
              <NumberStepper label={`${t.label} count`} value={d.plan[t.type] ?? 0} min={0} max={40} onChange={(n) => onPatch({ plan: { ...d.plan, [t.type]: n } })} />
            </li>
          ))}
          {instruments.map((u) => (
            <li key={u.id}>
              <div className="st-plan-name"><span>{u.label}</span><small>Tool items</small></div>
              <NumberStepper label={`${u.label} count`} value={plan[`instrument:${u.id}`] ?? 0} min={0} max={40} onChange={(n) => onPatch({ plan: { ...d.plan, [`instrument:${u.id}`]: n } })} />
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

function LessonPanel({ node, module, onPatch }: { node: N; module: N | null; onPatch: (p: Partial<Extract<NData, { kind: 'lesson' }>>) => void }): JSX.Element {
  const d = node.data as Extract<NData, { kind: 'lesson' }>
  return (
    <div className="u-stack">
      <div>
        <div className="t-eyebrow">Lesson{module ? ` in ${module.label}` : ''}</div>
        <h3 className="st-sel-title">{node.label}</h3>
      </div>
      <Field label="What this lesson teaches">
        {(id) => <Textarea id={id} rows={4} value={d.summary} onChange={(e) => onPatch({ summary: e.target.value })} />}
      </Field>
      <div className="u-row">
        <span className="st-label" style={{ margin: 0 }}>Reading time</span>
        <NumberStepper label="Minutes" value={d.minutes} min={1} max={60} onChange={(n) => onPatch({ minutes: n })} />
        <span className="t-muted t-small">minutes</span>
      </div>
    </div>
  )
}
