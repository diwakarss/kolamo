import { forwardRef, type TextareaHTMLAttributes } from 'react'
import { cx } from './cx'

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  invalid?: boolean
  /** Monospace (for logs, code, SQL). */
  mono?: boolean
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea({ invalid, mono, className, rows = 4, ...rest }, ref) {
  return <textarea ref={ref} rows={rows} aria-invalid={invalid || undefined} className={cx('ui-textarea', mono && 'is-mono', invalid && 'is-invalid', className)} {...rest} />
})
