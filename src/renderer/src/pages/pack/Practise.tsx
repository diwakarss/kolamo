// OWNER: UI-PRACTICE. STUB created by the foundation phase: replace the contents of this file, keep the export and props.
import { ClipboardList } from 'lucide-react'
import type { Pack } from '../../../../shared/pack'
import { EmptyState } from '../../ui'
export function Practise(_props: { pack: Pack; itemId?: string }): JSX.Element {
  return (
    <div className="page-wide">
      <EmptyState icon={<ClipboardList size={22} />} title="Coming in this build" description="Practise: the item board." />
    </div>
  )
}
