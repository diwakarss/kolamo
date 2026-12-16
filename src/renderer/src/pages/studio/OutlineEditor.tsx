import { useMemo, useState } from 'react'
import type { OutlineModule, PackOutline } from '../../../../shared/pack'
import { PackIcon } from '../../lib/icons'
import { Card, Field, Input, Textarea, Tree, cx, type TreeNode } from '../../ui'
import { ACCENTS, ICON_CHOICES, ITEM_TYPES, MIN_PER_ITEM, estimateCalls, estimateTime, NumberStepper, PackCardPreview, fmtHours, uid, type GenItemType } from './common'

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

export interface OutlineTotals { modules: number; lessons: number; items: number; byType: Record<GenItemType, number>; hours: number }
export function outlineTotals(modules: OutlineModule[]): OutlineTotals {
  const byType: Record<GenItemType, number> = { recall: 0, mcq: 0, explain: 0, diagnose: 0, sequence: 0 }
  let lessons = 0
  let minutes = 0
  for (const m of modules) {
    lessons += m.lessons.length
    minutes += m.lessons.reduce((a, l) => a + l.minutes, 0)
    for (const t of ITEM_TYPES) byType[t.type] += m.itemPlan[t.type] ?? 0
  }
  const items = Object.values(byType).reduce((a, b) => a + b, 0)
  return { modules: modules.length, lessons, items, byType, hours: (minutes + items * MIN_PER_ITEM) / 60 }
}

export function outlineProblems(o: PackOutline): string[] {
  const out: string[] = []
  if (!o.title.trim()) out.push('The pack needs a title.')
  if (o.modules.length === 0) out.push('Add at least one module.')
  for (const m of o.modules) {
    if (m.lessons.length === 0) out.push(`Module "${m.title}" has no lessons.`)
    if (m.lessons.some((l) => !l.title.trim())) out.push(`A lesson in "${m.title}" has no title.`)
  }
  return out
}

export function OutlineEditor(props: { outline: PackOutline; onChange: (o: PackOutline) => void }): JSX.Element {
  const { outline, onChange } = props
  const [tree, setTree] = useState<N[]>(() => toTree(outline))
  const [sel, setSel] = useState<string | null>(() => outline.modules[0]?.id ?? null)

  const emit = (next: N[]): void => {
    setTree(next)
    onChange({ ...outline, modules: toModules(next) })
  }
  const totals = useMemo(() => outlineTotals(toModules(tree)), [tree])
  const est = useMemo(() => estimateTime(estimateCalls(toModules(tree).map((m) => ({ lessons: m.lessons.length, items: Object.values(m.itemPlan).reduce<number>((a, b) => a + (b ?? 0), 0) })))), [tree])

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

  const modCount = tree.length
  const setMeta = (p: Partial<PackOutline>): void => onChange({ ...outline, ...p, modules: toModules(tree) })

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
              if (d.kind === 'module') return <span className="st-meta">{n.children?.length ?? 0} lessons · {planTotal(d.plan)} items</span>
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
              <ModulePanel node={found.node} onPatch={(p) => patchData(found.node.id, p)} />
            ) : (
              <LessonPanel node={found.node} module={found.parent} onPatch={(p) => patchData(found.node.id, p)} />
            )}
          </Card>
        </div>
      </div>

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

function ModulePanel({ node, onPatch }: { node: N; onPatch: (p: Partial<Extract<NData, { kind: 'module' }>>) => void }): JSX.Element {
  const d = node.data as Extract<NData, { kind: 'module' }>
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
