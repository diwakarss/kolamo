import { CreateFlow } from './CreateFlow'
import { Extend } from './Extend'
import './studioCommands'

/** Pack Studio. No packId: create a new pack (brief, outline, generate, review). With packId: extend or improve that pack. */
export function Studio({ packId }: { packId?: string }): JSX.Element {
  return packId ? <Extend packId={packId} key={packId} /> : <CreateFlow />
}
