// Extend flow: "Add a tool". Describe it, pick how it is checked, let Pack Studio write and check it, then TRY it with each
// example config before it goes into the pack: Add to pack / Ask for changes / Discard.
import { Check, Puzzle, RotateCw, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { CustomInstrument, Pack, StudioJob } from '../../../../shared/pack'
import { VerifiedBlock, ToolBadge, ToolJobSteps } from '../../instruments/custom/ToolPanel'
import { ToolPreview } from '../../instruments/custom/ToolPreview'
import { errMsg } from '../../lib/format'
import { invalidatePack, trackJob, useJob } from '../../lib/study'
import { Button, Card, Field, Input, Select, Textarea, useToast } from '../../ui'
import { Callout } from './common'
import { ToolIdeaChips, ToolLimitsNote, type ToolIdea } from './ToolIdeas'
import '../../instruments/custom/custom.css'

const GRADINGS: { value: CustomInstrument['grading']; label: string }[] = [
  { value: 'computed', label: 'The tool scores it (a fixed rule)' },
  { value: 'judged', label: 'Judged against a rubric' },
  { value: 'self', label: 'The learner rates it' }
]

export function AddTool({ pack, disabled }: { pack: Pack; disabled?: boolean }): JSX.Element {
  const toast = useToast()
  const packId = pack.manifest.id
  const [title, setTitle] = useState('')
  const [spec, setSpec] = useState('')
  const [grading, setGrading] = useState<CustomInstrument['grading']>('computed')
  const [jobId, setJobId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [cand, setCand] = useState<CustomInstrument | null>(null)
  const [changes, setChanges] = useState('')
  const [asking, setAsking] = useState(false)
  const [added, setAdded] = useState<CustomInstrument | null>(null)
  const job: StudioJob | null = useJob(jobId)
  const running = !!job && (job.state === 'running' || job.state === 'queued')

  useEffect(() => {
    if (job?.state === 'done' && job.instrument) setCand(job.instrument)
  }, [job?.state, job?.instrument])

  const start = async (text: string, amend?: CustomInstrument): Promise<void> => {
    setBusy(true)
    setErr(null)
    try {
      const j = amend
        ? await window.study.generateInstrument(packId, text, amend.id, { preview: true, base: amend })
        : await window.study.generateInstrument(packId, text, undefined, { title: title.trim() || undefined, grading, preview: true })
      trackJob(j)
      setJobId(j.id)
      setCand(null)
      setAdded(null)
    } catch (e) {
      setErr(errMsg(e))
    } finally {
      setBusy(false)
    }
  }
  const accept = async (): Promise<void> => {
    if (!cand) return
    setBusy(true)
    try {
      await window.study.saveCustomInstrument(packId, cand)
      invalidatePack(packId)
      setAdded(cand)
      setCand(null)
      setJobId(null)
      setSpec('')
      setTitle('')
      toast.success('Tool added to the pack', cand.title)
    } catch (e) {
      toast.error('Could not add the tool', errMsg(e))
    } finally {
      setBusy(false)
    }
  }
  const seed = (i: ToolIdea): void => {
    setTitle(i.title)
    setSpec(i.spec)
    setGrading(i.grading)
  }
  const ok = spec.trim().length >= 12

  return (
    <Card padding="lg" className="st-action">
      <div className="st-action-head">
        <span className="st-action-icon"><Puzzle size={18} /></span>
        <div>
          <h3 className="st-action-title">Add a tool</h3>
          <p className="t-muted t-small">When no built-in tool fits, Pack Studio writes a small interactive tool for this pack. You try it before it goes in.</p>
        </div>
      </div>
      <div className="u-stack">
        {!cand && (
          <>
            <ToolLimitsNote />
            <ToolIdeaChips onPick={seed} />
            <div className="st-grid2">
              <Field label="Name" optional>{(id) => <Input id={id} value={title} maxLength={60} placeholder="e.g. Clock-reading drill" onChange={(e) => setTitle(e.target.value)} />}</Field>
              <Field label="How is it checked?">{(id) => <Select id={id} value={grading} onChange={(e) => setGrading(e.target.value as CustomInstrument['grading'])} options={GRADINGS} />}</Field>
            </div>
            <Field label="What should it do?" hint="What the tool shows, what the learner does with it, and what counts as right. Mention what changes from one practice item to the next (for example the note, the time, the word).">
              {(id) => <Textarea id={id} rows={4} value={spec} onChange={(e) => setSpec(e.target.value)} placeholder="e.g. Draw an analogue clock showing a time from the item. The learner types the time. Score 1 when it matches." />}
            </Field>
            {err && <div className="ui-field-error">{err}</div>}
            <div className="u-row">
              <Button variant="primary" icon={<Puzzle size={14} />} loading={busy || running} disabled={disabled || !ok} onClick={() => void start(spec.trim())}>Write the tool</Button>
              <span className="t-xs t-muted">One or two AI calls, about 1 to 3 minutes. Nothing is added until you say so.</span>
            </div>
          </>
        )}
        {job && !cand && (
          <div className="st-inline-job" role="status" aria-live="polite">
            <ToolJobSteps job={job} />
            {job.state === 'failed' && <Callout tone="danger">{job.error ?? 'The tool could not be written.'} Nothing was added. You can change the description and try again.</Callout>}
          </div>
        )}
        {cand && (
          <div className="u-stack">
            <div className="ct-toolrow"><strong>{cand.title}</strong><ToolBadge tool={cand} onClick={() => undefined} /></div>
            <p className="t-small t-muted" style={{ margin: 0 }}>{cand.description}</p>
            <VerifiedBlock tool={cand} />
            <div className="t-small"><strong>Try it.</strong> Each example below is a different practice item for the same tool.</div>
            <ToolPreview tool={cand} />
            {cand.configGuide && <div className="t-small t-muted"><strong>Settings per item:</strong> {cand.configGuide}</div>}
            <div className="u-row">
              <Button variant="primary" icon={<Check size={14} />} loading={busy} onClick={() => void accept()}>Add to pack</Button>
              <Button icon={<RotateCw size={14} />} onClick={() => setAsking((v) => !v)}>Ask for changes</Button>
              <Button variant="ghost" icon={<Trash2 size={14} />} onClick={() => { setCand(null); setJobId(null); setAsking(false) }}>Discard</Button>
            </div>
            {asking && (
              <div className="u-stack">
                <Field label="What should change in the tool?">{(id) => <Textarea id={id} rows={3} value={changes} onChange={(e) => setChanges(e.target.value)} placeholder='e.g. "make the buttons bigger" or "add a hint button"' />}</Field>
                <div><Button loading={busy || running} disabled={changes.trim().length < 4} onClick={() => { const t = changes.trim(); setChanges(''); setAsking(false); void start(t, cand) }}>Write a new version</Button></div>
              </div>
            )}
          </div>
        )}
        {added && (
          <Callout tone="ok" icon={<Check size={16} />}>
            <strong>{added.title} is in the pack.</strong> Next, write practice items for it: use "More practice" above and choose "{added.title} (tool)".
          </Callout>
        )}
      </div>
    </Card>
  )
}
