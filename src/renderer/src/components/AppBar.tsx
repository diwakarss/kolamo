import { PanelRight } from 'lucide-react'
import { PackActions } from '../pages/pack/learn/PackActions'
import { tabPlace } from '../lib/place'
import { navigate, paths, type PackTab, type Route } from '../lib/router'
import { usePacks } from '../lib/study'
import { IconButton, Tabs, type TabItem } from '../ui'

/** The one bar above a pack: its name, its tabs, the tutor and the pack menu. Screens outside a pack have no bar. */
export function AppBar(props: { route: Route; tutorOpen: boolean; onToggleTutor: () => void }): JSX.Element | null {
  const { route, tutorOpen, onToggleTutor } = props
  const packs = usePacks()
  const pack = packs.data?.find((p) => p.manifest.id === route.packId)
  if (route.name !== 'pack') return null
  const packId = route.packId as string
  const tab = route.tab ?? 'overview'
  const due = pack?.progress.dueNow ?? 0
  const items: TabItem[] = [
    { id: 'overview', label: 'Overview' },
    { id: 'learn', label: 'Learn' },
    { id: 'practise', label: 'Practise' },
    { id: 'review', label: 'Review', badge: due > 0 ? due : undefined },
    { id: 'interview', label: 'Interview' },
    { id: 'reference', label: 'Reference' },
    { id: 'notes', label: 'Notes' },
    { id: 'sandbox', label: 'Sandbox', hidden: !pack?.manifest.capabilities.includes('sql') },
    // The editor lives in the pack menu; its tab shows only while it is open.
    { id: 'edit', label: 'Edit', hidden: tab !== 'edit' }
  ]
  // A tab opens where it was left. Clicking the tab you are on goes to its front page.
  const open = (id: string): void => {
    const t = id as PackTab
    navigate(t === tab ? paths.pack(packId, t) : tabPlace(packId, t))
  }
  return (
    <header className="appbar" style={{ ['--pack-accent' as string]: pack?.manifest.accent }}>
      <span className="appbar-pack-title" title={pack?.manifest.title}>{pack?.manifest.title}</span>
      <Tabs items={items} value={tab} onChange={open} ariaLabel="Pack sections" />
      <span className="u-spacer" />
      <IconButton icon={<PanelRight size={17} />} label="Toggle tutor (Ctrl /)" active={tutorOpen} onClick={onToggleTutor} />
      {pack && <PackActions pack={pack} />}
    </header>
  )
}
