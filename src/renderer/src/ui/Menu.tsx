import { useEffect, useRef, useState, type ReactNode } from 'react'
import { cx } from './cx'

export interface MenuItem {
  id: string
  label: string
  icon?: ReactNode
  danger?: boolean
  disabled?: boolean
  hint?: string
  onSelect: () => void
}

export interface MenuProps {
  /** Accessible name of the menu. */
  label: string
  items: (MenuItem | 'sep')[]
  /** Renders the trigger; attach `ref` to the button so focus returns to it. */
  trigger: (p: { open: boolean; toggle: () => void; ref: React.RefObject<HTMLButtonElement> }) => ReactNode
  align?: 'left' | 'right'
}

/** Popover menu. Closes on outside click, Esc and selection; arrow keys move between items. */
export function Menu({ trigger, items, label, align = 'right' }: MenuProps): JSX.Element {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const btn = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent): void => {
      if (!root.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        setOpen(false)
        btn.current?.focus()
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        const els = [...(root.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)') ?? [])]
        if (!els.length) return
        e.preventDefault()
        const i = els.indexOf(document.activeElement as HTMLButtonElement)
        els[(i + (e.key === 'ArrowDown' ? 1 : -1) + els.length) % els.length].focus()
      }
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey, true)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey, true)
    }
  }, [open])
  return (
    <div className="ui-menu" ref={root}>
      {trigger({ open, toggle: () => setOpen((o) => !o), ref: btn })}
      {open && (
        <div className={cx('ui-menu-pop', align === 'left' && 'is-left')} role="menu" aria-label={label}>
          {items.map((a, i) =>
            a === 'sep' ? (
              <div key={`sep${i}`} className="ui-menu-sep" role="separator" />
            ) : (
              <button
                key={a.id}
                type="button"
                role="menuitem"
                disabled={a.disabled}
                className={cx('ui-menu-item', a.danger && 'is-danger')}
                onClick={() => {
                  setOpen(false)
                  a.onSelect()
                }}
              >
                {a.icon}
                <span>{a.label}</span>
                {a.hint && <em>{a.hint}</em>}
              </button>
            )
          )}
        </div>
      )}
    </div>
  )
}
