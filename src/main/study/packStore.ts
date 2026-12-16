// OWNER: CORE. Packs on disk, builtin loading, import/export, manual editing. STUBS created by the foundation phase.
import type {
  CheatEntry, Pack, PackGoal, PackItem, PackLesson, PackManifest, PackSummary, ValidationIssue
} from '../../shared/pack'

export async function listPacks(): Promise<PackSummary[]> {
  return []
}
export async function getPack(_packId: string): Promise<Pack> {
  throw new Error('not implemented: getPack')
}
export async function deletePack(_packId: string): Promise<PackSummary[]> {
  throw new Error('not implemented: deletePack')
}
export async function duplicatePack(_packId: string, _newTitle: string): Promise<PackSummary> {
  throw new Error('not implemented: duplicatePack')
}
export async function exportPack(_packId: string): Promise<{ path: string } | { cancelled: true }> {
  throw new Error('not implemented: exportPack')
}
export async function importPack(): Promise<PackSummary | { cancelled: true }> {
  throw new Error('not implemented: importPack')
}
export async function validatePack(_packId: string): Promise<ValidationIssue[]> {
  return []
}
export type ManifestPatch = Partial<Pick<PackManifest, 'title' | 'subtitle' | 'description' | 'accent' | 'icon' | 'goal' | 'modules'>>
export async function saveManifest(_packId: string, _patch: ManifestPatch): Promise<Pack> {
  throw new Error('not implemented: saveManifest')
}
export async function saveLesson(_packId: string, _lesson: PackLesson): Promise<Pack> {
  throw new Error('not implemented: saveLesson')
}
export async function deleteLesson(_packId: string, _lessonId: string): Promise<Pack> {
  throw new Error('not implemented: deleteLesson')
}
export async function saveItem(_packId: string, _item: PackItem): Promise<Pack> {
  throw new Error('not implemented: saveItem')
}
export async function deleteItem(_packId: string, _itemId: string): Promise<Pack> {
  throw new Error('not implemented: deleteItem')
}
export async function saveCheatsheet(_packId: string, _entries: CheatEntry[]): Promise<Pack> {
  throw new Error('not implemented: saveCheatsheet')
}
export async function createEmptyPack(_title: string, _goal: PackGoal): Promise<PackSummary> {
  throw new Error('not implemented: createEmptyPack')
}
export async function setLessonVerified(_packId: string, _lessonId: string, _verified: boolean): Promise<Pack> {
  throw new Error('not implemented: setLessonVerified')
}
