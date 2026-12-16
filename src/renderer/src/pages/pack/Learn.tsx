// OWNER: UI-LEARN. STUB created by the foundation phase: replace the contents of this file, keep the export and props.
import { BookOpen } from 'lucide-react'
import type { Pack } from '../../../../shared/pack'
import { EmptyState } from '../../ui'
export function Learn(_props: { pack: Pack; lessonId?: string }): JSX.Element {
  return (
    <div className="page">
      <EmptyState icon={<BookOpen size={22} />} title="Coming in this build" description="Learn: module list and the lesson reader." />
    </div>
  )
}
