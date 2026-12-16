// Custom instrument generation. THE FRAMEWORK ONLY: both functions below are stubs that the custom-instrument builder
// replaces. Everything around them (the job plumbing, validation, storage, the sealed frame) already works.
import type { CustomInstrument, OutlineCustomSpec, PackBrief, StudioJob } from '../../shared/pack'
import { isBuiltin, packExists } from '../study/packStore'
import { enqueue, type JobCtx } from './jobs'

export const NOT_YET = 'Custom instrument generation arrives with the custom-instrument builder'

// ═══════════════ STUB: replace in the custom-instrument builder ═══════════════
/**
 * StudyApi.generateInstrument: write a new custom instrument from `spec`, or amend `amendOf` (an existing id) following it.
 * The real version: generate -> validateCustomInstrument (static scan) -> live check in a hidden sealed frame (renderer) ->
 * one repair attempt -> packStore.saveCustomInstrument. Returns the queued job.
 */
export async function generateInstrument(packId: string, spec: string, amendOf?: string): Promise<StudioJob> {
  if (!packExists(packId)) throw new Error(`Pack not found: ${packId}`)
  if (isBuiltin(packId)) throw new Error('Built-in packs are read-only. Duplicate the pack first, then edit the copy.')
  void spec
  void amendOf
  return enqueue('instrument', 'Write a custom tool', packId, [{ key: 'generate', label: 'Write the tool', state: 'pending' }], async (ctx) => {
    ctx.step('generate', 'failed', NOT_YET)
    throw new Error(NOT_YET)
  })
}

// ═══════════════ STUB: replace in the custom-instrument builder ═══════════════
/**
 * Pack generation step: write the custom instrument described by an outline spec. Must report progress on `stepKey`
 * and return the instrument (already validated), or an error string. The generator saves it into the pack.
 */
export async function generateCustomForOutline(
  ctx: JobCtx, packId: string, brief: PackBrief, spec: OutlineCustomSpec, stepKey: string
): Promise<{ ok: true; instrument: CustomInstrument } | { ok: false; error: string }> {
  void packId
  void brief
  void spec
  ctx.step(stepKey, 'failed', NOT_YET)
  return { ok: false, error: NOT_YET }
}
