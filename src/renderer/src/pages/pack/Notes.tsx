// OWNER: UI-LEARN. STUB created by the foundation phase: replace the contents of this file, keep the export and props.
import { NotebookPen } from 'lucide-react'
import type { Pack } from '../../../../shared/pack'
import { EmptyState } from '../../ui'
export function Notes(_props: { pack: Pack }): JSX.Element {
  return (
    <div className="page">
      <EmptyState icon={<NotebookPen size={22} />} title="Coming in this build" description="Notes: private notes and your stories." />
    </div>
  )
}
