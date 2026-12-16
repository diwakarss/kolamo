import { Plus } from 'lucide-react'
import type { InstrumentId, InstrumentInfo } from '../../../shared/pack'
import { PackIcon } from '../lib/icons'
import { Badge, Button, EmptyState, Modal, Skeleton } from '../ui'
import './instruments.css'
import { instrumentIconName } from './meta'
import { useCatalog } from './useCatalog'

const GRADING_LABEL: Record<InstrumentInfo['grading'], string> = { computed: 'Checked by the app', compared: 'Compared with a reference', judged: 'Judged by AI or by you', self: 'You rate it yourself' }

/** Pick a native instrument from the catalog to add to a pack. `have` ids are shown as already added. */
export function CatalogModal(props: { open: boolean; onClose: () => void; have: InstrumentId[]; onAdd: (info: InstrumentInfo) => void | Promise<void>; busyId?: string | null }): JSX.Element {
  const { catalog, loading, error } = useCatalog()
  const list = catalog.filter((i) => i.id !== 'sql')
  return (
    <Modal open={props.open} onClose={props.onClose} title="Add a tool" description="Tools are how a pack lets you do and be checked on things a question cannot test." size="lg">
      {loading ? (
        <Skeleton lines={4} />
      ) : error ? (
        <EmptyState compact tone="error" title="Could not load the tools" description={error} />
      ) : (
        <ul className="in-cat" aria-label="Available tools">
          {list.map((i) => {
            const has = props.have.includes(i.id)
            return (
              <li key={i.id} className="in-cat-row">
                <span className="in-cat-icon"><PackIcon name={instrumentIconName(i.id)} size={18} /></span>
                <div className="in-cat-main">
                  <div className="in-cat-title">{i.title} <Badge>{GRADING_LABEL[i.grading]}</Badge></div>
                  <p>{i.description}</p>
                  <div className="t-xs t-muted">Good for: {i.goodFor.join(' · ')}</div>
                </div>
                {has ? <Badge tone="ok">Added</Badge> : <Button size="sm" icon={<Plus size={14} />} loading={props.busyId === i.id} onClick={() => void props.onAdd(i)}>Add</Button>}
              </li>
            )
          })}
          {list.length === 0 && <li className="t-muted t-small">No tools are available in this version.</li>}
        </ul>
      )}
    </Modal>
  )
}
