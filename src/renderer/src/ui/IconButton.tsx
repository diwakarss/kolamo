import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { cx } from './cx'
import { Tooltip } from './Tooltip'

export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  icon: ReactNode
  /** Required: used as aria-label and tooltip. */
  label: string
  variant?: 'ghost' | 'secondary'
  size?: 'sm' | 'md'
  /** Toggled-on look (e.g. tutor panel open). */
  active?: boolean
  /** Hide the tooltip (e.g. when a parent already shows one). */
  noTooltip?: boolean
}

export function IconButton({ icon, label, variant = 'ghost', size = 'md', active, noTooltip, className, type = 'button', ...rest }: IconButtonProps): JSX.Element {
  const btn = (
    <button type={type} aria-label={label} aria-pressed={active === undefined ? undefined : active} className={cx('ui-iconbtn', `ui-iconbtn-${variant}`, `ui-iconbtn-${size}`, active && 'is-active', className)} {...rest}>
      {icon}
    </button>
  )
  return noTooltip ? btn : <Tooltip content={label}>{btn}</Tooltip>
}
