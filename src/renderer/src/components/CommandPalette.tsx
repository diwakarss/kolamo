import { CornerDownLeft } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { scoreCommand, useCommandList, type Command } from '../lib/commands'
import { Kbd } from '../ui'

export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }): JSX.Element | null {
  const all = useCommandList()
  const [q, setQ] = useState('')
  const [sel, setSel] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (open) {
      setQ('')
      setSel(0)
      window.setTimeout(() => input.current?.focus(), 0)
    }
  }, [open])

  const results = useMemo<Command[]>(() => {
    if (!q.trim()) return all.slice(0, 40)
    return all
      .map((c) => ({ c, s: scoreCommand(c, q) }))
      .filter((x) => x.s >= 0)
      .sort((a, b) => b.s - a.s)
      .slice(0, 40)
      .map((x) => x.c)
  }, [all, q])

  useEffect(() => setSel(0), [q])
  useEffect(() => {
    list.current?.querySelector('[data-sel="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [sel, results])

  if (!open) return null
  const run = (c: Command | undefined): void => {
    if (!c) return
    onClose()
    window.setTimeout(c.run, 0)
  }
  // group preserving order of first appearance
  const groups: { name: string; items: { c: Command; i: number }[] }[] = []
  results.forEach((c, i) => {
    let g = groups.find((x) => x.name === c.group)
    if (!g) groups.push((g = { name: c.group, items: [] }))
    g.items.push({ c, i })
  })

  return createPortal(
    <div className="ui-overlay palette-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="palette" role="dialog" aria-label="Command palette">
        <input
          ref={input}
          className="palette-input"
          value={q}
          placeholder="Jump to a pack, lesson, item or action…"
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(results.length - 1, s + 1)) }
            else if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(0, s - 1)) }
            else if (e.key === 'Enter') { e.preventDefault(); run(results[sel]) }
            else if (e.key === 'Escape') { e.preventDefault(); onClose() }
          }}
        />
        <div className="palette-list" ref={list}>
          {results.length === 0 && <div className="palette-empty">No matches for “{q}”.</div>}
          {groups.map((g) => (
            <div key={g.name}>
              <div className="palette-group">{g.name}</div>
              {g.items.map(({ c, i }) => (
                <button key={c.id} data-sel={i === sel} className={'palette-item' + (i === sel ? ' is-sel' : '')} onMouseMove={() => setSel(i)} onClick={() => run(c)}>
                  <span className="palette-icon">{c.icon}</span>
                  <span className="palette-text">
                    <span className="palette-title">{c.title}</span>
                    {c.subtitle && <span className="palette-sub">{c.subtitle}</span>}
                  </span>
                  {c.shortcut && <Kbd keys={c.shortcut} />}
                </button>
              ))}
            </div>
          ))}
        </div>
        <div className="palette-foot">
          <span><Kbd keys="↑ ↓" /> navigate</span>
          <span><Kbd><CornerDownLeft size={10} /></Kbd> select</span>
          <span><Kbd keys="Esc" /> close</span>
        </div>
      </div>
    </div>,
    document.body
  )
}
