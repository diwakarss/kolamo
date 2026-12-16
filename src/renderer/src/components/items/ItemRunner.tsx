// OWNER: UI-PRACTICE. STUB created by the foundation phase: replace the contents of this file, keep the export and props.
import { ClipboardList } from 'lucide-react'
import type { GradeOutcome, Pack, PackItem } from '../../../../shared/pack'
import { EmptyState } from '../../ui'

export function ItemRunner(_props: { pack: Pack; item: PackItem; onDone?: (o: GradeOutcome) => void }): JSX.Element {
  return <EmptyState compact icon={<ClipboardList size={20} />} title="Coming in this build" description="Item runner: answer any item type and show the graded outcome." />
}
