import { Eraser, Hand, Maximize2, Pencil, Redo2, Trash2, Undo2, ZoomIn, ZoomOut } from 'lucide-react'
import type { ReactNode } from 'react'
import { IconButton, Kbd, SegmentedControl } from '../../ui'
import type { History } from './history'
import type { DrawnStroke } from './history'
import type { Tool, Zoom } from './Surface'

export const WIDTHS = [
  { value: 'fine', label: 'Fine', w: 0.05 },
  { value: 'medium', label: 'Med', w: 0.08 },
  { value: 'bold', label: 'Bold', w: 0.125 }
] as const
export type WidthId = (typeof WIDTHS)[number]['value']
export const widthOf = (id: WidthId): number => WIDTHS.find((w) => w.value === id)?.w ?? 0.08

interface Props {
  tool: Tool
  onTool(t: Tool): void
  history: History<DrawnStroke[]>
  /** Called instead of history.set([]) so the caller can ask first. */
  onClear(): void
  width: WidthId
  onWidth(w: WidthId): void
  zoom: Zoom
  disabled?: boolean
  /** Extra controls placed after the zoom group. */
  extra?: ReactNode
}

/** Pen / eraser / move, undo / redo / clear, line thickness and zoom. Shared by the runner and the editor. */
export function DrawToolbar({ tool, onTool, history, onClear, width, onWidth, zoom, disabled, extra }: Props): JSX.Element {
  return (
    <div className="in-cv-toolbar" role="toolbar" aria-label="Drawing tools">
      <div className="in-cv-group">
        <IconButton size="sm" icon={<Pencil size={16} />} label="Pen" active={tool === 'pen'} disabled={disabled} onClick={() => onTool('pen')} />
        <IconButton size="sm" icon={<Eraser size={16} />} label="Eraser: click a stroke to remove it" active={tool === 'erase'} disabled={disabled} onClick={() => onTool('erase')} />
        <IconButton size="sm" icon={<Hand size={16} />} label="Move the view (when zoomed in)" active={tool === 'move'} disabled={disabled || zoom.scale <= 1} onClick={() => onTool('move')} />
      </div>
      <span className="in-cv-sep" aria-hidden="true" />
      <div className="in-cv-group">
        <IconButton size="sm" icon={<Undo2 size={16} />} label="Undo (Ctrl+Z)" disabled={disabled || !history.canUndo} onClick={history.undo} />
        <IconButton size="sm" icon={<Redo2 size={16} />} label="Redo (Ctrl+Shift+Z)" disabled={disabled || !history.canRedo} onClick={history.redo} />
        <IconButton size="sm" icon={<Trash2 size={16} />} label="Clear everything" disabled={disabled || history.value.length === 0} onClick={onClear} />
      </div>
      <span className="in-cv-sep" aria-hidden="true" />
      <SegmentedControl size="sm" ariaLabel="Line thickness" value={width} onChange={onWidth} options={WIDTHS.map((w) => ({ value: w.value, label: w.label }))} />
      <span className="in-cv-sep" aria-hidden="true" />
      <div className="in-cv-group">
        <IconButton size="sm" icon={<ZoomOut size={16} />} label="Zoom out" disabled={disabled || zoom.scale <= 1} onClick={zoom.zoomOut} />
        <IconButton size="sm" icon={<Maximize2 size={16} />} label="Fit the whole drawing" onClick={() => { zoom.fit(); if (tool === 'move') onTool('pen') }} />
        <IconButton size="sm" icon={<ZoomIn size={16} />} label="Zoom in (Ctrl + scroll)" disabled={disabled} onClick={zoom.zoomIn} />
      </div>
      {extra}
    </div>
  )
}

/** Shortcut keys handled by the runner and the editor: undo, redo, and tool letters. Returns true when handled. */
export function drawingShortcut(e: React.KeyboardEvent, history: History<DrawnStroke[]>, setTool: (t: Tool) => void): boolean {
  const mod = e.ctrlKey || e.metaKey
  const k = e.key.toLowerCase()
  if (mod && k === 'z' && !e.shiftKey) {
    history.undo()
    return true
  }
  if (mod && ((k === 'z' && e.shiftKey) || k === 'y')) {
    history.redo()
    return true
  }
  if (!mod && !e.altKey && (e.target as HTMLElement).tagName !== 'INPUT') {
    if (k === 'p') { setTool('pen'); return true }
    if (k === 'e') { setTool('erase'); return true }
  }
  return false
}

export const KeyHint = (): JSX.Element => (
  <span className="in-cv-keys t-xs t-muted">
    Keyboard: <Kbd keys="Tab" /> to the board, arrow keys move, <Kbd keys="Enter" /> starts and adds a point, <Kbd keys="Esc" /> ends the stroke.
  </span>
)
