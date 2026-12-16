import { Check, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { NumericConfig } from '../../../../shared/instruments'
import { checkNumeric, formatNumber, parseLooseNumber, validateNumericConfig, withUnit } from '../../../../shared/numeric'
import { Button, Input } from '../../ui'
import { PackIcon } from '../../lib/icons'
import { MarkdownView } from '../../ui'
import type { EmbedProps } from '../registry'

/** A small "check your number" box for lessons. Nothing is graded or recorded. config.prompt is the question shown above it. */
export function NumericEmbed({ config, caption }: EmbedProps<NumericConfig & { prompt?: string }>): JSX.Element {
  const v = useMemo(() => validateNumericConfig(config, 'embed'), [config])
  const [text, setText] = useState('')
  const [checked, setChecked] = useState<{ ok: boolean; value: number } | null>(null)
  const cfg = v.ok
  if (!cfg) return <div className="in-embed is-error" role="alert">This number box is not set up correctly: {v.issues.find((i) => i.severity === 'error')?.message}</div>
  const value = parseLooseNumber(text)
  const check = (): void => {
    if (value === null) return
    setChecked({ ok: checkNumeric(cfg, value).ok, value })
  }
  const prompt = typeof config?.prompt === 'string' ? config.prompt : ''
  return (
    <div className="in-embed">
      <div className="in-embed-head"><PackIcon name="Calculator" size={14} /> Check your number</div>
      {prompt && <MarkdownView source={prompt} />}
      <div className="in-num-row" style={{ maxWidth: 360 }}>
        <Input
          aria-label="Your number"
          inputMode="decimal"
          autoComplete="off"
          placeholder="Type a number"
          value={text}
          suffix={cfg.unit}
          onChange={(e) => { setText(e.target.value); setChecked(null) }}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); check() } }}
        />
        <Button disabled={value === null} onClick={check}>Check</Button>
      </div>
      {checked && (
        <div className={`in-embed-verdict ${checked.ok ? 'is-ok' : 'is-bad'}`} role="status">
          {checked.ok ? <Check size={15} /> : <X size={15} />}
          {checked.ok ? `Yes: ${withUnit(cfg.answer, cfg.unit)}.` : `Not quite: you typed ${formatNumber(checked.value)}. The answer is ${withUnit(cfg.answer, cfg.unit)}.`}
        </div>
      )}
      {checked && cfg.workedSolutionMd && <MarkdownView source={cfg.workedSolutionMd} />}
      {caption && <div className="in-embed-caption">{caption}</div>}
    </div>
  )
}
