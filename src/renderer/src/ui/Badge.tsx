import type { HTMLAttributes, ReactNode } from 'react'
import { cx } from './cx'

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: 'neutral' | 'accent' | 'ok' | 'warn' | 'danger' | 'info'
  /** Show a small coloured dot before the text. */
  dot?: boolean
  icon?: ReactNode
}

export function Badge({ tone = 'neutral', dot, icon, className, children, ...rest }: BadgeProps): JSX.Element {
  return (
    <span className={cx('ui-badge', `ui-badge-${tone}`, className)} {...rest}>
      {dot && <i className="ui-badge-dot" />}
      {icon}
      {children}
    </span>
  )
}
