import { Copy, Download, MoreHorizontal, PenLine, RotateCcw, Sparkles, Trash2 } from 'lucide-react'
import { useState } from 'react'
import type { Pack } from '../../../../../shared/pack'
import { errMsg } from '../../../lib/format'
import { forgetPack } from '../../../lib/place'
import { navigate, paths } from '../../../lib/router'
import { invalidate, invalidatePack, invalidateProgress } from '../../../lib/study'
import { Button, Field, IconButton, Input, Menu, Modal, useToast } from '../../../ui'

/** Export / duplicate / extend / edit / reset / delete for one pack, with confirm modals for the destructive ones. */
export function PackActions({ pack }: { pack: Pick<Pack, 'manifest'> }): JSX.Element {
  const m = pack.manifest
  const builtin = m.origin === 'builtin'
  const toast = useToast()
  const [modal, setModal] = useState<'reset' | 'delete' | null>(null)
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)

  const doExport = async (): Promise<void> => {
    try {
      const r = await window.study.exportPack(m.id)
      if ('path' in r) toast.success('Pack exported', r.path)
    } catch (e) {
      toast.error('Could not export this pack', errMsg(e))
    }
  }
  const doDuplicate = async (): Promise<void> => {
    try {
      const r = await window.study.duplicatePack(m.id, `${m.title} (copy)`)
      invalidate('packs')
      toast.success('Editable copy created', r.manifest.title)
      navigate(paths.pack(r.manifest.id))
    } catch (e) {
      toast.error('Could not duplicate this pack', errMsg(e))
    }
  }
  const doReset = async (): Promise<void> => {
    setBusy(true)
    try {
      await window.study.resetProgress(m.id)
      invalidateProgress(m.id)
      toast.success('Progress reset', 'Lessons read, scores and review schedule are cleared.')
      setModal(null)
    } catch (e) {
      toast.error('Could not reset progress', errMsg(e))
    } finally {
      setBusy(false)
    }
  }
  const doDelete = async (): Promise<void> => {
    setBusy(true)
    try {
      await window.study.deletePack(m.id)
      forgetPack(m.id)
      invalidatePack(m.id)
      toast.success('Pack deleted', m.title)
      navigate(paths.library())
    } catch (e) {
      toast.error('Could not delete this pack', errMsg(e))
      setBusy(false)
    }
  }
  const close = (): void => {
    if (busy) return
    setModal(null)
    setTyped('')
  }

  return (
    <>
      <Menu
        label="Pack actions"
        trigger={({ toggle, open, ref }) => (
          <span ref={ref as never} style={{ display: 'inline-flex' }}>
            <IconButton icon={<MoreHorizontal size={17} />} label="Pack actions" active={open} onClick={toggle} aria-haspopup="menu" aria-expanded={open} />
          </span>
        )}
        items={[
          { id: 'ext', label: 'Extend with AI', icon: <Sparkles size={15} />, onSelect: () => navigate(paths.studio(m.id)) },
          ...(builtin ? [] : [{ id: 'edit', label: 'Edit pack', icon: <PenLine size={15} />, onSelect: () => navigate(paths.pack(m.id, 'edit')) }]),
          { id: 'dup', label: 'Duplicate', icon: <Copy size={15} />, hint: builtin ? 'editable copy' : undefined, onSelect: () => void doDuplicate() },
          { id: 'exp', label: 'Export…', icon: <Download size={15} />, onSelect: () => void doExport() },
          'sep',
          { id: 'reset', label: 'Reset progress…', icon: <RotateCcw size={15} />, onSelect: () => setModal('reset') },
          ...(builtin ? [] : [{ id: 'del', label: 'Delete pack…', icon: <Trash2 size={15} />, danger: true, onSelect: () => setModal('delete') }])
        ]}
      />
      <Modal
        open={modal === 'reset'}
        onClose={close}
        locked={busy}
        size="sm"
        title="Reset progress?"
        description={`This clears lessons read, scores and the review schedule for "${m.title}". The pack content and your private notes are not touched.`}
        footer={
          <>
            <Button variant="ghost" onClick={close} disabled={busy}>Cancel</Button>
            <Button variant="danger" onClick={() => void doReset()} loading={busy}>Reset progress</Button>
          </>
        }
      >
        <p className="t-muted t-small">This cannot be undone.</p>
      </Modal>
      <Modal
        open={modal === 'delete'}
        onClose={close}
        locked={busy}
        size="sm"
        title="Delete this pack?"
        description="The lessons, practice items and your progress are removed from this computer. Private notes for this pack are kept until you clear them."
        footer={
          <>
            <Button variant="ghost" onClick={close} disabled={busy}>Cancel</Button>
            <Button variant="danger" onClick={() => void doDelete()} loading={busy} disabled={typed.trim() !== m.title}>Delete pack</Button>
          </>
        }
      >
        <Field label={`Type "${m.title}" to confirm`}>{(id) => <Input id={id} value={typed} onChange={(e) => setTyped(e.target.value)} autoFocus />}</Field>
      </Modal>
    </>
  )
}
