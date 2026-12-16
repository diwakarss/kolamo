import { Check } from 'lucide-react'
import { cx } from './cx'

export interface StepperProps {
  steps: { id: string; label: string; hint?: string }[]
  /** Zero-based index of the current step. */
  current: number
  /** Called when a completed (earlier) step is clicked. Omit to make it read-only. */
  onSelect?: (index: number) => void
  className?: string
}

export function Stepper({ steps, current, onSelect, className }: StepperProps): JSX.Element {
  return (
    <ol className={cx('ui-stepper', className)}>
      {steps.map((s, i) => {
        const state = i < current ? 'done' : i === current ? 'current' : 'todo'
        const clickable = !!onSelect && i < current
        return (
          <li key={s.id} className={cx('ui-step', `is-${state}`)} aria-current={state === 'current' ? 'step' : undefined}>
            <button type="button" className="ui-step-btn" disabled={!clickable} onClick={() => onSelect?.(i)}>
              <span className="ui-step-dot">{state === 'done' ? <Check size={13} strokeWidth={3} /> : i + 1}</span>
              <span className="ui-step-text">
                <span className="ui-step-label">{s.label}</span>
                {s.hint && <span className="ui-step-hint">{s.hint}</span>}
              </span>
            </button>
            {i < steps.length - 1 && <span className="ui-step-line" aria-hidden />}
          </li>
        )
      })}
    </ol>
  )
}
