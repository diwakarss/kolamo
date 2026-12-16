import { useMemo } from 'react'
import type { CanvasConfig } from '../../../../shared/instruments'
import { playbackSteps, validateEmbedConfig } from '../../../../shared/canvas'
import { PackIcon } from '../../lib/icons'
import type { EmbedProps } from '../registry'
import { Playback } from './Playback'

/**
 * A lesson block that plays a pattern stroke by stroke. config: a canvas config with `grid` and either `steps` (drawing
 * order) or `reference` (each stroke is a step). `task` and `snap` are optional here.
 */
export function CanvasEmbed({ config, caption }: EmbedProps<Partial<CanvasConfig>>): JSX.Element {
  const v = useMemo(() => validateEmbedConfig(config), [config])
  const cfg = v.ok
  const steps = useMemo(() => (cfg ? playbackSteps(cfg) : []), [cfg])
  if (!cfg || steps.length === 0) {
    return <div className="in-embed is-error" role="alert">This drawing block is not set up correctly: {cfg ? 'it has no steps or reference to play.' : v.issues.find((i) => i.severity === 'error')?.message}</div>
  }
  return (
    <div className="in-embed in-cv-embed">
      <div className="in-embed-head"><PackIcon name="PenTool" size={14} /> Watch the stroke order</div>
      <Playback grid={cfg.grid} steps={steps} symmetry={cfg.symmetry} label={caption || 'Pattern'} />
      {caption && <div className="in-embed-caption">{caption}</div>}
    </div>
  )
}
