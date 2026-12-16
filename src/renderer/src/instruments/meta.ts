import { INSTRUMENT_INFO, isCustomInstrumentId, isNativeInstrumentId } from '../../../shared/instruments'
import type { InstrumentId, Pack } from '../../../shared/pack'
import { getInstrument } from './registry'

/** Icon (a PackIcon name) for any instrument id. */
export function instrumentIconName(id: InstrumentId | string): string {
  if (isCustomInstrumentId(id)) return 'Cog'
  return getInstrument(id)?.icon ?? (id === 'sql' ? 'Database' : 'Wrench')
}

/** Display name for any instrument id; custom instruments use the pack's own title. */
export function instrumentTitle(id: InstrumentId | string, pack?: Pick<Pack, 'customInstruments'>): string {
  if (isCustomInstrumentId(id)) return pack?.customInstruments?.find((c) => c.id === id)?.title ?? id.replace(/^custom:/, '')
  if (isNativeInstrumentId(id)) return getInstrument(id)?.title ?? INSTRUMENT_INFO[id].title
  return String(id)
}
