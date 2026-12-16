// OWNER: UI-STUDIO. STUB created by the foundation phase: replace the contents of this file, keep the export and props.
import { PenLine } from 'lucide-react'
import type { Pack } from '../../../../shared/pack'
import { EmptyState } from '../../ui'
export function Edit(_props: { pack: Pack; section?: string; subId?: string }): JSX.Element {
  return (
    <div className="page">
      <EmptyState icon={<PenLine size={22} />} title="Coming in this build" description="Edit: manifest, modules, lessons, items and cheat sheet." />
    </div>
  )
}
