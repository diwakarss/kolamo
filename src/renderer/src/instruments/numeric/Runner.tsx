import { useEffect, useMemo, useRef, useState } from 'react'
import type { NumericConfig } from '../../../../shared/instruments'
import { formatNumber, parseLooseNumber } from '../../../../shared/numeric'
import { Button, Input, Kbd } from '../../ui'
import type { RunnerProps } from '../registry'

/** Number box with the unit beside it. Enter submits. "1,250.5" and "65 %" are understood. */
export function NumericRunner({ config, disabled, onSubmit }: RunnerProps<NumericConfig>): JSX.Element {
  const [text, setText] = useState('')
  const ref = useRef<HTMLInputElement>(null)
  const value = useMemo(() => parseLooseNumber(text), [text])
  const bad = text.trim() !== '' && value === null
  useEffect(() => {
    if (!disabled) ref.current?.focus({ preventScroll: true })
  }, [disabled])
  const submit = (): void => {
    if (disabled || value === null) return
    onSubmit({ value })
  }
  return (
    <div className="in-num">
      <label className="ir-label" htmlFor="in-num-input">Your answer{config?.unit ? ` (in ${config.unit})` : ''}</label>
      <div className="in-num-row">
        <Input
          id="in-num-input"
          ref={ref}
          inputMode="decimal"
          autoComplete="off"
          spellCheck={false}
          placeholder="Type a number"
          value={text}
          invalid={bad}
          disabled={disabled}
          suffix={config?.unit}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
              e.preventDefault()
              submit()
            }
          }}
        />
        <Button variant="primary" disabled={disabled || value === null} onClick={submit}>
          Check answer <Kbd keys="Enter" />
        </Button>
      </div>
      <div className={`in-num-read${bad ? ' is-bad' : ''}`} aria-live="polite">
        {bad ? 'Type a number such as 1250.5, 1,250.5 or 65 %.' : value !== null ? `Read as ${formatNumber(value)}${config?.unit ? ' ' + config.unit : ''}` : ' '}
      </div>
    </div>
  )
}
