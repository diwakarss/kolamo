// OWNER: AI. answer() for all item types (auto, AI, self). STUB.
import type { AnswerPayload, GradeOutcome } from '../../shared/pack'

export async function answer(_packId: string, _itemId: string, _payload: AnswerPayload): Promise<GradeOutcome> {
  throw new Error('not implemented: answer')
}
