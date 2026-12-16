import { forwardRef, type InputHTMLAttributes, type ReactNode } from 'react'
import { cx } from './cx'

export interface InputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size'> {
  /** Leading icon inside the box. */
  icon?: ReactNode
  /** Trailing element (e.g. a Kbd or unit). */
  suffix?: ReactNode
  invalid?: boolean
  size?: 'sm' | 'md'
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input({ icon, suffix, invalid, size = 'md', className, ...rest }, ref) {
  return (
    <div className={cx('ui-input', `ui-input-${size}`, invalid && 'is-invalid', rest.disabled && 'is-disabled', className)}>
      {icon && <span className="ui-input-icon">{icon}</span>}
      <input ref={ref} aria-invalid={invalid || undefined} {...rest} />
      {suffix && <span className="ui-input-suffix">{suffix}</span>}
    </div>
  )
})
