import { cloneElement, useId, useRef, useState, type ReactElement, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

export interface TooltipProps {
  content: ReactNode
  /** A single element that can receive mouse/focus handlers (button, span, ...). */
  children: ReactElement
  side?: 'top' | 'bottom' | 'right' | 'left'
  delay?: number
}

export function Tooltip({ content, children, side = 'bottom', delay = 350 }: TooltipProps): JSX.Element {
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const id = useId()
  const show = (el: HTMLElement): void => {
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => {
      const r = el.getBoundingClientRect()
      const x = side === 'right' ? r.right + 8 : side === 'left' ? r.left - 8 : r.left + r.width / 2
      const y = side === 'top' ? r.top - 8 : side === 'bottom' ? r.bottom + 8 : r.top + r.height / 2
      setPos({ x, y })
    }, delay)
  }
  const hide = (): void => {
    window.clearTimeout(timer.current)
    setPos(null)
  }
  const child = children as ReactElement<Record<string, unknown>>
  const p = child.props
  return (
    <>
      {cloneElement(child, {
        'aria-describedby': pos ? id : p['aria-describedby'],
        onMouseEnter: (e: React.MouseEvent<HTMLElement>) => { (p.onMouseEnter as ((e: unknown) => void) | undefined)?.(e); show(e.currentTarget) },
        onMouseLeave: (e: unknown) => { (p.onMouseLeave as ((e: unknown) => void) | undefined)?.(e); hide() },
        onFocus: (e: React.FocusEvent<HTMLElement>) => { (p.onFocus as ((e: unknown) => void) | undefined)?.(e); show(e.currentTarget) },
        onBlur: (e: unknown) => { (p.onBlur as ((e: unknown) => void) | undefined)?.(e); hide() }
      })}
      {pos &&
        createPortal(
          <div id={id} role="tooltip" className={`ui-tooltip ui-tooltip-${side}`} style={{ left: pos.x, top: pos.y }}>
            {content}
          </div>,
          document.body
        )}
    </>
  )
}
