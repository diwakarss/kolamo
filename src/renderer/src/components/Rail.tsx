import { ChevronsLeft, ChevronsRight, Home, Search, Settings as SettingsIcon, Sparkles } from 'lucide-react'
import { APP_NAME } from '../../../shared/pack'
import { PackIcon } from '../lib/icons'
import { packPlace } from '../lib/place'
import { link, paths, type Route } from '../lib/router'
import { usePacks } from '../lib/study'
import { Kbd, Tooltip, cx } from '../ui'
import { JobsTray } from './JobsTray'

/** Four dots and one closed line: the smallest kolam. */
function Mark(): JSX.Element {
  return (
    <svg className="rail-logo" viewBox="0 0 28 28" aria-hidden="true">
      <path d="M14 2.5c4 0 4.5 4 7 6.500s4.500 3 4.500 5-2 2.500-4.500 5-3 6.500-7 6.500-4.500-4-7-6.500-4.500-3-4.500-5 2-2.500 4.500-5 3-6.500 7-6.500Z" />
      <circle cx="14" cy="8" r="1.700" /><circle cx="14" cy="20" r="1.700" /><circle cx="8" cy="14" r="1.700" /><circle cx="20" cy="14" r="1.700" />
    </svg>
  )
}

export function Rail(props: { route: Route; collapsed: boolean; onToggle: () => void; onPalette: () => void }): JSX.Element {
  const { route, collapsed, onToggle, onPalette } = props
  const packs = usePacks()
  const tip = (label: string, el: JSX.Element, key?: string): JSX.Element => (collapsed ? <Tooltip key={key} content={label} side="right">{el}</Tooltip> : el)
  const item = (to: string, icon: JSX.Element, label: string, active: boolean): JSX.Element =>
    tip(
      label,
      <a href={link(to)} className={cx('rail-item', active && 'is-active')} aria-label={label} aria-current={active ? 'page' : undefined}>
        {icon}
        {!collapsed && <span className="rail-label">{label}</span>}
      </a>
    )
  return (
    <nav className={cx('rail', collapsed && 'is-collapsed')} aria-label="Main">
      <div className="rail-top">
        <a href={link('/')} className="rail-brand" aria-label={APP_NAME}>
          <Mark />
          {!collapsed && <span className="rail-name">{APP_NAME}</span>}
        </a>
        {!collapsed && (
          <button className="rail-collapse" onClick={onToggle} aria-label="Collapse sidebar">
            <ChevronsLeft size={16} />
          </button>
        )}
      </div>
      <div className="rail-group">
        {item('/', <Home size={17} />, 'Library', route.name === 'library')}
        {tip(
          'Search (Ctrl K)',
          <button className="rail-item" onClick={onPalette} aria-label="Open command palette">
            <Search size={17} />
            {!collapsed && <span className="rail-label">Search</span>}
            {!collapsed && <Kbd keys="Ctrl K" />}
          </button>
        )}
      </div>
      <div className="rail-packs">
        {(packs.data ?? []).map((p) => {
          const id = p.manifest.id
          const active = route.name === 'pack' && route.packId === id
          const due = p.progress.dueNow
          return tip(
            p.manifest.title,
            <a
              key={id}
              // Another pack opens where it was left; the open one goes to its overview.
              href={link(active ? paths.pack(id) : packPlace(id))}
              className={cx('rail-item', 'rail-pack', active && 'is-active')}
              style={{ ['--pack-accent' as string]: p.manifest.accent }}
              aria-label={p.manifest.title}
              aria-current={active ? 'page' : undefined}
            >
              <PackIcon name={p.manifest.icon} size={17} />
              {!collapsed && <span className="rail-label">{p.manifest.title}</span>}
              {!collapsed && due > 0 && <span className="rail-due" title={`${due} due for review`}>{due}</span>}
            </a>,
            id
          )
        })}
      </div>
      <div className="rail-foot">
        <JobsTray collapsed={collapsed} />
        {item(paths.studio(), <Sparkles size={17} />, 'Pack Studio', route.name === 'studio')}
        {item(paths.settings(), <SettingsIcon size={17} />, 'Settings', route.name === 'settings')}
        {collapsed && tip('Expand sidebar', <button className="rail-item" onClick={onToggle} aria-label="Expand sidebar"><ChevronsRight size={17} /></button>)}
      </div>
    </nav>
  )
}
