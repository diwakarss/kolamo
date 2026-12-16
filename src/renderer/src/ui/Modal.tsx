import { X } from 'lucide-react'
import { useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { IconButton } from './IconButton'
import { cx } from './cx'

export interface ModalProps {
  open: boolean
  onClose: () => void
  title?: ReactNode
  description?: ReactNode
  /** Footer content, typically <Button>s; right-aligned. */
  footer?: ReactNode
  size?: 'sm' | 'md' | 'lg'
  /** Disable closing via Esc / backdrop (e.g. while saving). */
  locked?: boolean
  children?: ReactNode
}

export function Modal({ open, onClose, title, description, footer, size = 'md', locked, children }: ModalProps): JSX.Element | null {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const prev = document.activeElement as HTMLElement | null
    ref.current?.focus()
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape' && !locked) {
        e.stopPropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      prev?.focus?.()
    }
  }, [open, locked, onClose])
  if (!open) return null
  return createPortal(
    <div className="ui-overlay" onMouseDown={(e) => e.target === e.currentTarget && !locked && onClose()}>
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={typeof title === 'string' ? title : undefined} className={cx('ui-modal', `ui-modal-${size}`)}>
        {(title || description) && (
          <div className="ui-modal-head">
            <div>
              {title && <h2 className="ui-modal-title">{title}</h2>}
              {description && <p className="ui-modal-desc">{description}</p>}
            </div>
            {!locked && <IconButton icon={<X size={16} />} label="Close" onClick={onClose} />}
          </div>
        )}
        <div className="ui-modal-body">{children}</div>
        {footer && <div className="ui-modal-foot">{footer}</div>}
      </div>
    </div>,
    document.body
  )
}
