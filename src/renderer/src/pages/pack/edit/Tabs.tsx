import { ArrowDown, ArrowUp, FilePlus2, Pencil, Save, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import type { Pack, PackPage, PackSectionId, PackTabDef, PackTabId } from '../../../../../shared/pack'
import { MAX_PAGES, MAX_TAB_LABEL, SECTION_LABEL, allTabs, isPageTab, pageTab } from '../../../../../shared/tabs'
import { errMsg } from '../../../lib/format'
import { invalidatePack } from '../../../lib/study'
import { Badge, Button, Card, Checkbox, IconButton, Input, MarkdownView, SegmentedControl, Textarea, cx, useToast } from '../../../ui'
import { uniqueId } from '../../studio/common'
import { ConfirmModal, SectionTitle, useDirtyGuard, type SectionProps } from './common'

const WHY_EMPTY: Partial<Record<PackSectionId, string>> = {
  learn: 'Shows when the pack has lessons',
  practise: 'Shows when the pack has practice items',
  review: 'Shows when the pack has practice items',
  interview: 'Needs explain or diagnose questions',
  reference: 'Shows when the pack has reference entries',
  sandbox: 'Shows for packs that use SQL'
}

/** The pack's tabs: name, show or hide, order, and the pack's own pages. Overview comes first and Edit last, so neither is listed. */
export function Tabs({ pack, packId, onDirty }: SectionProps & { pack: Pack }): JSX.Element {
  const toast = useToast()
  const start = (): PackTabDef[] => allTabs(pack).map((t) => ({ id: t.id, ...(t.label !== (isPageTab(t.id) ? t.label : SECTION_LABEL[t.id as PackSectionId]) ? { label: t.label } : {}), ...(t.hidden ? { hidden: true } : {}) }))
  const [baseRows, setBaseRows] = useState<PackTabDef[]>(start)
  const [rows, setRows] = useState<PackTabDef[]>(baseRows)
  const [basePages, setBasePages] = useState<PackPage[]>(pack.pages ?? [])
  const [pages, setPages] = useState<PackPage[]>(basePages)
  const [open, setOpen] = useState<string | null>(null)
  const [mode, setMode] = useState<'write' | 'preview'>('write')
  const [del, setDel] = useState<PackPage | null>(null)
  const [saving, setSaving] = useState(false)

  const dirty = JSON.stringify([rows, pages]) !== JSON.stringify([baseRows, basePages])
  useDirtyGuard(dirty, onDirty)
  const sig = JSON.stringify([pack.manifest.tabs, pack.pages, pack.lessons.length > 0, pack.items.length > 0, pack.cheatsheet.length > 0])
  useEffect(() => {
    if (dirty) return
    const r = start()
    setBaseRows(r); setRows(r); setBasePages(pack.pages ?? []); setPages(pack.pages ?? [])
  }, [sig]) // eslint-disable-line react-hooks/exhaustive-deps

  const info = useMemo(() => new Map(allTabs({ manifest: { goal: pack.manifest.goal, capabilities: pack.manifest.capabilities, tabs: rows }, lessons: pack.lessons, items: pack.items, cheatsheet: pack.cheatsheet, pages }).map((t) => [t.id, t])), [rows, pages, pack])
  const shown = rows.filter((r) => info.has(r.id) && !(r.id === 'sandbox' && info.get(r.id)?.empty))
  const set = (id: string, p: Partial<PackTabDef>): void => setRows((r) => r.map((x) => (x.id === id ? { ...x, ...p } : x)))
  const move = (id: string, d: number): void => setRows((r) => {
    const vis = r.filter((x) => shown.some((s) => s.id === x.id))
    const a = r.findIndex((x) => x.id === id), b = r.findIndex((x) => x.id === vis[vis.indexOf(r[a]) + d]?.id)
    if (a < 0 || b < 0) return r
    const n = [...r]
    ;[n[a], n[b]] = [n[b], n[a]]
    return n
  })
  const setPage = (id: string, p: Partial<PackPage>): void => setPages((l) => l.map((x) => (x.id === id ? { ...x, ...p } : x)))
  const addPage = (): void => {
    const id = uniqueId('new-page', pages.map((p) => p.id))
    setPages((l) => [...l, { id, title: 'New page', bodyMd: '' }])
    setRows((r) => [...r, { id: pageTab(id) }])
    setOpen(id)
    setMode('write')
  }
  const removePage = (p: PackPage): void => {
    setPages((l) => l.filter((x) => x.id !== p.id))
    setRows((r) => r.filter((x) => x.id !== pageTab(p.id)))
    if (open === p.id) setOpen(null)
    setDel(null)
  }
  const save = async (): Promise<void> => {
    if (pages.some((p) => !p.title.trim())) { toast.error('Every page needs a name'); return }
    setSaving(true)
    try {
      const saved = new Set(basePages.map((p) => p.id))
      const taken = new Set(pages.filter((p) => saved.has(p.id)).map((p) => p.id))
      const ids = new Map<PackTabId, PackTabId>()
      for (const p of pages) {
        const id = saved.has(p.id) ? p.id : uniqueId(p.title.trim() || 'page', taken)
        taken.add(id)
        ids.set(pageTab(p.id), pageTab(id))
      }
      const out = rows.map((r) => ({ id: ids.get(r.id) ?? r.id, ...(r.label?.trim() && !isPageTab(r.id) && r.label.trim() !== SECTION_LABEL[r.id as PackSectionId] ? { label: r.label.trim() } : {}), ...(r.hidden ? { hidden: true } : {}) }))
      const outPages = pages.map((p) => ({ ...p, id: ids.get(pageTab(p.id))!.slice(5), title: p.title.trim() }))
      setOpen(null)
      await window.study.saveTabs(packId, out, outPages)
      setBaseRows(out); setRows(out); setBasePages(outPages); setPages(outPages)
      invalidatePack(packId)
      toast.success('Tabs saved')
    } catch (e) {
      toast.error('Could not save', errMsg(e))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="ed-pane">
      <div className="ed-form-head">
        <div>
          <div className="t-eyebrow">Tabs</div>
          <h2 className="ed-form-title">What learners see along the top</h2>
          <p className="t-muted t-small">Rename, reorder or hide tabs, or add pages of your own. Overview always comes first.</p>
        </div>
        <div className="u-row">
          {dirty && <Badge tone="warn" dot>Unsaved</Badge>}
          <Button icon={<FilePlus2 size={15} />} disabled={pages.length >= MAX_PAGES} onClick={addPage}>Add a page</Button>
          <Button variant="primary" icon={<Save size={15} />} loading={saving} disabled={!dirty} onClick={() => void save()}>Save tabs</Button>
        </div>
      </div>

      <Card padding="lg">
        <div className="ed-list">
          {shown.map((r, i) => {
            const t = info.get(r.id)!
            const page = isPageTab(r.id) ? pages.find((p) => pageTab(p.id) === r.id) : undefined
            const isOpen = !!page && open === page.id
            return (
              <div key={r.id}>
                <div className="ed-tabrow">
                  <Input
                    aria-label={`Name of ${page ? page.title : SECTION_LABEL[r.id as PackSectionId]}`}
                    maxLength={MAX_TAB_LABEL}
                    value={page ? page.title : (r.label ?? SECTION_LABEL[r.id as PackSectionId])}
                    invalid={!!page && !page.title.trim()}
                    placeholder={page ? 'Page name' : SECTION_LABEL[r.id as PackSectionId]}
                    onChange={(e) => (page ? setPage(page.id, { title: e.target.value }) : set(r.id, { label: e.target.value }))}
                  />
                  <Checkbox checked={!t.hidden} disabled={t.empty && !t.hidden} aria-label={`Show ${t.label}`} label="Show" onChange={(on) => set(r.id, { hidden: on ? undefined : true })} />
                  <div className="ed-slots">
                    {page ? <IconButton icon={<Pencil size={14} />} label={isOpen ? 'Close page' : 'Write page'} size="sm" onClick={() => setOpen(isOpen ? null : page.id)} /> : <span />}
                    {page ? <IconButton icon={<Trash2 size={14} />} label="Delete page" size="sm" onClick={() => setDel(page)} /> : <span />}
                    <IconButton icon={<ArrowUp size={14} />} label="Move up" size="sm" disabled={i === 0} onClick={() => move(r.id, -1)} />
                    <IconButton icon={<ArrowDown size={14} />} label="Move down" size="sm" disabled={i === shown.length - 1} onClick={() => move(r.id, 1)} />
                  </div>
                  <span className="ed-tabrow-why">{t.empty ? (WHY_EMPTY[r.id as PackSectionId] ?? 'Nothing here yet') : ''}</span>
                </div>
                {page && isOpen && (
                  <div className="u-stack ed-tabpage">
                    <SectionTitle title="Page text" hint="Markdown, like a lesson." actions={<SegmentedControl size="sm" ariaLabel="Page view" value={mode} onChange={setMode} options={[{ value: 'write', label: 'Write' }, { value: 'preview', label: 'Preview' }]} />} />
                    <div className={cx('ed-md', 'is-write')}>
                      {mode === 'write' ? <Textarea mono rows={14} aria-label={`${page.title} in Markdown`} value={page.bodyMd} placeholder={'## Heading\n\nWrite the page here...'} onChange={(e) => setPage(page.id, { bodyMd: e.target.value })} /> : <div className="ed-md-out">{page.bodyMd.trim() ? <MarkdownView prose source={page.bodyMd} /> : <p className="t-muted t-small">Nothing to preview yet.</p>}</div>}
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </Card>

      <ConfirmModal open={!!del} title="Delete this page?" body={<>The page <strong>{del?.title}</strong> and its text will be removed when you save.</>} confirm="Delete page" danger onConfirm={() => del && removePage(del)} onClose={() => setDel(null)} />
    </div>
  )
}
