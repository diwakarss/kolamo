import type { ReactNode } from 'react'
import { cx } from './cx'

export interface SegmentOption<T extends string = string> {
  value: T
  label: ReactNode
  icon?: ReactNode
  disabled?: boolean
}
export interface SegmentedControlProps<T extends string = string> {
  options: SegmentOption<T>[]
  value: T
  onChange: (v: T) => void
  size?: 'sm' | 'md'
  ariaLabel?: string
  className?: string
}

export function SegmentedControl<T extends string = string>({ options, value, onChange, size = 'md', ariaLabel, className }: SegmentedControlProps<T>): JSX.Element {
  return (
    <div className={cx('ui-seg', `ui-seg-${size}`, className)} role="radiogroup" aria-label={ariaLabel}>
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={o.value === value} disabled={o.disabled} className={cx('ui-seg-btn', o.value === value && 'is-active')} onClick={() => onChange(o.value)}>
          {o.icon}
          {o.label}
        </button>
      ))}
    </div>
  )
}
