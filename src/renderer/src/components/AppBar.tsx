import { ChevronRight, PanelRight, Search } from 'lucide-react'
import { PackIcon } from '../lib/icons'
import { link, type Route } from '../lib/router'
import { usePacks } from '../lib/study'
import { Badge, IconButton, Kbd, Ring } from '../ui'

const TITLES: Record<string, string> = { library: 'Library', studio: 'Pack Studio', settings: 'Settings', notfound: 'Not found' }

export function AppBar(props: { route: Route; tutorOpen: boolean; onToggleTutor: () => void; onPalette: () => void }): JSX.Element {
  const { route, tutorOpen, onToggleTutor, onPalette } = props
  const packs = usePacks()
  const pack = route.name === 'pack' || (route.name === 'studio' && route.packId) ? packs.data?.find((p) => p.manifest.id === route.packId) : undefined
  const isPack = route.name === 'pack'
  return (
    <header className="appbar">
      <div className="appbar-title">
        {pack ? (
          <>
            <a href={link('/')} className="crumb">Library</a>
            <ChevronRight size={14} className="crumb-sep" />
            <span className="appbar-pack-icon" style={{ ['--pack-accent' as string]: pack.manifest.accent }}>
              <PackIcon name={pack.manifest.icon} size={14} />
            </span>
            <span className="appbar-pack-title">{pack.manifest.title}</span>
            {isPack && (
              <span className="appbar-ready" title="Readiness: 30% lessons read, 70% mastery of practice items">
                <Ring value={pack.progress.readiness} size={26} stroke={3.5} color={pack.manifest.accent}>{false}</Ring>
                <span className="appbar-ready-text"><strong>{Math.round(pack.progress.readiness * 100)}%</strong> ready</span>
                {pack.progress.dueNow > 0 && <Badge tone="accent">{pack.progress.dueNow} due</Badge>}
              </span>
            )}
          </>
        ) : (
          <span className="appbar-page-title">{TITLES[route.name] ?? ''}</span>
        )}
      </div>
      <span className="u-spacer" />
      <button className="palette-trigger" onClick={onPalette} aria-label="Open command palette">
        <Search size={14} />
        <span>Search or jump to…</span>
        <Kbd keys="Ctrl K" />
      </button>
      {isPack && <IconButton icon={<PanelRight size={17} />} label="Toggle tutor (Ctrl /)" active={tutorOpen} onClick={onToggleTutor} />}
    </header>
  )
}
