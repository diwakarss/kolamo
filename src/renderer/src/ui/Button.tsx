import { Loader2 } from 'lucide-react'
import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { cx } from './cx'

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger'
  size?: 'sm' | 'md' | 'lg'
  /** Leading icon element, e.g. <Plus size={15} />. */
  icon?: ReactNode
  loading?: boolean
  block?: boolean
}

export function Button({ variant = 'secondary', size = 'md', icon, loading, block, className, children, disabled, type = 'button', ...rest }: ButtonProps): JSX.Element {
  return (
    <button type={type} className={cx('ui-btn', `ui-btn-${variant}`, `ui-btn-${size}`, block && 'ui-btn-block', className)} disabled={disabled || loading} {...rest}>
      {loading ? <Loader2 size={15} className="ui-spin" /> : icon}
      {children != null && <span className="ui-btn-label">{children}</span>}
    </button>
  )
}
