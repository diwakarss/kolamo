// Step-by-step playback of a pattern: strokes animate in drawing order. Used by lesson embeds and the editor preview.
import { Pause, Play, RotateCcw, SkipBack, SkipForward } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { CanvasGrid, Stroke } from '../../../../shared/instruments'
import { stepSeconds, strokePolyline, truncatePolyline, type Pt, type SymmetryKind } from '../../../../shared/canvas'
import { Button, IconButton, SegmentedControl } from '../../ui'
import { BoardSvg, boardStyle, fitView, type Layer } from './Board'

const HOLD_SECONDS = 0.18

const reducedMotion = (): boolean => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

export function Playback({ grid, steps, label = 'Pattern playback', maxVh = 46, width = 0.1 }: { grid: CanvasGrid; steps: Stroke[][]; symmetry?: SymmetryKind; label?: string; maxVh?: number; width?: number }): JSX.Element {
  const n = steps.length
  const [pos, setPos] = useState(n)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState<'0.5' | '1' | '2'>('1')
  const posRef = useRef(pos)
  posRef.current = pos
  const stepsKey = JSON.stringify(steps)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const durations = useMemo(() => steps.map((s) => stepSeconds(s)), [stepsKey])

  // keep the position valid when the steps change (the editor adds and removes steps while previewing)
  useEffect(() => {
    setPos((p) => Math.min(p, n))
  }, [n])

  useEffect(() => {
    if (!playing) return
    let raf = 0
    let last = performance.now()
    let hold = 0
    const tick = (now: number): void => {
      const dt = Math.max(0, Math.min(0.1, (now - last) / 1000))
      last = now
      let p = posRef.current
      if (hold > 0) hold -= dt
      else {
        const i = Math.floor(p)
        if (i >= n) {
          setPlaying(false)
          return
        }
        const before = Math.floor(p)
        p = Math.min(n, p + (dt * Number(speed)) / (durations[i] || 0.5))
        if (Math.floor(p) > before) hold = HOLD_SECONDS / Number(speed)
        posRef.current = p
        setPos(p)
        if (p >= n) {
          setPlaying(false)
          return
        }
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [playing, speed, n, durations])

  const done = Math.max(0, Math.min(n, Math.floor(pos)))
  const frac = done >= n ? 0 : pos - done
  const layers: Layer[] = []
  const finished = steps.slice(0, done).flat()
  if (finished.length) layers.push({ key: 'done', kind: 'ink', strokes: finished, width })
  let tip: Pt | null = null
  if (frac > 0 && done < n) {
    const polys = steps[done].map((s) => truncatePolyline(strokePolyline(s), frac)).filter((p) => p.length > 0)
    layers.push({ key: 'current', kind: 'select', polys, width })
    const longest = polys.reduce<Pt[]>((b, p) => (p.length > b.length ? p : b), [])
    tip = longest.length ? longest[longest.length - 1] : null
  }
  const restart = (): void => {
    posRef.current = 0
    setPos(0)
    if (reducedMotion()) {
      posRef.current = n
      setPos(n)
      return
    }
    setPlaying(true)
  }
  const atEnd = pos >= n
  const stepNo = Math.min(n, done + (frac > 0 ? 1 : 0))
  const setBoth = (p: number): void => {
    setPlaying(false)
    posRef.current = p
    setPos(p)
  }
  return (
    <div className="in-cv-play">
      <div className="in-cv-board is-static" style={boardStyle(fitView(grid), maxVh)}>
        <BoardSvg
          grid={grid}
          layers={layers}
          label={`${label}: step ${stepNo} of ${n}`}
          overlay={tip ? <circle className="in-cv-tip" cx={tip[0]} cy={tip[1]} r={0.13} /> : undefined}
        />
      </div>
      <div className="in-cv-controls" role="group" aria-label="Playback controls">
        {atEnd ? (
          <Button size="sm" variant="primary" icon={<RotateCcw size={14} />} onClick={restart}>Replay</Button>
        ) : (
          <Button size="sm" variant="primary" icon={playing ? <Pause size={14} /> : <Play size={14} />} onClick={() => setPlaying((p) => !p)}>{playing ? 'Pause' : pos === 0 && !frac ? 'Play' : 'Resume'}</Button>
        )}
        <IconButton icon={<SkipBack size={16} />} label="Previous step" disabled={pos <= 0} onClick={() => setBoth(frac > 0 ? done : Math.max(0, done - 1))} />
        <IconButton icon={<SkipForward size={16} />} label="Next step" disabled={atEnd} onClick={() => setBoth(Math.min(n, done + 1))} />
        <input
          className="in-cv-scrub"
          type="range"
          min={0}
          max={n}
          step={1}
          value={done}
          aria-label="Step"
          onChange={(e) => setBoth(Number(e.target.value))}
        />
        <span className="in-cv-count" aria-live="polite">Step {stepNo} of {n}</span>
        <SegmentedControl size="sm" ariaLabel="Speed" value={speed} onChange={setSpeed} options={[{ value: '0.5', label: '0.5×' }, { value: '1', label: '1×' }, { value: '2', label: '2×' }]} />
      </div>
    </div>
  )
}
