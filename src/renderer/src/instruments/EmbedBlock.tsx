// Renders a fenced ```instrument block from a lesson (or any markdown) through the registered instrument's Embed.
// The block is JSON: { "instrument": "numeric", "config": { ... }, "caption": "optional" }.
import { AlertTriangle } from 'lucide-react'
import { Suspense } from 'react'
import { isCustomInstrumentId, isNativeInstrumentId } from '../../../shared/instruments'
import { Skeleton } from '../ui/Skeleton'
import './index'
import './instruments.css'
import { CustomEmbed } from './custom/CustomEmbed'
import { useInstrumentPack } from './PackContext'
import { getInstrument } from './registry'

function EmbedError({ message, detail }: { message: string; detail?: string }): JSX.Element {
  return (
    <div className="in-embed is-error" role="alert">
      <div className="in-embed-head"><AlertTriangle size={14} /> Tool block problem</div>
      <div>{message}</div>
      {detail && <pre className="t-xs t-mono" style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{detail}</pre>}
    </div>
  )
}

export function EmbedBlock({ source }: { source: string }): JSX.Element {
  const pack = useInstrumentPack()
  let parsed: unknown
  try {
    parsed = JSON.parse(source)
  } catch (e) {
    return <EmbedError message="This tool block is not valid JSON." detail={e instanceof Error ? e.message : String(e)} />
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return <EmbedError message='A tool block must be a JSON object like { "instrument": "numeric", "config": { ... } }.' />
  const { instrument, config, caption } = parsed as { instrument?: unknown; config?: unknown; caption?: unknown }
  if (typeof instrument !== 'string' || !(isNativeInstrumentId(instrument) || isCustomInstrumentId(instrument))) return <EmbedError message={`Unknown tool "${String(instrument)}".`} />
  if (isCustomInstrumentId(instrument)) {
    if (!pack) return <EmbedError message="This tool block needs a pack, and none is open." />
    return <CustomEmbed pack={pack} id={instrument} config={config ?? {}} caption={typeof caption === 'string' ? caption : undefined} />
  }
  const inst = getInstrument(instrument)
  if (!inst?.Embed) return <EmbedError message={inst ? `The ${inst.title} tool cannot be shown inside a lesson.` : `The "${instrument}" tool is not available in this version of the app.`} />
  if (!pack) return <EmbedError message="This tool block needs a pack, and none is open." />
  const Embed = inst.Embed
  return (
    <Suspense fallback={<Skeleton height={90} radius={10} />}>
      <Embed pack={pack} config={config ?? {}} caption={typeof caption === 'string' ? caption : undefined} />
    </Suspense>
  )
}
