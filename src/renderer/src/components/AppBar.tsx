import { PanelRight } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { packTabs, SECTION_LABEL } from '../../../shared/tabs'
import { PackActions } from '../pages/pack/learn/PackActions'
import { tabKey, tabPlace, type TabKey } from '../lib/place'
import { navigate, paths, type PackTab, type Route } from '../lib/router'
import { usePack, usePacks } from '../lib/study'
import { IconButton, Tabs, type TabItem } from '../ui'

/** The one bar above a pack: its name, its tabs, the tutor and the pack menu. Screens outside a pack have no bar. */
export function AppBar(props: { route: Route; tutorOpen: boolean; onToggleTutor: () => void }): JSX.Element | null {
  const { route, tutorOpen, onToggleTutor } = props
  const packs = usePacks()
  const summary = packs.data?.find((p) => p.manifest.id === route.packId)
  const full = usePack(route.name === 'pack' ? route.packId : undefined).data
  const pack = summary ?? full
  // Fade the clipped edge of the tab list while it overflows (data-fade on the list drives the mask in app.css).
  const bar = useRef<HTMLElement>(null)
  useEffect(() => {
    const el = bar.current?.querySelector<HTMLElement>('.ui-tabs')
    if (!el) return
    const measure = (): void => {
      const over = el.scrollWidth - el.clientWidth > 1
      const fade = !over ? '' : el.scrollLeft <= 1 ? 'end' : el.scrollLeft + el.clientWidth >= el.scrollWidth - 1 ? 'start' : 'both'
      if (fade) el.dataset.fade = fade
      else delete el.dataset.fade
    }
    measure()
    el.addEventListener('scroll', measure, { passive: true })
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    ro?.observe(el)
    for (const c of el.children) ro?.observe(c)
    return () => { el.removeEventListener('scroll', measure); ro?.disconnect() }
  }, [route.name, full, summary, route.tab, route.subId])
  if (route.name !== 'pack') return null
  const packId = route.packId as string
  const tab = route.tab ?? 'overview'
  const key = tabKey(route)
  const due = summary?.progress.dueNow ?? 0
  // The tabs follow the pack. Until it has loaded only the open one shows, so the bar does not flash tabs that then vanish.
  const own: TabItem[] = full
    ? packTabs(full).map((t) => ({ id: t.id, label: t.label, badge: t.id === 'review' && due > 0 ? due : undefined }))
    : key === 'overview' || key === 'edit' || key.startsWith('page:') || !summary ? [] : [{ id: key, label: summary.manifest.tabs?.find((t) => t.id === key)?.label || SECTION_LABEL[key as keyof typeof SECTION_LABEL] }]
  const items: TabItem[] = [
    { id: 'overview', label: 'Overview' },
    ...own,
    // The editor lives in the pack menu; its tab shows only while it is open.
    { id: 'edit', label: 'Edit', hidden: tab !== 'edit' }
  ]
  // A tab opens where it was left. Clicking the tab you are on goes to its front page.
  const open = (id: string): void => {
    const k = id as TabKey
    if (k === 'overview') return navigate(paths.pack(packId))
    navigate(k === key ? (k.startsWith('page:') ? paths.pack(packId, 'page', k.slice(5)) : paths.pack(packId, k as PackTab)) : tabPlace(packId, k))
  }
  return (
    <header className="appbar" ref={bar} style={{ ['--pack-accent' as string]: pack?.manifest.accent }}>
      <span className="appbar-pack-title" title={pack?.manifest.title}>{pack?.manifest.title}</span>
      <Tabs items={items} value={key} onChange={open} ariaLabel="Pack sections" />
      <span className="u-spacer" />
      <IconButton icon={<PanelRight size={17} />} label="Toggle tutor (Ctrl /)" active={tutorOpen} onClick={onToggleTutor} />
      {pack && <PackActions pack={pack} />}
    </header>
  )
}
