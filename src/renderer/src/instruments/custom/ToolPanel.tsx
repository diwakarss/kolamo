// The trust panel of a custom tool: answers "can I rely on this?" at a glance (is it checked, what can it do, how is it
// graded), shows the source, and lets the learner report a problem (amend job with live progress), go back to the previous
// version, or remove the tool. Used by the item runner, the lesson embed and the pack editor.
import { AlertTriangle, CheckCircle2, Circle, Code2, Flag, History, Loader2, ShieldCheck, Sparkles, Trash2, Undo2, XCircle } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { CUSTOM_HISTORY_MAX, GRADING_PLAIN, SEALED_PLAIN, verifiedState } from '../../../../shared/customTools'
import type { CustomInstrument, Pack, StudioJob } from '../../../../shared/pack'
import { errMsg } from '../../lib/format'
import { invalidatePack, trackJob, useJob } from '../../lib/study'
import { Button, Checkbox, CodeBlock, Modal, Textarea, useToast } from '../../ui'
import './custom.css'

const fmtDate = (iso: string | undefined): string => {
  if (!iso) return ''
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
}

/** The small badge shown on every custom tool; opens the panel. */
export function ToolBadge({ tool, onClick }: { tool: Pick<CustomInstrument, 'origin' | 'verified'>; onClick(): void }): JSX.Element {
  const v = verifiedState(tool)
  const label = tool.origin === 'generated' ? 'AI-built tool' : 'Hand-written tool'
  const tip = v === 'verified' ? 'Checked by the app. Click for details.' : v === 'failed' ? 'The last check failed. Click for details.' : 'Not live-checked. Click for details.'
  return (
    <button type="button" className="ct-badge" onClick={onClick} title={tip} aria-label={`${label}, ${v === 'verified' ? 'checked' : v === 'failed' ? 'check failed' : 'not live-checked'}. Open details`}>
      {tool.origin === 'generated' ? <Sparkles size={12} /> : <Code2 size={12} />}
      {label}
      <span className={`ct-dot is-${v}`} aria-hidden="true" />
    </button>
  )
}

export function VerifiedBlock({ tool }: { tool: Pick<CustomInstrument, 'verified'> }): JSX.Element {
  const v = verifiedState(tool)
  const when = fmtDate(tool.verified?.at)
  return (
    <div className={`ct-status is-${v}`}>
      {v === 'verified' ? <ShieldCheck size={18} /> : <AlertTriangle size={18} />}
      <div>
        {v === 'verified' && <><strong>Checked{when ? ` on ${when}` : ''}</strong>The app ran this tool in a sealed frame with its example tasks: it started in time, drew itself, raised no errors{tool.verified?.notes.some((n) => /selfTest/.test(n)) ? ' and passed its own scoring test' : ''}.</>}
        {v === 'unverified' && <><strong>Not live-checked</strong>It passed the safety scan, but the app has not run it in its checker (no window was available, or it was written by hand). It still runs sealed.</>}
        {v === 'failed' && <><strong>The last check failed{when ? ` (${when})` : ''}</strong>It may not work properly. Use Report a problem to ask for a fixed version.</>}
        {tool.verified && tool.verified.notes.length > 0 && (
          <ul>{tool.verified.notes.slice(0, 5).map((n, i) => <li key={i}>{n}</li>)}</ul>
        )}
      </div>
    </div>
  )
}

/** The steps of a tool job (write, scan, live check, repair, save), as a compact list. Also used by Studio's Add a tool. */
export function ToolJobSteps({ job }: { job: StudioJob }): JSX.Element {
  return (
    <ul className="ct-steps">
      {job.steps.filter((s) => s.state !== 'pending' || job.state === 'running' || job.state === 'queued').map((s) => (
        <li key={s.key} className={`is-${s.state}`}>
          {s.state === 'done' ? <CheckCircle2 size={14} className="ct-ok" /> : s.state === 'running' ? <Loader2 size={14} className="ui-spin" /> : s.state === 'failed' ? <XCircle size={14} className="ct-bad" /> : <Circle size={14} className="ct-wait" />}
          <span><b>{s.label.replace(/^.* · /, '')}</b>{s.detail ? <span className="t-muted"> {s.detail}</span> : null}</span>
        </li>
      ))}
    </ul>
  )
}

export interface ToolPanelProps {
  open: boolean
  onClose(): void
  pack: Pack
  tool: CustomInstrument
  /** Open with the "Report a problem" box in view. */
  focusReport?: boolean
  /** The tool was removed (the panel closes itself first). */
  onRemoved?(): void
}

export function ToolPanel({ open, onClose, pack, tool, focusReport, onRemoved }: ToolPanelProps): JSX.Element | null {
  const toast = useToast()
  const packId = pack.manifest.id
  const readOnly = pack.manifest.origin === 'builtin'
  const [showSource, setShowSource] = useState(false)
  const [note, setNote] = useState('')
  const [jobId, setJobId] = useState<string | null>(null)
  const [sending, setSending] = useState(false)
  const [confirmRemove, setConfirmRemove] = useState(false)
  const [alsoDelete, setAlsoDelete] = useState(false)
  const [busy, setBusy] = useState(false)
  const job = useJob(jobId)
  const reportRef = useRef<HTMLTextAreaElement>(null)
  const seen = useRef<string | null>(null)
  const progressRef = useRef<HTMLDivElement>(null)

  const users = useMemo(() => pack.items.filter((i) => i.type === 'instrument' && i.instrument === tool.id), [pack.items, tool.id])
  const use = pack.manifest.instruments.find((u) => u.id === tool.id)
  const bytes = new TextEncoder().encode(tool.html).length
  const versions = tool.history?.length ?? 0

  useEffect(() => {
    if (open && focusReport) window.setTimeout(() => reportRef.current?.focus(), 50)
  }, [open, focusReport])

  // the amend job finished: the pack reloads and the open tool restarts on the new document
  useEffect(() => {
    if (!job || seen.current === `${job.id}:${job.state}`) return
    if (job.state === 'done') {
      seen.current = `${job.id}:${job.state}`
      invalidatePack(packId)
      toast.success('New version in place', 'The tool restarted with your change. The old version is kept if you want to go back.')
      setNote('')
    } else if (job.state === 'failed' || job.state === 'cancelled') seen.current = `${job.id}:${job.state}`
  }, [job, packId, toast])

  useEffect(() => {
    if (jobId) progressRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [jobId, job?.state])

  const report = async (): Promise<void> => {
    setSending(true)
    try {
      const j = await window.study.generateInstrument(packId, note.trim() || 'It does not work as expected', tool.id)
      trackJob(j)
      setJobId(j.id)
    } catch (e) {
      toast.error('Could not ask for a new version', errMsg(e))
    } finally {
      setSending(false)
    }
  }
  const revert = async (): Promise<void> => {
    setBusy(true)
    try {
      await window.study.revertCustomInstrument(packId, tool.id)
      invalidatePack(packId)
      setJobId(null)
      toast.success('Back to the previous version')
    } catch (e) {
      toast.error('Could not go back', errMsg(e))
    } finally {
      setBusy(false)
    }
  }
  const remove = async (): Promise<void> => {
    setBusy(true)
    try {
      await window.study.deleteCustomInstrument(packId, tool.id, alsoDelete)
      invalidatePack(packId)
      toast.success('Tool removed', alsoDelete && users.length ? `${users.length} item${users.length === 1 ? '' : 's'} deleted with it.` : undefined)
      setConfirmRemove(false)
      onClose()
      onRemoved?.()
    } catch (e) {
      toast.error('Could not remove the tool', errMsg(e))
    } finally {
      setBusy(false)
    }
  }

  if (!open) return null
  const running = !!job && (job.state === 'running' || job.state === 'queued')
  return (
    <>
      <Modal open={open && !confirmRemove} onClose={onClose} size="lg" title={tool.title} description={<span className="ct-toolrow"><ToolBadge tool={tool} onClick={() => undefined} /><span className="t-muted t-small">{bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} KB`} - {tool.origin === 'generated' ? 'written by the AI engine' : 'written by hand'}</span></span>}>
        <div className="u-stack">
          <VerifiedBlock tool={tool} />
          <div className="ct-grid">
            <div className="ct-block"><h4>What it is for</h4><p>{tool.description || tool.title}{use?.purpose && use.purpose !== tool.description ? ` ${use.purpose}` : ''}</p></div>
            <div className="ct-block"><h4>How your result is checked</h4><p>{GRADING_PLAIN[tool.grading]}</p></div>
          </div>
          <div className="ct-grid">
            <div className="ct-block ct-can"><h4>What it can do</h4><ul><li>Show you things and react to what you click or type</li><li>Remember your progress in this item</li><li>Send its result back to the app when you finish</li></ul></div>
            <div className="ct-block ct-cannot"><h4>What it cannot do</h4><ul><li>Reach the internet or any file on your computer</li><li>See your notes, other packs or your progress</li><li>Open windows or change the app</li></ul></div>
          </div>
          <p className="t-small t-muted" style={{ margin: 0 }}>{SEALED_PLAIN}</p>

          <div className="ct-actions">
            <Button icon={<Code2 size={14} />} onClick={() => setShowSource((v) => !v)}>{showSource ? 'Hide source' : `View source (${(bytes / 1024).toFixed(1)} KB)`}</Button>
            {versions > 0 && !readOnly && <Button icon={<Undo2 size={14} />} loading={busy} onClick={() => void revert()}>Revert to previous version</Button>}
            {!readOnly && <Button variant="ghost" icon={<Trash2 size={14} />} onClick={() => setConfirmRemove(true)}>Remove this tool</Button>}
          </div>
          {showSource && <CodeBlock language="html" code={tool.html} maxHeight={320} title={`${tool.id} - read only`} />}

          <section className="ct-section" aria-labelledby="ct-report-h">
            <h3 id="ct-report-h"><Flag size={14} style={{ verticalAlign: '-2px' }} /> Report a problem</h3>
            {readOnly ? (
              <p className="t-small t-muted" style={{ margin: 0 }}>This pack is built in and read-only. Duplicate the pack to change its tools.</p>
            ) : (
              <>
                <Textarea ref={reportRef} rows={3} placeholder='What went wrong or what should change? For example "the timer is too fast" or "add a hint button".' value={note} onChange={(e) => setNote(e.target.value)} disabled={running} aria-label="What went wrong" />
                <div className="u-row">
                  <Button variant="primary" loading={sending || running} onClick={() => void report()}>Ask for a new version</Button>
                  <span className="t-small t-muted">Pack Studio rewrites the tool, checks it, and keeps the old version{versions >= CUSTOM_HISTORY_MAX ? ' (the oldest of the last three is dropped)' : ''}.</span>
                </div>
                {job && (
                  <div className="u-stack" aria-live="polite" ref={progressRef}>
                    <ToolJobSteps job={job} />
                    {job.state === 'done' && <div className="t-small" style={{ color: 'var(--ok)' }}><CheckCircle2 size={13} style={{ verticalAlign: '-2px' }} /> New version in place. Not right? Use Revert to previous version.</div>}
                    {job.state === 'failed' && <div className="t-small" role="alert" style={{ color: 'var(--danger)' }}>It could not be done: {job.error}. Nothing was changed.</div>}
                  </div>
                )}
              </>
            )}
          </section>
          {versions > 0 && (
            <div className="ct-block"><h4><History size={11} style={{ verticalAlign: '-1px' }} /> Earlier versions kept ({versions} of {CUSTOM_HISTORY_MAX})</h4>
              <ul className="ct-versions">{tool.history!.map((h, i) => <li key={i}>{fmtDate(h.at) || 'Earlier'}{h.note ? ` - ${h.note}` : ''}</li>)}</ul>
            </div>
          )}
        </div>
      </Modal>

      <Modal
        open={open && confirmRemove}
        onClose={() => !busy && setConfirmRemove(false)}
        size="sm"
        title={users.length && !alsoDelete ? 'This tool is in use' : `Remove "${tool.title}"?`}
        footer={<><Button onClick={() => setConfirmRemove(false)} disabled={busy}>Keep it</Button><Button variant="danger" loading={busy} disabled={users.length > 0 && !alsoDelete} onClick={() => void remove()}>{users.length ? `Remove and delete ${users.length} item${users.length === 1 ? '' : 's'}` : 'Remove the tool'}</Button></>}
      >
        {users.length > 0 ? (
          <div className="u-stack">
            <p className="t-small" style={{ margin: 0 }}>{users.length} practice item{users.length === 1 ? ' uses' : 's use'} this tool, so it cannot be removed on its own:</p>
            <ul className="t-small" style={{ margin: 0, paddingLeft: '1.1em' }}>
              {users.slice(0, 8).map((i) => <li key={i.id}>{i.title}</li>)}
              {users.length > 8 && <li>and {users.length - 8} more</li>}
            </ul>
            <Checkbox checked={alsoDelete} onChange={setAlsoDelete} label={`Also delete these ${users.length} item${users.length === 1 ? '' : 's'}`} />
            <p className="t-small t-muted" style={{ margin: 0 }}>Deleting items also removes the progress recorded on them.</p>
          </div>
        ) : (
          <p className="t-small t-muted" style={{ margin: 0 }}>No practice items use it. The tool and its saved versions are deleted from this pack.</p>
        )}
      </Modal>
    </>
  )
}
