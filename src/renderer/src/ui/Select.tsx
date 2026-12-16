import { ChevronDown } from 'lucide-react'
import { forwardRef, type SelectHTMLAttributes } from 'react'
import { cx } from './cx'

export interface SelectProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'size'> {
  /** Convenience: renders <option>s. Otherwise pass <option> children. */
  options?: { value: string; label: string; disabled?: boolean }[]
  size?: 'sm' | 'md'
  invalid?: boolean
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select({ options, size = 'md', invalid, className, children, ...rest }, ref) {
  return (
    <div className={cx('ui-select', `ui-select-${size}`, invalid && 'is-invalid', className)}>
      <select ref={ref} aria-invalid={invalid || undefined} {...rest}>
        {options?.map((o) => (
          <option key={o.value} value={o.value} disabled={o.disabled}>
            {o.label}
          </option>
        ))}
        {children}
      </select>
      <ChevronDown size={15} className="ui-select-caret" />
    </div>
  )
})
