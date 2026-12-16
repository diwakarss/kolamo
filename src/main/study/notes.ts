// OWNER: CORE. Private notes and stories (stored outside the pack; never exported). STUBS.
import type { PrivateNotes } from '../../shared/pack'

export async function getNotes(packId: string): Promise<PrivateNotes> {
  return { packId, notesMd: '', stories: [] }
}
export async function saveNotes(_notes: PrivateNotes): Promise<PrivateNotes> {
  throw new Error('not implemented: saveNotes')
}
