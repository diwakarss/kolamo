import { ArrowLeft, Check, ChefHat, Eye, Pause, Play, RotateCcw, SkipForward, StickyNote, Timer } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ProcedureConfig } from '../../../../shared/instruments'
import {
  emptyScratch, formatClock, formatDuration, sanitizeScratch, scaledYield, scaleLabel, totalActiveSeconds, totalTimedSeconds, validateProcedureConfig, type ProcedureScratch, type TimerState
} from '../../../../shared/procedure'
import { SelfCheck } from '../../components/items/shared'
import { Bar, Button, Skeleton, Textarea, useToast } from '../../ui'
import type { RunnerProps } from '../registry'
import { keepAwake } from './alerts'
import { IngredientTable, ScaleControl } from './Ingredients'
import { StepList } from './StepList'
import { useTimers, ringTimer } from './useTimers'
import './procedure.css'

export function ProcedureRunner(props: RunnerProps<ProcedureConfig>): JSX.Element {
  const v = useMemo(() => validateProcedureConfig(props.config, 'item'), [props.config])
  const [initial, setInitial] = useState<ProcedureScratch | null | undefined>(undefined)
  const packId = props.pack.manifest.id
  const itemId = props.item.id
  useEffect(() => {
    let alive = true
    if (!v.ok) return
    window.study.getItemScratch(packId, itemId).then((s) => alive && setInitial(v.ok ? sanitizeScratch(s, v.ok) : null), () => alive && setInitial(null))
    return () => { alive = false }
  }, [packId, itemId, v.ok])
  if (!v.ok) return <div className="in-error" role="alert">This procedure is not set up correctly: {v.issues.find((i) => i.severity === 'error')?.message}</div>
  if (initial === undefined) return <Skeleton height={260} radius={12} />
  return <Cook {...props} cfg={v.ok} initial={initial ?? emptyScratch()} resumed={!!initial && (initial.started || initial.completed.length > 0)} />
}

function Cook({ cfg, pack, item, disabled, onSubmit, initial, resumed }: RunnerProps<ProcedureConfig> & { cfg: ProcedureConfig; initial: ProcedureScratch; resumed: boolean }): JSX.Element {
  const toast = useToast()
  const [s, setS] = useState<ProcedureScratch>(initial)
  const sRef = useRef(s)
  sRef.current = s
  const saveTimer = useRef<number | null>(null)
  const submitted = useRef(false)
  const [noteOpen, setNoteOpen] = useState(!!initial.notes)
  const n = cfg.steps.length
  const rubric = item.rubric ?? []

  const persist = useCallback(() => {
    if (submitted.current) return
    if (saveTimer.current !== null) window.clearTimeout(saveTimer.current)
    saveTimer.current = window.setTimeout(() => {
      saveTimer.current = null
      void window.study.saveItemScratch(pack.manifest.id, item.id, sRef.current).catch(() => undefined)
    }, 350)
  }, [pack.manifest.id, item.id])
  const patch = useCallback((p: Partial<ProcedureScratch>) => {
    setS((cur) => {
      const next = { ...cur, ...p }
      sRef.current = next
      return next
    })
    persist()
  }, [persist])

  useEffect(() => () => { if (saveTimer.current !== null) window.clearTimeout(saveTimer.current) }, [])

  // time on task: counts while the run is open
  useEffect(() => {
    if (!s.started || disabled) return
    const id = window.setInterval(() => {
      setS((cur) => ({ ...cur, activeSeconds: cur.activeSeconds + 1 }))
      sRef.current = { ...sRef.current, activeSeconds: sRef.current.activeSeconds + 1 }
    }, 1000)
    const save = window.setInterval(persist, 10_000)
    return () => { window.clearInterval(id); window.clearInterval(save) }
  }, [s.started, disabled, persist])

  // keep the screen awake while cooking
  useEffect(() => (s.started && !disabled ? keepAwake() : undefined), [s.started, disabled])

  const timers = useTimers(
    initial.timers,
    (i) => cfg.steps[i]?.timerSeconds,
    (t: Record<string, TimerState>) => patch({ timers: t }),
    (step, away) => {
      const label = `Step ${step + 1}: ${cfg.steps[step]?.text.slice(0, 80) ?? ''}`
      if (away) toast.info('A timer finished while you were away', label)
      else {
        ringTimer(label)
        toast.toast({ title: 'Timer finished', message: label, tone: 'success', duration: 12_000 })
      }
    },
    !disabled
  )

  const completed = useMemo(() => new Set(s.completed), [s.completed])
  const current = Math.min(s.current, n)
  const finished = s.started && current >= n
  const step = cfg.steps[current]
  const doneStep = (i: number): void => {
    const set = new Set(sRef.current.completed)
    set.add(i)
    let next = i + 1
    while (next < n && set.has(next)) next++
    patch({ completed: [...set].sort((a, b) => a - b), current: next })
  }
  const go = (i: number): void => patch({ current: Math.max(0, Math.min(n, i)) })
  const unticked = (i: number): void => patch({ completed: sRef.current.completed.filter((x) => x !== i) })
  const skipped = cfg.steps.map((st, i) => ({ i, text: st.text })).filter((x) => !completed.has(x.i))

  const submit = (selfScore?: number): void => {
    if (disabled) return
    submitted.current = true
    if (saveTimer.current !== null) window.clearTimeout(saveTimer.current)
    const cur = sRef.current
    void window.study.saveItemScratch(pack.manifest.id, item.id, null).catch(() => undefined)
    onSubmit({ scale: cur.scale, completedSteps: [...cur.completed].sort((a, b) => a - b), notes: cur.notes, durationSeconds: cur.activeSeconds }, selfScore !== undefined ? { selfScore } : undefined)
  }

  const totalTimed = totalTimedSeconds(cfg.steps)
  const active = totalActiveSeconds(cfg.steps)
  const runningElsewhere = cfg.steps.map((_, i) => i).filter((i) => i !== current && (timers.state(i) === 'running' || timers.state(i) === 'done'))
  const leftText = (i: number): string | null => {
    const st = timers.state(i)
    return st === 'running' || st === 'paused' ? formatClock(timers.remainingSeconds(i)) : st === 'done' ? 'Done' : null
  }

  return (
    <div className="pr pr-run">
      <header className="pr-head">
        <div className="pr-head-main">
          <div className="pr-eyebrow"><ChefHat size={13} /> Step by step</div>
          <h3 className="pr-title">{cfg.title}</h3>
          <div className="pr-meta">
            {cfg.yield && <span>Makes {scaledYield(cfg, s.scale)}</span>}
            <span>{n} step{n === 1 ? '' : 's'}</span>
            {totalTimed > 0 && <span>{formatDuration(totalTimed)} on timers{active > 0 && active < totalTimed ? `, ${formatDuration(active)} hands-on` : ''}</span>}
            {s.started && <span>{formatDuration(s.activeSeconds)} so far</span>}
          </div>
        </div>
        {s.started && !finished && <div className="pr-progress" aria-label={`${s.completed.length} of ${n} steps done`}><Bar value={n ? s.completed.length / n : 0} height={8} /><small>{s.completed.length} of {n} done</small></div>}
      </header>

      <div className={`pr-grid${s.started ? ' is-started' : ''}`}>
        <aside className="pr-side" aria-label="Ingredients">
          {(cfg.ingredients?.length ?? 0) > 0 && (
            <section className="pr-card">
              <div className="pr-card-head">
                <h4>Ingredients</h4>
                {cfg.scalable !== false && <ScaleControl cfg={cfg} scale={s.scale} disabled={disabled} onChange={(sc) => patch({ scale: sc })} />}
              </div>
              <IngredientTable cfg={cfg} scale={s.scale} />
              {s.scale !== 1 && <p className="pr-scaled-note">Scaled {scaleLabel(s.scale)}. Timings and baking temperatures do not scale with the amount; keep an eye on the checkpoints.</p>}
            </section>
          )}
        </aside>
        <div className="pr-stage">
          {runningElsewhere.length > 0 && (
            <div className="pr-running" role="status" aria-label="Other timers">
              {runningElsewhere.map((i) => (
                <button key={i} type="button" className={`pr-running-chip${timers.state(i) === 'done' ? ' is-done' : ''}`} onClick={() => go(i)}>
                  <Timer size={13} /> Step {i + 1} <b>{timers.state(i) === 'done' ? 'Time is up' : formatClock(timers.remainingSeconds(i))}</b>
                </button>
              ))}
            </div>
          )}

          {!s.started ? (
            <section className="pr-card pr-intro">
              <h4>{resumed ? 'Welcome back' : 'Ready when you are'}</h4>
              <p>Weigh everything out first, then start. Each step shows what it should look like; timers keep running if you move between steps, and they carry on if you close the app.</p>
              <ul className="pr-intro-list">
                <li>Scale the recipe on the left if you need more or less.</li>
                <li>Tick a step off when it is really done, not when the timer rings.</li>
                <li>Your progress is saved on this computer as you go.</li>
              </ul>
              <Button variant="primary" size="lg" icon={<Play size={16} />} disabled={disabled} onClick={() => patch({ started: true, current: 0 })}>Start cooking</Button>
            </section>
          ) : finished ? (
            <section className="pr-card pr-finish">
              <div className="pr-eyebrow">All steps handled</div>
              <h4>{skipped.length === 0 ? 'Every step is done' : `${s.completed.length} of ${n} steps done`}</h4>
              {skipped.length > 0 && (
                <div className="pr-skipped">
                  <p>You left these out. Go back if you did them after all; they count against your score otherwise.</p>
                  <ul>{skipped.map((x) => <li key={x.i}><span>Step {x.i + 1}: {x.text}</span><Button size="sm" variant="ghost" onClick={() => go(x.i)}>Go to step</Button></li>)}</ul>
                </div>
              )}
              <label className="pr-notes-label" htmlFor="pr-notes">Notes about this run <span>(optional)</span></label>
              <Textarea id="pr-notes" rows={4} value={s.notes} disabled={disabled} placeholder="What did you change? What would you do differently next time?" onChange={(e) => patch({ notes: e.target.value })} />
              {rubric.length > 0 ? (
                <SelfCheck rubric={rubric} busy={disabled} heading="Check your result" submitLabel="Finish and save" onSubmit={(score) => submit(score)} />
              ) : (
                <div className="pr-finish-actions"><Button variant="primary" size="lg" icon={<Check size={16} />} loading={disabled} onClick={() => submit()}>Finish and save</Button></div>
              )}
            </section>
          ) : (
            <section className="pr-card pr-step-card" aria-label={`Step ${current + 1} of ${n}`}>
              <div className="pr-eyebrow">Step {current + 1} of {n}{completed.has(current) ? ' · done' : ''}</div>
              <p className="pr-step-big">{step.text}</p>
              {step.checkpoint && (
                <div className="pr-checkpoint"><Eye size={16} /><div><b>Looks done when</b><span>{step.checkpoint}</span></div></div>
              )}
              {step.timerSeconds ? (
                <TimerPanel
                  total={step.timerSeconds}
                  state={timers.state(current)}
                  left={timers.remainingSeconds(current)}
                  disabled={disabled}
                  onStart={() => timers.start(current)}
                  onPause={() => timers.pause(current)}
                  onReset={() => timers.reset(current)}
                />
              ) : null}
              <div className="pr-step-actions">
                <Button variant="ghost" icon={<ArrowLeft size={15} />} disabled={disabled || current === 0} onClick={() => go(current - 1)}>Back</Button>
                <span className="u-spacer" />
                <Button variant="secondary" icon={<SkipForward size={15} />} disabled={disabled} onClick={() => go(current + 1)}>Skip</Button>
                {completed.has(current) ? (
                  <Button variant="secondary" disabled={disabled} onClick={() => { unticked(current) }}>Untick</Button>
                ) : null}
                <Button variant="primary" size="lg" icon={<Check size={16} />} disabled={disabled} onClick={() => doneStep(current)}>{current === n - 1 ? 'Done: finish' : 'Done: next step'}</Button>
              </div>
              <div className="pr-note-row">
                {noteOpen ? (
                  <Textarea aria-label="Note for this run" rows={2} value={s.notes} disabled={disabled} placeholder="A note for this run" onChange={(e) => patch({ notes: e.target.value })} />
                ) : (
                  <button type="button" className="pr-link" onClick={() => setNoteOpen(true)}><StickyNote size={13} /> Add a note</button>
                )}
              </div>
            </section>
          )}

        </div>
        <section className="pr-card pr-all" aria-label="All steps">
            <div className="pr-card-head"><h4>All steps</h4></div>
            <StepList cfg={cfg} completed={completed} current={s.started && !finished ? current : undefined} onPick={s.started && !disabled ? go : undefined} left={leftText} ring={(i) => timers.state(i) === 'done'} />
          </section>
      </div>
    </div>
  )
}

function TimerPanel({ total, state, left, disabled, onStart, onPause, onReset }: { total: number; state: 'idle' | 'running' | 'paused' | 'done'; left: number; disabled: boolean; onStart(): void; onPause(): void; onReset(): void }): JSX.Element {
  const shown = state === 'done' ? 0 : state === 'idle' ? total : left
  return (
    <div className={`pr-timer is-${state}`} role="timer" aria-label="Step timer">
      <div className="pr-clock" aria-live={state === 'done' ? 'assertive' : 'off'}>{state === 'done' ? "Time's up" : formatClock(shown)}</div>
      <div className="pr-timer-bar"><Bar value={state === 'done' ? 1 : 1 - shown / total} height={6} active={state === 'running'} /></div>
      <div className="pr-timer-btns">
        {state === 'running' ? (
          <Button icon={<Pause size={15} />} disabled={disabled} onClick={onPause}>Pause</Button>
        ) : (
          <Button variant="primary" icon={<Play size={15} />} disabled={disabled} onClick={onStart}>{state === 'paused' ? 'Resume' : state === 'done' ? 'Run again' : `Start ${formatDuration(total)}`}</Button>
        )}
        <Button variant="ghost" icon={<RotateCcw size={14} />} disabled={disabled || state === 'idle'} onClick={onReset}>Reset</Button>
      </div>
    </div>
  )
}
