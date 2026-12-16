// Authoring by doing: design the grid, then draw the reference on the same surface. Every pen-down to pen-up becomes
// a step (playback order, "show next stroke" hints); steps can be merged, split, reordered and deleted.
import { ArrowDown, ArrowUp, Check, Combine, FlipHorizontal2, Scissors, Spline, Trash2, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { CanvasConfig, CanvasGrid, Stroke } from '../../../../shared/instruments'
import {
  GRID_PRESETS, MAX_DOTS_PER_ROW, MAX_GRID_ROWS, SYMMETRY_LABELS, diamondRows, gridDots, playbackSteps, selfTestCanvas, squareRows, validateCanvasConfig,
  defaultPassScore, type CanvasSelfTest, type SymmetryKind
} from '../../../../shared/canvas'
import { Button, Checkbox, Field, IconButton, Input, SegmentedControl, Select } from '../../ui'
import type { EditorProps } from '../registry'
import { groupSteps, stepsToDrawn, useHistory, type DrawnStroke } from './history'
import { Playback } from './Playback'
import { DrawingSurface, useZoom, type Tool } from './Surface'
import { DrawToolbar, drawingShortcut, widthOf, type WidthId } from './Toolbar'

type Mode = 'reference' | 'given' | 'preview'

const DEFAULT_GRID: CanvasGrid = { kind: 'square', rows: [3, 3, 3] }
const sig = (steps: Stroke[][]): string => JSON.stringify(steps)

const cleanGrid = (g: CanvasGrid | undefined): CanvasGrid => {
  const rows = Array.isArray(g?.rows) ? g!.rows.filter((n) => Number.isFinite(n) && n >= 1).map((n) => Math.min(MAX_DOTS_PER_ROW, Math.round(n))).slice(0, MAX_GRID_ROWS) : []
  const kind = g?.kind === 'none' || g?.kind === 'offset' ? g.kind : 'square'
  return { kind, rows: rows.length ? rows : kind === 'none' ? [9, 9, 9, 9, 9, 9] : DEFAULT_GRID.rows }
}

export function CanvasEditor({ config, onChange, issues }: EditorProps<CanvasConfig>): JSX.Element {
  const c: CanvasConfig = useMemo(() => {
    const base = config && typeof config === 'object' ? config : ({} as CanvasConfig)
    const grid = cleanGrid(base.grid)
    return { ...base, grid, task: base.task ?? 'trace', snap: base.snap ?? (grid.kind === 'none' ? 'free' : 'dots') }
  }, [config])
  const set = (p: Partial<CanvasConfig>): void => onChange({ ...c, ...p })

  const [mode, setMode] = useState<Mode>(c.reference?.length ? 'preview' : 'reference')
  const [tool, setTool] = useState<Tool>('pen')
  const [widthId, setWidthId] = useState<WidthId>('medium')
  const [smooth, setSmooth] = useState(false)
  const [mirror, setMirror] = useState(true)
  const [sel, setSel] = useState<number | null>(null)
  const [test, setTest] = useState<CanvasSelfTest | null>(null)
  const history = useHistory<DrawnStroke[]>([])
  const zoom = useZoom(c.grid)
  const emitted = useRef('')
  const sym: SymmetryKind | undefined = c.symmetry && c.symmetry !== 'none' ? c.symmetry : undefined

  const currentSteps = (): Stroke[][] => (mode === 'given' ? (c.given ?? []).map((s) => [s]) : c.steps?.length ? c.steps : (c.reference ?? []).map((s) => [s]))

  // outside -> surface (a new item opened, the JSON view edited, the mode changed)
  useEffect(() => {
    if (mode === 'preview') return
    const target = currentSteps()
    const s = sig(target)
    if (s !== emitted.current) {
      emitted.current = s
      history.reset(stepsToDrawn(target))
      setSel(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config, mode])
  useEffect(() => {
    emitted.current = ''
  }, [mode])

  // surface -> outside
  useEffect(() => {
    if (mode === 'preview') return
    const steps = groupSteps(history.value)
    const s = sig(steps)
    if (s === emitted.current) return
    emitted.current = s
    setTest(null)
    if (mode === 'given') onChange({ ...c, given: steps.flat().length ? steps.flat() : undefined })
    else {
      const next: CanvasConfig = { ...c, reference: steps.flat().length ? steps.flat() : undefined, steps: steps.length ? steps : undefined }
      onChange(next)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [history.value])

  const stepList = mode === 'reference' ? groupSteps(history.value) : []
  const groupOrder = useMemo(() => {
    const out: number[] = []
    for (const it of history.value) if (!out.includes(it.g)) out.push(it.g)
    return out
  }, [history.value])
  const applySteps = (steps: Stroke[][], select: number | null): void => {
    history.set(stepsToDrawn(steps))
    setSel(select)
  }
  const moveStep = (i: number, d: number): void => {
    const j = i + d
    if (j < 0 || j >= stepList.length) return
    const next = stepList.slice()
    ;[next[i], next[j]] = [next[j], next[i]]
    applySteps(next, j)
  }
  const mergeUp = (i: number): void => {
    if (i < 1) return
    const next = stepList.slice()
    next.splice(i - 1, 2, [...next[i - 1], ...next[i]])
    applySteps(next, i - 1)
  }
  const splitStep = (i: number): void => {
    const next = stepList.slice()
    next.splice(i, 1, ...next[i].map((s) => [s]))
    applySteps(next, i)
  }
  const deleteStep = (i: number): void => {
    const next = stepList.slice()
    next.splice(i, 1)
    applySteps(next, null)
  }

  const setGrid = (grid: CanvasGrid): void => set({ grid: cleanGrid(grid), snap: grid.kind === 'none' ? 'free' : c.snap })
  const setRows = (rows: number[]): void => setGrid({ ...c.grid, rows })
  const [rowsText, setRowsText] = useState(c.grid.rows.join(', '))
  useEffect(() => setRowsText(c.grid.rows.join(', ')), [c.grid.rows])
  const commitRowsText = (): void => {
    const rows = rowsText.split(/[,\s-]+/).map((x) => Number(x)).filter((n) => Number.isFinite(n) && n >= 1)
    if (rows.length) setRows(rows.map((n) => Math.min(MAX_DOTS_PER_ROW, Math.round(n))).slice(0, MAX_GRID_ROWS))
    else setRowsText(c.grid.rows.join(', '))
  }
  const [sqN, setSqN] = useState('4')
  const [sqM, setSqM] = useState('4')
  const [diaN, setDiaN] = useState('3')
  const presetId = GRID_PRESETS.find((p) => p.grid.kind === c.grid.kind && JSON.stringify(p.grid.rows) === JSON.stringify(c.grid.rows))?.id ?? 'custom'

  const v = useMemo(() => validateCanvasConfig(c, 'config'), [c])
  const runTest = (): void => setTest(v.ok ? selfTestCanvas(v.ok) : { ok: false, selfScore: 0, emptyScore: 0, checks: [{ ok: false, text: 'Fix the problems listed below first.' }] })
  const drawing = c.task !== 'free'
  const dotCount = gridDots(c.grid).length
  const previewSteps = playbackSteps(c)

  return (
    <div className="u-stack in-cv-ed" onKeyDown={(e) => { if (mode !== 'preview' && drawingShortcut(e, history, setTool)) e.preventDefault() }}>
      <section className="in-cv-ed-sec" aria-label="Grid">
        <h4 className="in-cv-ed-h">Grid</h4>
        <div className="in-ed-grid">
          <Field label="Preset">
            {(id) => (
              <Select id={id} value={presetId} onChange={(e) => { const p = GRID_PRESETS.find((x) => x.id === e.target.value); if (p) setGrid(p.grid) }}>
                {presetId === 'custom' && <option value="custom">Custom</option>}
                {GRID_PRESETS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
              </Select>
            )}
          </Field>
          <Field label="Kind" hint="Offset is for staggered rows (idukku pulli style).">
            {(id) => (
              <Select id={id} value={c.grid.kind} onChange={(e) => setGrid({ ...c.grid, kind: e.target.value as CanvasGrid['kind'] })}>
                <option value="square">Square lattice</option>
                <option value="offset">Offset (staggered) lattice</option>
                <option value="none">No dots (blank area)</option>
              </Select>
            )}
          </Field>
          <Field label="Dots in each row" hint={`Top to bottom, for example 1, 3, 5, 3, 1. Up to ${MAX_GRID_ROWS} rows of ${MAX_DOTS_PER_ROW}.`}>
            {(id) => <Input id={id} value={rowsText} onChange={(e) => setRowsText(e.target.value)} onBlur={commitRowsText} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); commitRowsText() } }} />}
          </Field>
        </div>
        <div className="in-cv-quick">
          <span className="t-small t-muted">Make:</span>
          <Input aria-label="Square rows" type="number" min={1} max={MAX_GRID_ROWS} value={sqN} onChange={(e) => setSqN(e.target.value)} style={{ width: 64 }} />
          <span aria-hidden>×</span>
          <Input aria-label="Square columns" type="number" min={1} max={MAX_DOTS_PER_ROW} value={sqM} onChange={(e) => setSqM(e.target.value)} style={{ width: 64 }} />
          <Button size="sm" onClick={() => setRows(squareRows(Number(sqN) || 3, Number(sqM) || 3))}>Square grid</Button>
          <span className="in-cv-sep" aria-hidden="true" />
          <Input aria-label="Diamond size" type="number" min={1} max={8} value={diaN} onChange={(e) => setDiaN(e.target.value)} style={{ width: 64 }} />
          <Button size="sm" onClick={() => setRows(diamondRows(Number(diaN) || 3))}>Diamond (1-3-5…)</Button>
          <span className="t-xs t-muted">{dotCount} dots</span>
        </div>
      </section>

      <section className="in-cv-ed-sec" aria-label="Task">
        <h4 className="in-cv-ed-h">Task</h4>
        <div className="in-ed-grid">
          <Field label="What the learner does">
            {(id) => (
              <Select id={id} value={c.task} onChange={(e) => set({ task: e.target.value as CanvasConfig['task'] })}>
                <option value="trace">Trace the pattern (shown faintly)</option>
                <option value="reproduce">Reproduce it from memory</option>
                <option value="complete">Complete a half-drawn pattern</option>
                <option value="free">Free drawing, judged against the rubric</option>
              </Select>
            )}
          </Field>
          <Field label="Where the pen snaps" hint={c.grid.kind === 'none' ? 'A blank area is always free.' : 'Dots: join dots. Between: also midpoints and half steps. Free: any point.'}>
            {(id) => (
              <Select id={id} value={c.snap} disabled={c.grid.kind === 'none'} onChange={(e) => set({ snap: e.target.value as CanvasConfig['snap'] })}>
                <option value="dots">To dots</option>
                <option value="between">To dots and the points between them</option>
                <option value="free">Free (no snapping)</option>
              </Select>
            )}
          </Field>
          <Field label="Symmetry" hint="Measured and reported separately; it does not change the score.">
            {(id) => (
              <Select id={id} value={c.symmetry ?? 'none'} onChange={(e) => set({ symmetry: e.target.value === 'none' ? undefined : (e.target.value as SymmetryKind) })}>
                {(Object.keys(SYMMETRY_LABELS) as SymmetryKind[]).map((k) => <option key={k} value={k}>{SYMMETRY_LABELS[k]}</option>)}
              </Select>
            )}
          </Field>
          {drawing && (
            <Field label="Pass mark" hint={`The score needed, in percent: the lower of how much of the pattern is drawn and how much of the drawing is on it. Default for this pen: ${Math.round(defaultPassScore(c.snap) * 100)}.`}>
              {(id) => <Input id={id} type="number" min={30} max={100} suffix="%" value={c.passScore !== undefined ? Math.round(c.passScore * 100) : ''} placeholder={String(Math.round(defaultPassScore(c.snap) * 100))} onChange={(e) => set({ passScore: e.target.value === '' ? undefined : Number(e.target.value) / 100 })} />}
            </Field>
          )}
        </div>
        {sym && <Checkbox checked={!!c.assist} onChange={(a) => set({ assist: a || undefined })} label="Offer a “mirror my strokes” aid to the learner" hint="Off by default: copying the symmetry by hand is usually the point of the exercise." />}
      </section>

      {drawing ? (
        <section className="in-cv-ed-sec" aria-label="Draw the pattern">
          <div className="in-cv-ed-bar">
            <h4 className="in-cv-ed-h">Draw it</h4>
            <SegmentedControl
              size="sm"
              ariaLabel="What to draw"
              value={mode}
              onChange={(m) => { setMode(m); setSel(null) }}
              options={[
                { value: 'reference', label: 'Draw the reference' },
                ...(c.task === 'complete' ? [{ value: 'given' as const, label: 'Draw the given part' }] : []),
                { value: 'preview', label: 'Playback' }
              ]}
            />
          </div>
          {mode !== 'preview' ? (
            <div className="in-cv-ed-work">
              <div className="in-cv-ed-board">
                <DrawToolbar
                  tool={tool}
                  onTool={setTool}
                  history={history}
                  onClear={() => history.set([])}
                  width={widthId}
                  onWidth={setWidthId}
                  zoom={zoom}
                  extra={
                    <>
                      {c.snap !== 'free' && <IconButton size="sm" icon={<Spline size={16} />} label={smooth ? 'Smooth curves on' : 'Smooth curves off: straight lines'} active={smooth} onClick={() => setSmooth((s) => !s)} />}
                      {sym && <IconButton size="sm" icon={<FlipHorizontal2 size={16} />} label={mirror ? 'Mirror my strokes: on' : 'Mirror my strokes: off'} active={mirror} onClick={() => setMirror((s) => !s)} />}
                    </>
                  }
                />
                <DrawingSurface
                  grid={c.grid}
                  snap={c.snap}
                  symmetry={sym}
                  mirror={mirror}
                  items={history.value}
                  onItems={history.set}
                  given={mode === 'reference' && c.task === 'complete' ? c.given : undefined}
                  reference={mode === 'given' ? c.reference : undefined}
                  selectedGroup={sel !== null ? groupOrder[sel] : null}
                  tool={tool}
                  width={widthOf(widthId)}
                  smooth={smooth}
                  zoom={zoom}
                  maxVh={52}
                  label={mode === 'given' ? 'Draw the given part' : 'Draw the reference'}
                />
                <p className="t-xs t-muted in-cv-hint">
                  {mode === 'given' ? 'The strokes you draw here are locked for the learner; the reference shows faintly.' : 'Each pen-down to pen-up becomes one step. With symmetry set, mirrored copies join the same step.'}
                </p>
              </div>
              {mode === 'reference' && (
                <div className="in-cv-steps" aria-label="Steps">
                  <div className="in-cv-steps-head"><b>Steps</b><span className="t-xs t-muted">{stepList.length} step{stepList.length === 1 ? '' : 's'}</span></div>
                  {stepList.length === 0 && <p className="t-small t-muted">Nothing drawn yet. Draw the pattern in the order you want it taught.</p>}
                  <ol>
                    {stepList.map((s, i) => (
                      <li key={i} className={sel === i ? 'is-sel' : ''}>
                        <button type="button" className="in-cv-step-pick" onClick={() => setSel(sel === i ? null : i)} aria-pressed={sel === i}>
                          <span className="in-cv-step-n">{i + 1}</span>
                          <span>{s.length === 1 ? `${s[0].points.length} points` : `${s.length} strokes together`}</span>
                        </button>
                        <span className="in-cv-step-acts">
                          <IconButton size="sm" icon={<ArrowUp size={14} />} label={`Move step ${i + 1} up`} disabled={i === 0} onClick={() => moveStep(i, -1)} />
                          <IconButton size="sm" icon={<ArrowDown size={14} />} label={`Move step ${i + 1} down`} disabled={i === stepList.length - 1} onClick={() => moveStep(i, 1)} />
                          <IconButton size="sm" icon={<Combine size={14} />} label={`Merge step ${i + 1} with the one before`} disabled={i === 0} onClick={() => mergeUp(i)} />
                          <IconButton size="sm" icon={<Scissors size={14} />} label={`Split step ${i + 1} into single strokes`} disabled={s.length < 2} onClick={() => splitStep(i)} />
                          <IconButton size="sm" icon={<Trash2 size={14} />} label={`Delete step ${i + 1}`} onClick={() => deleteStep(i)} />
                        </span>
                      </li>
                    ))}
                  </ol>
                </div>
              )}
            </div>
          ) : previewSteps.length > 0 ? (
            <Playback grid={c.grid} steps={previewSteps} symmetry={sym} maxVh={50} />
          ) : (
            <p className="t-small t-muted">Draw the reference first; the playback shows it stroke by stroke.</p>
          )}
          <div className="in-cv-selftest">
            <Button size="sm" onClick={runTest}>Test this pattern</Button>
            {test && (
              <ul className="in-cv-test" role="status">
                {test.checks.map((m, i) => (
                  <li key={i} className={m.ok ? 'is-ok' : 'is-bad'}>{m.ok ? <Check size={14} /> : <X size={14} />} {m.text}</li>
                ))}
              </ul>
            )}
          </div>
        </section>
      ) : (
        <p className="t-small t-muted">A free drawing has no reference. The learner draws on the grid and the picture is judged against the rubric you write below (by the AI engine when it can look at images, otherwise by the learner against the rubric).</p>
      )}

      {issues.length > 0 && (
        <ul className="in-ed-issues" aria-label="Problems with this configuration">
          {issues.map((i, k) => <li key={k} className={`is-${i.severity}`}>{i.message}</li>)}
        </ul>
      )}
    </div>
  )
}
