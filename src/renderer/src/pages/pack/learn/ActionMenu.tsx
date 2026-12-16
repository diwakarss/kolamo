import { useEffect, useRef, useState, type ReactNode } from 'react'

export interface MenuAction {
  id: string
  label: string
  icon?: ReactNode
  danger?: boolean
  disabled?: boolean
  hint?: string
  onSelect: () => void
}

/** Small popover menu (the ui kit has none). Closes on outside click, Esc and selection. */
export function ActionMenu({ trigger, actions, label }: { trigger: (p: { open: boolean; toggle: () => void; ref: React.RefObject<HTMLButtonElement> }) => ReactNode; actions: (MenuAction | 'sep')[]; label: string }): JSX.Element {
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
    <div className="lc-menu" ref={root}>
      {trigger({ open, toggle: () => setOpen((o) => !o), ref: btn })}
      {open && (
        <div className="lc-menu-pop" role="menu" aria-label={label}>
          {actions.map((a, i) =>
            a === 'sep' ? (
              <div key={`sep${i}`} className="lc-menu-sep" role="separator" />
            ) : (
              <button
                key={a.id}
                type="button"
                role="menuitem"
                disabled={a.disabled}
                className={'lc-menu-item' + (a.danger ? ' is-danger' : '')}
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
