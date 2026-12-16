import { X } from 'lucide-react'
import type { HTMLAttributes, ReactNode } from 'react'
import { cx } from './cx'

export interface TagProps extends HTMLAttributes<HTMLSpanElement> {
  /** CSS colour tint for the tag; omit for neutral. */
  color?: string
  icon?: ReactNode
  /** When set, shows an x button. */
  onRemove?: () => void
}

export function Tag({ color, icon, onRemove, className, children, style, ...rest }: TagProps): JSX.Element {
  return (
    <span className={cx('ui-tag', color && 'is-tinted', className)} style={color ? ({ ...style, ['--tag-color' as string]: color } as React.CSSProperties) : style} {...rest}>
      {icon}
      {children}
      {onRemove && (
        <button type="button" className="ui-tag-x" aria-label="Remove" onClick={onRemove}>
          <X size={11} />
        </button>
      )}
    </span>
  )
}
