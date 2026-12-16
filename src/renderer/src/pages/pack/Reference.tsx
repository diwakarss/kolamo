// OWNER: UI-LEARN. STUB created by the foundation phase: replace the contents of this file, keep the export and props.
import { Table2 } from 'lucide-react'
import type { Pack } from '../../../../shared/pack'
import { EmptyState } from '../../ui'
export function Reference(_props: { pack: Pack }): JSX.Element {
  return (
    <div className="page">
      <EmptyState icon={<Table2 size={22} />} title="Coming in this build" description="Reference: searchable cheat sheet." />
    </div>
  )
}
