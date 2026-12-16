import { Check, Clock } from 'lucide-react'
import type { ProcedureConfig } from '../../../../shared/instruments'
import { formatDuration } from '../../../../shared/procedure'

/** The ordered steps with a check mark, a timer chip and the live time left. `onPick` makes a step the current one. */
export function StepList({ cfg, completed, current, onPick, left, ring }: {
  cfg: ProcedureConfig
  completed: ReadonlySet<number>
  current?: number
  onPick?(i: number): void
  left?(i: number): string | null
  ring?: (i: number) => boolean
}): JSX.Element {
  return (
    <ol className="pr-steps">
      {cfg.steps.map((s, i) => {
        const done = completed.has(i)
        const live = left?.(i)
        return (
          <li key={i} className={`pr-step${done ? ' is-done' : ''}${current === i ? ' is-current' : ''}`}>
            <button type="button" className="pr-step-btn" disabled={!onPick} onClick={() => onPick?.(i)} aria-current={current === i ? 'step' : undefined}>
              <span className="pr-step-n" aria-hidden>{done ? <Check size={13} /> : i + 1}</span>
              <span className="pr-step-text">{s.text}</span>
              {s.timerSeconds ? (
                <span className={`pr-chip${live ? ' is-live' : ''}${ring?.(i) ? ' is-done' : ''}`}><Clock size={11} /> {live ?? formatDuration(s.timerSeconds)}</span>
              ) : null}
            </button>
          </li>
        )
      })}
    </ol>
  )
}
