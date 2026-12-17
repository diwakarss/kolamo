import { AlertTriangle, ArrowLeft, ArrowRight, RefreshCw, Sparkles, Wand2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { PackBrief, PackOutline } from '../../../../shared/pack'
import { errMsg } from '../../lib/format'
import { navigate, paths } from '../../lib/router'
import { hasAiEngine, invalidate, trackJob, useAiStatus, useJob } from '../../lib/study'
import { Button, Card, Field, Modal, PageHeader, Skeleton, Stepper, Textarea, useToast } from '../../ui'
import { Brief } from './Brief'
import { ActionBar, AiNeeded, Callout, JobSteps, JobSummaryBar, plural, useElapsed, writeEstimate } from './common'
import { clearDraft, useDraft } from './draft'
import { GenerateStep } from './GenerateStep'
import { OutlineEditor, finalizeOutline, outlineProblems, outlineTotals } from './OutlineEditor'
import { ReviewStep } from './ReviewStep'

const STEPS = [
  { id: 'brief', label: 'Brief', hint: 'What you want' },
  { id: 'outline', label: 'Outline', hint: 'Edit the plan' },
  { id: 'generate', label: 'Generate', hint: 'AI writes it' },
  { id: 'review', label: 'Review', hint: 'Check the result' }
]

export function CreateFlow(): JSX.Element {
  const ai = useAiStatus()
  const toast = useToast()
  const [d, patch, reset] = useDraft()
  const [jobsLoaded, setJobsLoaded] = useState(false)
  const [resumable, setResumable] = useState<{ id: string; title: string; packId: string | null } | null>(null)
  const [starting, setStarting] = useState(false)
  const [startErr, setStartErr] = useState<string | null>(null)
  const [emptyBusy, setEmptyBusy] = useState(false)
  const [redraft, setRedraft] = useState(false)
  const [note, setNote] = useState('')
  const [genProblems, setGenProblems] = useState<string[]>([])

  const outlineJob = useJob(d.outlineJobId)
  const genJob = useJob(d.generateJobId)
  const aiOk = hasAiEngine(ai.data)

  // Recover running jobs from main on mount (survives reloads and navigation).
  useEffect(() => {
    let alive = true
    window.study.listJobs().then(
      (jobs) => {
        if (!alive) return
        setJobsLoaded(true)
        const run = jobs.find((j) => j.kind === 'generate' && (j.state === 'running' || j.state === 'queued'))
        if (run) {
          for (const j of jobs) trackJob(j)
          setResumable({ id: run.id, title: run.title.replace(/^Generating: /, ''), packId: run.packId })
        }
        for (const j of jobs) if (j.id === d.outlineJobId || j.id === d.generateJobId) trackJob(j)
      },
      () => alive && setJobsLoaded(true)
    )
    return () => {
      alive = false
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // The outline arrives on the job.
  useEffect(() => {
    if (outlineJob?.state === 'done' && outlineJob.outline && !d.outline) patch({ outline: outlineJob.outline, outlineVer: d.outlineVer + 1 })
  }, [outlineJob?.state, outlineJob?.outline]) // eslint-disable-line react-hooks/exhaustive-deps

  // Track the pack id once generation has created it; move on when it finishes.
  useEffect(() => {
    if (genJob?.packId && genJob.packId !== d.packId) patch({ packId: genJob.packId })
    if (genJob?.state === 'done' && d.step === 2) patch({ step: 3, packId: genJob.packId ?? d.packId })
  }, [genJob?.state, genJob?.packId]) // eslint-disable-line react-hooks/exhaustive-deps

  const setBrief = (p: Partial<PackBrief>): void => patch({ brief: { ...d.brief, ...p } })
  const sigOf = (b: PackBrief): string => JSON.stringify(b)

  const startOutline = async (brief: PackBrief): Promise<void> => {
    setStarting(true)
    setStartErr(null)
    patch({ step: 1, outline: null, outlineJobId: null, outlineSig: sigOf(brief) })
    try {
      const job = await window.study.draftOutline(brief)
      trackJob(job)
      patch({ outlineJobId: job.id })
    } catch (e) {
      setStartErr(errMsg(e))
    } finally {
      setStarting(false)
    }
  }

  const startGenerate = async (): Promise<void> => {
    if (!d.outline) return
    const problems = outlineProblems(d.outline)
    setGenProblems(problems)
    if (problems.length) return
    setStarting(true)
    setStartErr(null)
    try {
      const job = await window.study.generatePack(d.brief, finalizeOutline(d.outline))
      trackJob(job)
      invalidate('packs')
      patch({ step: 2, generateJobId: job.id, packId: job.packId })
    } catch (e) {
      setStartErr(errMsg(e))
    } finally {
      setStarting(false)
    }
  }

  const createEmpty = async (): Promise<void> => {
    setEmptyBusy(true)
    try {
      const s = await window.study.createEmptyPack(d.brief.topic.trim() || 'My new pack', d.brief.goal)
      invalidate('packs')
      clearDraft()
      navigate(paths.pack(s.manifest.id, 'edit'))
    } catch (e) {
      toast.error('Could not create the pack', errMsg(e))
    } finally {
      setEmptyBusy(false)
    }
  }

  const doRedraft = (): void => {
    const emphasis = [d.brief.emphasis.trim(), note.trim()].filter(Boolean).join('. ')
    const brief = { ...d.brief, emphasis }
    patch({ brief })
    setRedraft(false)
    setNote('')
    void startOutline(brief)
  }

  const another = (): void => {
    reset()
    setResumable(null)
  }

  // A running job from elsewhere (e.g. after a reload) cannot be shown until we know about the AI engine; do not flash the gate.
  const activeJob = d.step >= 2 && !!d.generateJobId
  if (ai.data && !aiOk && !activeJob && d.step < 2) {
    return (
      <div className="st-wrap">
        <StudioHeader />
        <AiNeeded onEmpty={() => void createEmpty()} emptyBusy={emptyBusy} />
      </div>
    )
  }

  const sameBrief = d.outline !== null && d.outlineSig === sigOf(d.brief)

  return (
    <div className="st-wrap">
      <StudioHeader />
      <Stepper steps={STEPS} current={d.step} onSelect={d.step <= 1 ? (i) => patch({ step: i }) : undefined} className="st-stepper" />

      {d.step === 0 && (
        <>
          {resumable && (
            <Callout tone="info" icon={<Sparkles size={16} />} className="st-resume">
              <strong>"{resumable.title}" is still being written.</strong> You can watch it, or start a new brief below.
              <div className="u-row" style={{ marginTop: 8 }}>
                <Button size="sm" variant="primary" onClick={() => patch({ step: 2, generateJobId: resumable.id, packId: resumable.packId })}>View progress</Button>
              </div>
            </Callout>
          )}
          <Brief
            brief={d.brief}
            onChange={setBrief}
            nextLabel={sameBrief ? 'Back to the outline' : d.outline ? 'Draft a new outline' : 'Draft outline'}
            nextNote={d.outline && !sameBrief ? 'Drafting again replaces the outline you edited.' : d.outline ? undefined : 'Drafting the outline is one AI call (about a minute or two); nothing is written yet.'}
            onNext={() => (sameBrief ? patch({ step: 1 }) : void startOutline(d.brief))}
          />
        </>
      )}

      {d.step === 1 && (
        <OutlineStep
          outline={d.outline}
          ver={d.outlineVer}
          goal={d.brief.goal}
          job={outlineJob}
          jobsLoaded={jobsLoaded}
          starting={starting}
          error={startErr}
          problems={genProblems}
          onChange={(o) => patch({ outline: o })}
          onBack={() => patch({ step: 0 })}
          onRetry={() => void startOutline(d.brief)}
          onRedraft={() => setRedraft(true)}
          onGenerate={() => void startGenerate()}
        />
      )}

      {d.step === 2 && (
        <GenerateStep
          job={genJob}
          jobsLoaded={jobsLoaded}
          onBackToOutline={() => patch({ step: 1, generateJobId: null })}
          onOpenPartial={(id) => { clearDraft(); navigate(paths.pack(id)) }}
          onReview={() => patch({ step: 3 })}
        />
      )}

      {d.step === 3 && d.packId && (
        <ReviewStep
          packId={d.packId}
          brief={d.brief}
          onOpen={() => { clearDraft(); navigate(paths.pack(d.packId as string)) }}
          onFix={() => { clearDraft(); navigate(paths.pack(d.packId as string, 'edit')) }}
          onAnother={another}
        />
      )}
      {d.step === 3 && !d.packId && (
        <Card padding="lg"><p className="t-muted">There is no pack to review yet. <Button variant="ghost" onClick={another}>Start a new brief</Button></p></Card>
      )}

      <Modal
        open={redraft}
        onClose={() => setRedraft(false)}
        title="Redraft with a note"
        description="The AI drafts a new outline from your brief plus this note. Your edits to the current outline will be replaced."
        footer={<><Button onClick={() => setRedraft(false)}>Cancel</Button><Button variant="primary" icon={<Wand2 size={15} />} disabled={!note.trim()} onClick={doRedraft}>Redraft outline</Button></>}
      >
        <Field label="What should change?" hint="For example: fewer modules, add a module on networking, more on troubleshooting.">
          {(id) => <Textarea id={id} autoFocus rows={4} value={note} onChange={(e) => setNote(e.target.value)} />}
        </Field>
      </Modal>
    </div>
  )
}

function StudioHeader(): JSX.Element {
  return (
    <PageHeader title="New pack" lead="Describe what you want to learn. The AI drafts an outline you can edit, then writes the lessons and practice. You stay in control of every step." />
  )
}

function OutlineStep(props: {
  outline: PackOutline | null
  ver: number
  goal: PackBrief['goal']
  job: ReturnType<typeof useJob>
  jobsLoaded: boolean
  starting: boolean
  error: string | null
  problems: string[]
  onChange: (o: PackOutline) => void
  onBack: () => void
  onRetry: () => void
  onRedraft: () => void
  onGenerate: () => void
}): JSX.Element {
  const { outline, job } = props
  const elapsed = useElapsed(job)

  if (outline) {
    const t = outlineTotals(outline.modules)
    const nPages = (outline.tabs ?? []).filter((x) => x.id.startsWith('page:')).length
    return (
      <div className="u-stack-lg">
        <div className="st-stephead">
          <div>
            <h2 className="t-h2">Check the plan before anything is written</h2>
            <p className="t-muted">Rename, reorder, add or remove anything, including the tabs the pack will have. Raise or lower how many practice items each module gets. Nothing is written until you press the button at the bottom.</p>
          </div>
          <Button icon={<RefreshCw size={14} />} onClick={props.onRedraft}>Redraft with a note</Button>
        </div>
        <OutlineEditor key={props.ver} outline={outline} goal={props.goal} onChange={props.onChange} />
        {props.problems.length > 0 && (
          <Callout tone="danger" icon={<AlertTriangle size={16} />}>
            <strong>Fix these before writing the pack:</strong>
            <ul className="st-list">{props.problems.map((p) => <li key={p}>{p}</li>)}</ul>
          </Callout>
        )}
        {props.error && <Callout tone="danger" icon={<AlertTriangle size={16} />}>{props.error}</Callout>}
        <ActionBar note={<><b>{[t.lessons > 0 && plural(t.lessons, 'lesson'), t.items > 0 && plural(t.items, 'practice item'), nPages > 0 && plural(nPages, 'page')].filter(Boolean).join(', ') || 'The modules'}</b> will be written. Expect roughly {writeEstimate(t.lessons, t.items)} while you do something else; you can leave the screen once it starts.</>}>
          <Button icon={<ArrowLeft size={15} />} onClick={props.onBack}>Back to brief</Button>
          <Button variant="primary" size="lg" icon={<ArrowRight size={16} />} loading={props.starting} onClick={props.onGenerate}>Write the pack</Button>
        </ActionBar>
      </div>
    )
  }

  if (props.error || job?.state === 'failed' || job?.state === 'cancelled') {
    return (
      <Card padding="lg">
        <div className="u-stack">
          <Callout tone="danger" icon={<AlertTriangle size={16} />}>
            <strong>The outline could not be drafted.</strong> {props.error ?? job?.error ?? (job?.state === 'cancelled' ? 'The job was cancelled.' : 'The AI engine did not return a usable outline.')}
          </Callout>
          {job && <JobSteps job={job} grouped={false} />}
          <div className="u-row"><Button icon={<ArrowLeft size={15} />} onClick={props.onBack}>Edit the brief</Button><Button variant="primary" icon={<RefreshCw size={14} />} onClick={props.onRetry}>Try again</Button></div>
        </div>
      </Card>
    )
  }

  return (
    <Card padding="lg" className="st-drafting">
      <div className="u-stack-lg">
        <div>
          <div className="t-eyebrow">Drafting</div>
          <h2 className="t-h2">Reading your brief and planning the modules</h2>
          <p className="t-muted">This is one AI call, so it usually takes one to two minutes. You can leave and come back; the draft is kept.</p>
        </div>
        {job ? (
          <>
            <JobSummaryBar job={job} elapsed={elapsed} />
            <JobSteps job={job} grouped={false} />
          </>
        ) : props.jobsLoaded && !props.starting ? (
          <div className="u-stack"><p className="t-muted">There is no outline job running.</p><div className="u-row"><Button variant="primary" onClick={props.onRetry}>Draft the outline</Button><Button onClick={props.onBack}>Back to brief</Button></div></div>
        ) : (
          <Skeleton lines={3} />
        )}
        <div className="u-row"><Button icon={<ArrowLeft size={15} />} onClick={props.onBack}>Back to brief</Button></div>
      </div>
    </Card>
  )
}
