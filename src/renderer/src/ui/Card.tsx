import type { CSSProperties, HTMLAttributes, ReactNode } from 'react'
import { cx } from './cx'

export interface CardProps extends Omit<HTMLAttributes<HTMLDivElement>, 'title'> {
  padding?: 'none' | 'sm' | 'md' | 'lg'
  /** CSS colour; draws a thin accent bar on the left edge (used for pack accents). */
  accent?: string
  /** Hover lift + pointer; pair with onClick. Also makes it keyboard focusable. */
  interactive?: boolean
  title?: ReactNode
  /** Right-aligned header content (buttons, badges). */
  actions?: ReactNode
}

export function Card({ padding = 'md', accent, interactive, title, actions, className, style, children, onClick, onKeyDown, ...rest }: CardProps): JSX.Element {
  const st: CSSProperties = accent ? ({ ...style, ['--card-accent' as string]: accent } as CSSProperties) : (style as CSSProperties)
  return (
    <div
      className={cx('ui-card', `ui-card-p-${padding}`, accent && 'has-accent', interactive && 'is-interactive', className)}
      style={st}
      onClick={onClick}
      role={interactive ? 'button' : undefined}
      tabIndex={interactive ? 0 : undefined}
      onKeyDown={(e) => {
        onKeyDown?.(e)
        if (interactive && !e.defaultPrevented && (e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) {
          e.preventDefault()
          e.currentTarget.click()
        }
      }}
      {...rest}
    >
      {(title || actions) && (
        <div className="ui-card-head">
          {title && <h3 className="ui-card-title">{title}</h3>}
          {actions && <div className="ui-card-actions">{actions}</div>}
        </div>
      )}
      {children}
    </div>
  )
}
