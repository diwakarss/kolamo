// OWNER: AI. Outline / generate / extend / moreItems / regenerateLesson / verifySources. STUBS.
import type { ItemType, PackBrief, PackOutline, StudioJob } from '../../shared/pack'

export async function draftOutline(_brief: PackBrief): Promise<StudioJob> {
  throw new Error('not implemented: draftOutline')
}
export async function generatePack(_brief: PackBrief, _outline: PackOutline): Promise<StudioJob> {
  throw new Error('not implemented: generatePack')
}
export async function extendPack(_packId: string, _request: string): Promise<StudioJob> {
  throw new Error('not implemented: extendPack')
}
export async function moreItems(
  _packId: string, _moduleId: string, _type: Exclude<ItemType, 'sql'>, _count: number, _focus: string
): Promise<StudioJob> {
  throw new Error('not implemented: moreItems')
}
export async function regenerateLesson(_packId: string, _lessonId: string, _instruction: string): Promise<StudioJob> {
  throw new Error('not implemented: regenerateLesson')
}
export async function verifySources(_packId: string): Promise<StudioJob> {
  throw new Error('not implemented: verifySources')
}
