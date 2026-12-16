import { X } from 'lucide-react'
import { useEffect, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { IconButton } from './IconButton'
import { cx } from './cx'

export interface DrawerProps {
  open: boolean
  onClose: () => void
  title?: ReactNode
  side?: 'right' | 'left'
  /** px */
  width?: number
  footer?: ReactNode
  children?: ReactNode
}

export function Drawer({ open, onClose, title, side = 'right', width = 440, footer, children }: DrawerProps): JSX.Element | null {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])
  if (!open) return null
  return createPortal(
    <div className="ui-overlay ui-overlay-drawer" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <aside className={cx('ui-drawer', `ui-drawer-${side}`)} style={{ width }} role="dialog" aria-modal="true" aria-label={typeof title === 'string' ? title : undefined}>
        <div className="ui-drawer-head">
          <h2 className="ui-modal-title">{title}</h2>
          <IconButton icon={<X size={16} />} label="Close" onClick={onClose} />
        </div>
        <div className="ui-drawer-body">{children}</div>
        {footer && <div className="ui-modal-foot">{footer}</div>}
      </aside>
    </div>,
    document.body
  )
}
