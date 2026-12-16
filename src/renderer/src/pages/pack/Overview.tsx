// OWNER: UI-LEARN. STUB created by the foundation phase: replace the contents of this file, keep the export and props.
import { LayoutDashboard } from 'lucide-react'
import type { Pack, PackProgressSummary } from '../../../../shared/pack'
import { EmptyState } from '../../ui'
export function Overview(_props: { pack: Pack; summary: PackProgressSummary }): JSX.Element {
  return (
    <div className="page">
      <EmptyState icon={<LayoutDashboard size={22} />} title="Coming in this build" description="Overview: readiness by module, what to do next, sources health, recent activity, pack actions." />
    </div>
  )
}
