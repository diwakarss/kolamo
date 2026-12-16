import type { ReactNode } from 'react'
import { cx } from './cx'

export interface EmptyStateProps {
  icon?: ReactNode
  title: string
  description?: ReactNode
  /** Primary action (a <Button>) or any node. */
  action?: ReactNode
  /** Smaller, for use inside cards and panels. */
  compact?: boolean
  tone?: 'neutral' | 'error'
  className?: string
}

export function EmptyState({ icon, title, description, action, compact, tone = 'neutral', className }: EmptyStateProps): JSX.Element {
  return (
    <div className={cx('ui-empty', compact && 'is-compact', tone === 'error' && 'is-error', className)}>
      {icon && <div className="ui-empty-icon">{icon}</div>}
      <h3 className="ui-empty-title">{title}</h3>
      {description && <p className="ui-empty-desc">{description}</p>}
      {action && <div className="ui-empty-action">{action}</div>}
    </div>
  )
}
