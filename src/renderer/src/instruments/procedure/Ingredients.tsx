import { Minus, Plus } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { ProcedureConfig } from '../../../../shared/instruments'
import { SCALE_PRESETS, bakersPercentages, clampScale, formatPct, scaleForYield, scaleLabel, scaleQuantity, scaledYield } from '../../../../shared/procedure'
import { Input, SegmentedControl } from '../../ui'

/** ½× / 1× / 2× / custom yield. Controlled: the parent keeps the scale. */
export function ScaleControl({ cfg, scale, onChange, disabled }: { cfg: ProcedureConfig; scale: number; onChange(s: number): void; disabled?: boolean }): JSX.Element | null {
  const preset = (SCALE_PRESETS as readonly number[]).includes(scale) ? String(scale) : 'custom'
  const [custom, setCustom] = useState(false)
  const showCustom = custom || preset === 'custom'
  const base = cfg.yield
  return (
    <div className="pr-scale">
      <SegmentedControl
        size="sm"
        ariaLabel="Scale the recipe"
        value={showCustom ? 'custom' : preset}
        onChange={(v) => {
          if (disabled) return
          if (v === 'custom') setCustom(true)
          else {
            setCustom(false)
            onChange(Number(v))
          }
        }}
        options={[...SCALE_PRESETS.map((p) => ({ value: String(p), label: scaleLabel(p) })), { value: 'custom', label: base ? 'Yield' : 'Custom' }]}
      />
      {showCustom && (
        <div className="pr-scale-custom">
          {base ? (
            <label className="pr-scale-field">
              <span>Make</span>
              <Input
                aria-label={`How many ${base.unit || 'units'} to make`}
                type="number"
                min={0}
                step="any"
                value={Number.isFinite(base.amount * scale) ? Math.round(base.amount * scale * 100) / 100 : ''}
                disabled={disabled}
                suffix={base.unit}
                onChange={(e) => {
                  const s = scaleForYield(cfg, Number(e.target.value))
                  if (s !== null) onChange(clampScale(s))
                }}
              />
            </label>
          ) : (
            <label className="pr-scale-field">
              <span>Times</span>
              <Input aria-label="Scale factor" type="number" min={0.1} step="any" value={scale} disabled={disabled} suffix="×" onChange={(e) => { const n = Number(e.target.value); if (n > 0) onChange(clampScale(n)) }} />
            </label>
          )}
          <span className="pr-scale-btns">
            <button type="button" className="pr-nudge" aria-label="Smaller" disabled={disabled} onClick={() => onChange(clampScale(Math.round((scale - 0.25) * 100) / 100))}><Minus size={14} /></button>
            <button type="button" className="pr-nudge" aria-label="Larger" disabled={disabled} onClick={() => onChange(clampScale(Math.round((scale + 0.25) * 100) / 100))}><Plus size={14} /></button>
          </span>
        </div>
      )}
    </div>
  )
}

/** The ingredient table at a scale, with a baker's-percentage column when the recipe has a base ingredient. */
export function IngredientTable({ cfg, scale, compact }: { cfg: ProcedureConfig; scale: number; compact?: boolean }): JSX.Element | null {
  const ingredients = cfg.ingredients ?? []
  const table = useMemo(() => bakersPercentages(ingredients), [ingredients])
  if (!ingredients.length) return null
  const yieldText = scaledYield(cfg, scale)
  return (
    <div className={`pr-ing${compact ? ' is-compact' : ''}`}>
      <table className="pr-table">
        <caption className="pr-sr">Ingredients{yieldText ? `, makes ${yieldText}` : ''}</caption>
        <thead>
          <tr><th scope="col">Ingredient</th><th scope="col" className="is-num">Amount</th>{table && <th scope="col" className="is-num" title="Baker's percentage: each ingredient as a share of the flour weight">Baker's %</th>}</tr>
        </thead>
        <tbody>
          {ingredients.map((ing, i) => {
            const q = scaleQuantity(ing.qty, ing.unit, scale)
            const row = table?.rows[i]
            return (
              <tr key={i}>
                <th scope="row">
                  <span>{ing.name}</span>
                  {ing.note && <small>{ing.note}</small>}
                  {q.note && <small className="pr-warn">{q.note}</small>}
                </th>
                <td className="is-num"><b>{q.text}</b></td>
                {table && <td className="is-num pr-pct">{row && row.pct !== null ? formatPct(row.pct) : ''}</td>}
              </tr>
            )
          })}
        </tbody>
        {table && table.hydration !== null && (
          <tfoot><tr><th scope="row">Hydration</th><td className="is-num" colSpan={2}><b>{formatPct(table.hydration)}</b> <span>water ÷ flour</span></td></tr></tfoot>
        )}
      </table>
    </div>
  )
}
