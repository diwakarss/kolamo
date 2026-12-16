import { ChevronsLeft, ChevronsRight, Home, RotateCcw, Settings as SettingsIcon, Sparkles } from 'lucide-react'
import { APP_NAME } from '../../../shared/pack'
import { PackIcon } from '../lib/icons'
import { link, paths, type Route } from '../lib/router'
import { usePacks } from '../lib/study'
import { Kbd, Tooltip, cx } from '../ui'
import { JobsTray } from './JobsTray'

export function Rail(props: { route: Route; collapsed: boolean; onToggle: () => void; reviewPackId: string | null }): JSX.Element {
  const { route, collapsed, onToggle, reviewPackId } = props
  const packs = usePacks()
  const item = (to: string, icon: JSX.Element, label: string, active: boolean, kbd?: string, badge?: number): JSX.Element => {
    const a = (
      <a href={link(to)} className={cx('rail-item', active && 'is-active')} aria-current={active ? 'page' : undefined}>
        {icon}
        {!collapsed && <span className="rail-label">{label}</span>}
        {!collapsed && badge ? <span className="rail-badge">{badge}</span> : null}
        {!collapsed && kbd && <Kbd keys={kbd} />}
      </a>
    )
    return collapsed ? <Tooltip content={label} side="right">{a}</Tooltip> : a
  }
  return (
    <nav className={cx('rail', collapsed && 'is-collapsed')} aria-label="Main">
      <div className="rail-top">
        <a href={link('/')} className="rail-brand" aria-label={APP_NAME}>
          <span className="rail-logo">P</span>
          {!collapsed && <span className="rail-name">{APP_NAME}</span>}
        </a>
        {!collapsed && (
          <button className="rail-collapse" onClick={onToggle} aria-label="Collapse sidebar">
            <ChevronsLeft size={16} />
          </button>
        )}
      </div>
      {collapsed && (
        <button className="rail-collapse is-expand" onClick={onToggle} aria-label="Expand sidebar">
          <ChevronsRight size={16} />
        </button>
      )}
      <div className="rail-group">
        {item('/', <Home size={18} />, 'Library', route.name === 'library', 'g l')}
        {item(reviewPackId ? paths.pack(reviewPackId, 'review') : '/', <RotateCcw size={18} />, 'Review', route.name === 'pack' && route.tab === 'review', 'g r')}
        {item(paths.studio(), <Sparkles size={18} />, 'Pack Studio', route.name === 'studio')}
      </div>
      {!collapsed && <div className="rail-section">Packs</div>}
      <div className="rail-packs">
        {(packs.data ?? []).map((p) => {
          const active = route.name === 'pack' && route.packId === p.manifest.id
          const a = (
            <a
              key={p.manifest.id}
              href={link(paths.pack(p.manifest.id))}
              className={cx('rail-pack', active && 'is-active')}
              style={{ ['--pack-accent' as string]: p.manifest.accent }}
              aria-current={active ? 'page' : undefined}
            >
              <span className="rail-pack-icon"><PackIcon name={p.manifest.icon} size={15} /></span>
              {!collapsed && <span className="rail-label">{p.manifest.title}</span>}
              {!collapsed && p.progress.dueNow > 0 && <span className="rail-badge">{p.progress.dueNow}</span>}
            </a>
          )
          return collapsed ? <Tooltip key={p.manifest.id} content={p.manifest.title} side="right">{a}</Tooltip> : a
        })}
      </div>
      <div className="rail-foot">
        <JobsTray collapsed={collapsed} />
        {item(paths.settings(), <SettingsIcon size={18} />, 'Settings', route.name === 'settings')}
      </div>
    </nav>
  )
}
