// OWNER: UI-PRACTICE. STUB created by the foundation phase: replace the contents of this file, keep the export and props.
import { Mic } from 'lucide-react'
import type { Pack } from '../../../../shared/pack'
import { EmptyState } from '../../ui'
export function Interview(_props: { pack: Pack; sessionId?: string }): JSX.Element {
  return (
    <div className="page">
      <EmptyState icon={<Mic size={22} />} title="Coming in this build" description="Interview: configure, run and review mock interviews." />
    </div>
  )
}
