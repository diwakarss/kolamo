// OWNER: UI-STUDIO. STUB created by the foundation phase: replace the contents of this file, keep the export and props.
import { Sparkles } from 'lucide-react'
import { EmptyState } from '../../ui'
export function Studio(_props: { packId?: string }): JSX.Element {
  return (
    <div className="page">
      <EmptyState icon={<Sparkles size={22} />} title="Coming in this build" description="Pack Studio: brief, outline, generate, review (create a new pack, or extend packId)." />
    </div>
  )
}
