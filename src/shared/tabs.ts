// Which tabs a pack has. Pure, shared by the tab bar, the palette, the editor, Pack Studio and validation.
// A pack shows a tab only when it has something for it; `manifest.tabs` lets a pack reorder, rename or hide them and
// place its own pages among them.
import type { Pack, PackManifest, PackPage, PackSectionId, PackTabDef, PackTabId, OutlineTab } from './pack'

/** The app's own sections, in their default order. Overview always comes first and is not listed. */
export const SECTION_IDS: PackSectionId[] = ['learn', 'practise', 'review', 'interview', 'reference', 'notes', 'sandbox']
export const SECTION_LABEL: Record<PackSectionId, string> = {
  learn: 'Learn', practise: 'Practise', review: 'Review', interview: 'Interview', reference: 'Reference', notes: 'Notes', sandbox: 'Sandbox'
}
/** Sections Pack Studio can plan. Review, Notes and Sandbox follow from the pack. */
export const OUTLINE_SECTIONS: PackSectionId[] = ['learn', 'practise', 'interview', 'reference']
export const MAX_TAB_LABEL = 24
export const MAX_PAGES = 6

type TabSource = { manifest: Pick<PackManifest, 'goal' | 'capabilities' | 'tabs'> } & Pick<Pack, 'lessons' | 'items' | 'cheatsheet' | 'pages'>

export const isPageTab = (id: string): id is `page:${string}` => id.startsWith('page:')
export const pageTab = (pageId: string): PackTabId => `page:${pageId}`
export const isTabId = (id: unknown): id is PackTabId => typeof id === 'string' && ((SECTION_IDS as string[]).includes(id) || /^page:[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id))
const hasSql = (p: TabSource): boolean => p.manifest.capabilities.includes('sql')

/** Whether the pack has anything to show in a section. */
export function hasContent(pack: TabSource, id: PackTabId): boolean {
  if (isPageTab(id)) return (pack.pages ?? []).some((p) => pageTab(p.id) === id)
  switch (id) {
    case 'learn': return pack.lessons.length > 0
    case 'practise':
    case 'review': return pack.items.length > 0
    case 'interview': return pack.items.some((i) => i.type === 'explain' || i.type === 'diagnose')
    case 'reference': return pack.cheatsheet.length > 0 || hasSql(pack)
    case 'sandbox': return hasSql(pack)
    default: return true
  }
}

/** Shown unless the pack says otherwise. Mock interviews are for packs that prepare for one; others can switch them on. */
const shownByDefault = (pack: TabSource, id: PackTabId): boolean => id !== 'interview' || pack.manifest.goal === 'interview'

export interface PackTabInfo {
  id: PackTabId
  label: string
  /** Switched off by the pack (or off by default). */
  hidden: boolean
  /** The pack has nothing for this tab yet, so it is not shown. */
  empty: boolean
}

/** Every tab a pack could have, in its order: the listed ones first, each unlisted one after its usual neighbour. */
export function allTabs(pack: TabSource): PackTabInfo[] {
  const pages: PackPage[] = pack.pages ?? []
  const defs = new Map<PackTabId, PackTabDef>()
  for (const d of pack.manifest.tabs ?? []) if (isTabId(d.id) && !defs.has(d.id)) defs.set(d.id, d)
  const usual: PackTabId[] = [...SECTION_IDS.slice(0, 5), ...pages.map((p) => pageTab(p.id)), 'notes', 'sandbox']
  const order = [...defs.keys()].filter((id) => usual.includes(id))
  usual.forEach((id, i) => {
    if (order.includes(id)) return
    let at = 0
    for (const before of usual.slice(0, i)) at = Math.max(at, order.indexOf(before) + 1)
    order.splice(at, 0, id)
  })
  return order.map((id) => {
    const d = defs.get(id)
    const label = isPageTab(id) ? (pages.find((p) => pageTab(p.id) === id)?.title ?? id) : d?.label?.trim() || SECTION_LABEL[id as PackSectionId]
    return { id, label, hidden: d ? !!d.hidden : !shownByDefault(pack, id), empty: !hasContent(pack, id) }
  })
}

/** The tabs to show, after Overview. */
export const packTabs = (pack: TabSource): PackTabInfo[] => allTabs(pack).filter((t) => !t.hidden && !t.empty)
export const hasTab = (pack: TabSource, id: PackTabId): boolean => packTabs(pack).some((t) => t.id === id)

/** Cleans a stored or imported tab list. Null when there is nothing usable in it. */
export function cleanTabs(raw: unknown, pageIds: Iterable<string>): PackTabDef[] | null {
  if (!Array.isArray(raw)) return null
  const pages = new Set([...pageIds].map(pageTab))
  const out: PackTabDef[] = []
  for (const r of raw as unknown[]) {
    const d = r as Partial<PackTabDef> | null
    const id = d?.id
    if (!isTabId(id) || out.some((x) => x.id === id) || (isPageTab(id) && !pages.has(id))) continue
    const label = typeof d?.label === 'string' ? d.label.replace(/\s+/g, ' ').trim().slice(0, MAX_TAB_LABEL) : ''
    out.push({ id, ...(label && !isPageTab(id) && label !== SECTION_LABEL[id as PackSectionId] ? { label } : {}), ...(d?.hidden ? { hidden: true } : {}) })
  }
  return out.length ? out : null
}

/** The manifest tab list for an outline. A section the outline left out stays out, even where the goal would show it. */
export function tabsFromOutline(tabs: OutlineTab[]): PackTabDef[] {
  const out: PackTabDef[] = tabs.map((t) => ({ id: t.id, ...(!isPageTab(t.id) && t.label.trim() && t.label.trim() !== SECTION_LABEL[t.id as PackSectionId] ? { label: t.label.trim().slice(0, MAX_TAB_LABEL) } : {}) }))
  for (const id of ['interview', 'reference'] as const) if (!tabs.some((t) => t.id === id)) out.push({ id, hidden: true })
  return out
}
