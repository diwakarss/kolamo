import type { ReactNode } from 'react'
import { cx } from './cx'

export interface TabItem {
  id: string
  label: string
  icon?: ReactNode
  /** Small count/pill after the label. */
  badge?: ReactNode
  disabled?: boolean
  /** Skip rendering (e.g. Sandbox on packs without the sql capability). */
  hidden?: boolean
}
export interface TabsProps {
  items: TabItem[]
  value: string
  onChange: (id: string) => void
  /** CSS colour of the active underline; defaults to the pack accent. */
  accent?: string
  className?: string
  ariaLabel?: string
}

export function Tabs({ items, value, onChange, accent, className, ariaLabel }: TabsProps): JSX.Element {
  const visible = items.filter((i) => !i.hidden)
  return (
    <div
      className={cx('ui-tabs', className)}
      role="tablist"
      aria-label={ariaLabel}
      style={accent ? ({ ['--tab-accent' as string]: accent } as React.CSSProperties) : undefined}
      onKeyDown={(e) => {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
        const idx = visible.findIndex((i) => i.id === value)
        const next = visible[(idx + (e.key === 'ArrowRight' ? 1 : -1) + visible.length) % visible.length]
        if (next && !next.disabled) onChange(next.id)
      }}
    >
      {visible.map((t) => (
        <button key={t.id} role="tab" type="button" aria-selected={t.id === value} tabIndex={t.id === value ? 0 : -1} disabled={t.disabled} className={cx('ui-tab', t.id === value && 'is-active')} onClick={() => onChange(t.id)}>
          {t.icon}
          <span>{t.label}</span>
          {t.badge != null && <span className="ui-tab-badge">{t.badge}</span>}
        </button>
      ))}
    </div>
  )
}
