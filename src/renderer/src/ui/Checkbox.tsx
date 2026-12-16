import { Check } from 'lucide-react'
import type { InputHTMLAttributes, ReactNode } from 'react'
import { cx } from './cx'

export interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'onChange'> {
  checked: boolean
  onChange: (checked: boolean) => void
  /** Text next to the box. */
  label?: ReactNode
  hint?: ReactNode
}

export function Checkbox({ checked, onChange, label, hint, className, disabled, ...rest }: CheckboxProps): JSX.Element {
  return (
    <label className={cx('ui-check', checked && 'is-checked', disabled && 'is-disabled', className)}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} {...rest} />
      <span className="ui-check-box" aria-hidden>
        {checked && <Check size={12} strokeWidth={3.2} />}
      </span>
      {(label || hint) && (
        <span className="ui-check-text">
          {label}
          {hint && <span className="ui-check-hint">{hint}</span>}
        </span>
      )}
    </label>
  )
}
