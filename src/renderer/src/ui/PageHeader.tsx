import type { ReactNode } from 'react'
import { cx } from './cx'

export interface PageHeaderProps {
  title: ReactNode
  /** One or two sentences under the title. */
  lead?: ReactNode
  /** Buttons aligned to the right. */
  actions?: ReactNode
  className?: string
}

/** The one page header: every top-level screen and pack tab uses it so titles, spacing and actions line up. */
export function PageHeader({ title, lead, actions, className }: PageHeaderProps): JSX.Element {
  return (
    <header className={cx('ui-pagehead', className)}>
      <div className="ui-pagehead-text">
        <h1 className="t-title">{title}</h1>
        {lead && <p className="ui-pagehead-lead t-muted">{lead}</p>}
      </div>
      {actions && <div className="ui-pagehead-actions">{actions}</div>}
    </header>
  )
}
