import { useState } from 'react'
import {
  BookOpen,
  Database,
  LifeBuoy,
  ListChecks,
  Library,
  Monitor,
  Moon,
  PanelLeft,
  PanelLeftClose,
  Settings as SettingsIcon,
  Sun,
  TerminalSquare,
  type LucideIcon
} from 'lucide-react'
import { TAB_TITLES, type TabId } from '../lib/nav'
import { useTheme, type ThemeMode } from '../lib/theme'

export const NAV: { id: TabId; icon: LucideIcon }[] = [
  { id: 'learn', icon: BookOpen },
  { id: 'playground', icon: TerminalSquare },
  { id: 'exercises', icon: ListChecks },
  { id: 'scenarios', icon: LifeBuoy },
  { id: 'reference', icon: Library },
  { id: 'settings', icon: SettingsIcon }
]

const THEMES: { mode: ThemeMode; icon: LucideIcon; label: string }[] = [
  { mode: 'light', icon: Sun, label: 'Light theme' },
  { mode: 'system', icon: Monitor, label: 'Follow system theme' },
  { mode: 'dark', icon: Moon, label: 'Dark theme' }
]

export function Sidebar(props: { active: TabId; onNavigate: (t: TabId) => void }): JSX.Element {
  const { active, onNavigate } = props
  const [collapsed, setCollapsed] = useState(false)
  const { mode, setMode } = useTheme()
  return (
    <aside className={'sidebar' + (collapsed ? ' collapsed' : '')}>
      <div className="sidebar-top">
        {!collapsed && (
          <div className="wordmark">
            <Database size={18} /> SQL Server Guide
          </div>
        )}
        <button
          className="icon-btn"
          onClick={() => setCollapsed((c) => !c)}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? <PanelLeft size={17} /> : <PanelLeftClose size={17} />}
        </button>
      </div>
      <nav aria-label="Main">
        <ul className="nav-list">
          {NAV.map(({ id, icon: Icon }, i) => (
            <li key={id}>
              <button
                className={'nav-item' + (active === id ? ' active' : '')}
                onClick={() => onNavigate(id)}
                aria-current={active === id ? 'page' : undefined}
                title={`${TAB_TITLES[id]} (Ctrl/Cmd+${i + 1})`}
              >
                <Icon size={17} />
                {!collapsed && <span>{TAB_TITLES[id]}</span>}
                {!collapsed && <span className="kbd">{i + 1}</span>}
              </button>
            </li>
          ))}
        </ul>
      </nav>
      {!collapsed && (
        <div className="sidebar-foot">
          <div className="theme-switch" role="group" aria-label="Theme">
            {THEMES.map(({ mode: m, icon: Icon, label }) => (
              <button key={m} aria-pressed={mode === m} onClick={() => setMode(m)} title={label} aria-label={label}>
                <Icon size={15} />
              </button>
            ))}
          </div>
        </div>
      )}
    </aside>
  )
}
