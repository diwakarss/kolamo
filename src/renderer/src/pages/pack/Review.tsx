// OWNER: UI-PRACTICE. STUB created by the foundation phase: replace the contents of this file, keep the export and props.
import { RotateCcw } from 'lucide-react'
import type { Pack } from '../../../../shared/pack'
import { EmptyState } from '../../ui'
export function Review(_props: { pack: Pack }): JSX.Element {
  return (
    <div className="page">
      <EmptyState icon={<RotateCcw size={22} />} title="Coming in this build" description="Review: spaced-review session." />
    </div>
  )
}
