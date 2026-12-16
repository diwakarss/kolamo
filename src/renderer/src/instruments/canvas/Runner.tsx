import { Eye, EyeOff, FlipHorizontal2, Lightbulb, Spline } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { CanvasConfig } from '../../../../shared/instruments'
import { SYMMETRY_LABELS, compactStrokes, nextHintStep, symmetryScore, validateCanvasConfig } from '../../../../shared/canvas'
import { Button, IconButton, Kbd } from '../../ui'
import { useCtrlEnter } from '../../components/items/shared'
import type { RunnerProps } from '../registry'
import { newStrokeId, useHistory, type DrawnStroke } from './history'
import { renderPng } from './png'
import { DrawingSurface, useZoom, type Tool } from './Surface'
import { DrawToolbar, KeyHint, drawingShortcut, widthOf, type WidthId } from './Toolbar'

interface Saved { v: 1; items: { g: number; stroke: DrawnStroke['stroke'] }[] }
const SAVE_DELAY_MS = 700

const savedFrom = (items: DrawnStroke[]): Saved => ({ v: 1, items: items.map((i) => ({ g: i.g, stroke: i.stroke })) })

/** The drawing surface for trace, reproduce, complete and free tasks. Work in progress is saved and restored. */
export function CanvasRunner({ pack, item, config, disabled, onSubmit }: RunnerProps<CanvasConfig>): JSX.Element {
  const v = useMemo(() => validateCanvasConfig(config, item.id), [config, item.id])
  const cfg = v.ok
  if (!cfg) return <div className="in-error" role="alert">This drawing task is not set up correctly: {v.issues.find((i) => i.severity === 'error')?.message}</div>
  return <RunnerBody cfg={cfg} packId={pack.manifest.id} itemId={item.id} disabled={disabled} onSubmit={onSubmit} />
}

function RunnerBody({ cfg, packId, itemId, disabled, onSubmit }: { cfg: CanvasConfig; packId: string; itemId: string; disabled: boolean; onSubmit: RunnerProps['onSubmit'] }): JSX.Element {
  const history = useHistory<DrawnStroke[]>([])
  const zoom = useZoom(cfg.grid)
  const [tool, setTool] = useState<Tool>('pen')
  const [widthId, setWidthId] = useState<WidthId>('medium')
  const [showRef, setShowRef] = useState(true)
  const hasCurve = useMemo(() => (cfg.reference ?? []).some((s) => s.curve) || cfg.snap === 'free', [cfg])
  const [smooth, setSmooth] = useState(hasCurve)
  const [mirror, setMirror] = useState(false)
  const [ghost, setGhost] = useState<{ strokes: DrawnStroke['stroke'][]; key: number } | null>(null)
  const [hintNote, setHintNote] = useState('')
  const [restored, setRestored] = useState(false)
  const [confirmClear, setConfirmClear] = useState(false)
  const ghostTimer = useRef<ReturnType<typeof setTimeout>>()
  const rootRef = useRef<HTMLDivElement>(null)
  const sym = cfg.symmetry && cfg.symmetry !== 'none' ? cfg.symmetry : undefined
  const items = history.value
  const strokes = useMemo(() => items.map((i) => i.stroke), [items])
  const steps = cfg.task === 'free' ? [] : cfg.steps?.length ? cfg.steps : cfg.reference ?? []

  // restore unfinished work
  useEffect(() => {
    let live = true
    void (async () => {
      try {
        const saved = (await window.study.getItemScratch(packId, itemId)) as Saved | null
        if (live && saved && saved.v === 1 && Array.isArray(saved.items) && saved.items.length > 0) {
          history.reset(saved.items.filter((i) => i && Array.isArray(i.stroke?.points)).map((i) => ({ id: newStrokeId(), g: Number(i.g) || 1, stroke: i.stroke })))
        }
      } catch {
        /* no saved work */
      } finally {
        if (live) setRestored(true)
      }
    })()
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [packId, itemId])

  // save work in progress (debounced)
  useEffect(() => {
    if (!restored || disabled) return
    const t = setTimeout(() => {
      const state = savedFrom(items)
      const big = JSON.stringify(state).length > 45_000
      const out = big ? { v: 1, items: state.items.map((i) => ({ g: i.g, stroke: { ...i.stroke, points: i.stroke.points.filter((_, k, a) => k % 2 === 0 || k === a.length - 1) } })) } : state
      void window.study.saveItemScratch(packId, itemId, items.length ? out : null).catch(() => undefined)
    }, SAVE_DELAY_MS)
    return () => clearTimeout(t)
  }, [items, restored, disabled, packId, itemId])

  useEffect(() => () => clearTimeout(ghostTimer.current), [])

  const symScore = useMemo(() => (sym && strokes.length ? symmetryScore(cfg.grid, [...(cfg.given ?? []), ...strokes], sym) : null), [sym, strokes, cfg])
  const canSubmit = strokes.length > 0 && !disabled

  const submit = useCallback((): void => {
    if (!canSubmit) return
    const clean = compactStrokes(strokes)
    const png = renderPng(cfg.grid, clean, cfg.given)
    onSubmit({ strokes: clean, ...(png ? { pngDataUrl: png } : {}) })
    void window.study.saveItemScratch(packId, itemId, null).catch(() => undefined)
  }, [canSubmit, strokes, cfg, onSubmit, packId, itemId])
  useCtrlEnter(submit, canSubmit)

  const showHint = (): void => {
    const next = nextHintStep(cfg, strokes)
    clearTimeout(ghostTimer.current)
    if (!next) {
      setGhost(null)
      setHintNote('Every stroke of the pattern is already drawn. Check your drawing when you are ready.')
      return
    }
    setHintNote(`Stroke ${next.index + 1} of ${next.total} is shown on the board for a moment.`)
    setGhost({ strokes: next.step, key: Date.now() })
    ghostTimer.current = setTimeout(() => setGhost(null), 3200)
  }

  const clearAll = (): void => {
    if (items.length > 3 && !confirmClear) {
      setConfirmClear(true)
      return
    }
    setConfirmClear(false)
    history.set([])
  }
  useEffect(() => {
    if (!confirmClear) return
    const t = setTimeout(() => setConfirmClear(false), 4000)
    return () => clearTimeout(t)
  }, [confirmClear])

  const extra = (
    <>
      {cfg.task === 'trace' && <IconButton size="sm" icon={showRef ? <Eye size={16} /> : <EyeOff size={16} />} label={showRef ? 'Hide the pattern to trace' : 'Show the pattern to trace'} active={showRef} onClick={() => setShowRef((s) => !s)} disabled={disabled} />}
      {cfg.snap !== 'free' && <IconButton size="sm" icon={<Spline size={16} />} label={smooth ? 'Smooth curves on: lines bend through your points' : 'Smooth curves off: straight lines between points'} active={smooth} onClick={() => setSmooth((s) => !s)} disabled={disabled} />}
      {sym && cfg.assist && <IconButton size="sm" icon={<FlipHorizontal2 size={16} />} label={mirror ? 'Mirror my strokes: on' : 'Mirror my strokes: off'} active={mirror} onClick={() => setMirror((s) => !s)} disabled={disabled} />}
    </>
  )

  return (
    <div
      className="in-cv"
      ref={rootRef}
      onKeyDown={(e) => {
        if (disabled) return
        if (drawingShortcut(e, history, setTool)) e.preventDefault()
      }}
    >
      <DrawToolbar tool={tool} onTool={setTool} history={history} onClear={clearAll} width={widthId} onWidth={setWidthId} zoom={zoom} disabled={disabled} extra={extra} />
      <DrawingSurface
        grid={cfg.grid}
        snap={cfg.snap}
        symmetry={sym}
        mirror={mirror && !!cfg.assist}
        items={items}
        onItems={history.set}
        given={cfg.task === 'complete' ? cfg.given : undefined}
        reference={cfg.task === 'trace' && showRef ? cfg.reference : undefined}
        ghost={ghost?.strokes}
        ghostKey={ghost?.key}
        tool={tool}
        width={widthOf(widthId)}
        smooth={smooth}
        disabled={disabled}
        zoom={zoom}
        label={cfg.task === 'free' ? 'Drawing area' : cfg.task === 'trace' ? 'Drawing area with the pattern to trace' : 'Drawing area'}
      />
      <div className="in-cv-foot">
        <div className="in-cv-status" aria-live="polite">
          <span>{strokes.length === 0 ? (cfg.snap === 'free' ? 'Draw with the pen: mouse, finger or stylus.' : cfg.snap === 'dots' ? 'Drag from dot to dot to draw a line.' : 'Drag along the dots and the points between them.') : `${strokes.length} stroke${strokes.length === 1 ? '' : 's'}`}</span>
          {sym && symScore !== null && <span className="in-cv-chip" title={SYMMETRY_LABELS[sym]}>Symmetry {Math.round(symScore * 100)}%</span>}
        </div>
        <div className="in-cv-actions">
          {steps.length > 0 && cfg.task !== 'free' && <Button size="sm" variant="ghost" icon={<Lightbulb size={14} />} onClick={showHint} disabled={disabled}>Show next stroke</Button>}
          <Button variant="primary" onClick={submit} disabled={!canSubmit}>Check drawing <Kbd keys="Ctrl Enter" /></Button>
        </div>
      </div>
      <div className="in-cv-note" aria-live="polite">{confirmClear ? <span className="in-cv-warn">Press Clear again to remove all strokes.</span> : hintNote}</div>
      <KeyHint />
    </div>
  )
}

