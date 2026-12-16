import { ChefHat } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { ProcedureConfig } from '../../../../shared/instruments'
import { formatDuration, scaledYield, totalTimedSeconds, validateProcedureConfig } from '../../../../shared/procedure'
import type { EmbedProps } from '../registry'
import { IngredientTable, ScaleControl } from './Ingredients'
import { StepList } from './StepList'
import './procedure.css'

/**
 * Read-only recipe for a lesson: the ingredient table with the scaler, and the steps. No timers, no grading, no progress.
 * config is a procedure config, or { "itemId": "<id of a procedure item in this pack>" } to show that item's recipe.
 */
export function ProcedureEmbed({ pack, config, caption }: EmbedProps<ProcedureConfig & { itemId?: string }>): JSX.Element {
  const source = useMemo(() => {
    const ref = typeof config?.itemId === 'string' ? pack.items.find((i) => i.id === config.itemId) : undefined
    if (config?.itemId && !(ref && ref.type === 'instrument' && ref.instrument === 'procedure')) return { error: `No procedure item "${config.itemId}" in this pack.` }
    return { cfg: ref && ref.type === 'instrument' ? ref.config : config }
  }, [pack.items, config])
  const v = useMemo(() => ('error' in source ? null : validateProcedureConfig(source.cfg, 'embed')), [source])
  const [scale, setScale] = useState(1)
  if ('error' in source || !v?.ok) {
    return <div className="in-embed is-error" role="alert">This recipe block is not set up correctly: {'error' in source ? source.error : v?.issues.find((i) => i.severity === 'error')?.message}</div>
  }
  const cfg = v.ok
  const timed = totalTimedSeconds(cfg.steps)
  return (
    <div className="in-embed pr pr-embed">
      <div className="in-embed-head"><ChefHat size={14} /> Recipe</div>
      <div>
        <h4 className="pr-title" style={{ fontSize: 'var(--fs-lg, 1.15rem)' }}>{cfg.title}</h4>
        <div className="pr-meta">
          {cfg.yield && <span>Makes {scaledYield(cfg, scale)}</span>}
          <span>{cfg.steps.length} steps</span>
          {timed > 0 && <span>{formatDuration(timed)} on timers</span>}
        </div>
      </div>
      <div className="pr-embed-cols">
        {(cfg.ingredients?.length ?? 0) > 0 && (
          <div className="u-stack">
            {cfg.scalable !== false && <ScaleControl cfg={cfg} scale={scale} onChange={setScale} />}
            <IngredientTable cfg={cfg} scale={scale} compact />
          </div>
        )}
        <StepList cfg={cfg} completed={new Set()} />
      </div>
      {caption && <div className="in-embed-caption">{caption}</div>}
    </div>
  )
}
