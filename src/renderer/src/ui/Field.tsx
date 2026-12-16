import { useId, type ReactNode } from 'react'
import { cx } from './cx'

export interface FieldProps {
  label: ReactNode
  hint?: ReactNode
  error?: ReactNode
  /** Marks the label with "optional". */
  optional?: boolean
  /** Render-prop receives the generated id so the label is wired to the control. Plain children also work. */
  children: ReactNode | ((id: string) => ReactNode)
  className?: string
}

export function Field({ label, hint, error, optional, children, className }: FieldProps): JSX.Element {
  const id = useId()
  return (
    <div className={cx('ui-field', !!error && 'has-error', className)}>
      <label className="ui-field-label" htmlFor={id}>
        {label}
        {optional && <span className="ui-field-opt">optional</span>}
      </label>
      {typeof children === 'function' ? children(id) : children}
      {error ? <div className="ui-field-error" role="alert">{error}</div> : hint ? <div className="ui-field-hint">{hint}</div> : null}
    </div>
  )
}
