import { AlertTriangle, ArrowLeft, Home, Info, Square } from 'lucide-react'
import { useState } from 'react'
import type { StudioJob } from '../../../../shared/pack'
import { navigate, paths } from '../../lib/router'
import { useJobs } from '../../lib/study'
import { Button, Card, EmptyState, Modal, Skeleton } from '../../ui'
import { Callout, JobStateBadge, JobSteps, JobSummaryBar, useElapsed } from './common'

export function GenerateStep(props: { job: StudioJob | null; jobsLoaded: boolean; onBackToOutline: () => void; onOpenPartial: (packId: string) => void; onReview: () => void }): JSX.Element {
  const { job } = props
  const { cancel } = useJobs()
  const elapsed = useElapsed(job)
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)

  if (!job) {
    if (!props.jobsLoaded) return <Card padding="lg"><Skeleton lines={4} /></Card>
    return (
      <Card padding="lg">
        <EmptyState
          icon={<AlertTriangle size={22} />}
          title="We lost track of this job"
          description="The app was probably restarted while it was writing. If the pack appears in your library it may be partly written; you can open it and fill the gaps, or start again from your outline."
          action={<><Button variant="primary" onClick={() => navigate(paths.library())}>Go to Library</Button><Button onClick={props.onBackToOutline}>Back to the outline</Button></>}
        />
      </Card>
    )
  }

  const running = job.state === 'running' || job.state === 'queued'
  const failedSteps = job.steps.filter((s) => s.state === 'failed').length
  const doneSteps = job.steps.filter((s) => s.state === 'done').length

  const doCancel = async (): Promise<void> => {
    setBusy(true)
    try {
      await cancel(job.id)
    } finally {
      setBusy(false)
      setConfirm(false)
    }
  }

  return (
    <div className="u-stack-lg">
      <Card padding="lg" className="st-genhead">
        <div className="u-row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <div>
            <div className="t-eyebrow">{running ? 'Writing your pack' : job.state === 'failed' ? 'Stopped' : job.state === 'cancelled' ? 'Cancelled' : 'Finished'}</div>
            <h2 className="t-h2" style={{ marginTop: 2 }}>{job.title.replace(/^Generating: /, '')}</h2>
          </div>
          <JobStateBadge state={job.state} />
        </div>
        <JobSummaryBar job={job} elapsed={elapsed} />
        <div className="t-small t-muted">{doneSteps} of {job.steps.length} steps done{failedSteps > 0 ? `, ${failedSteps} failed` : ''}.</div>
        {running && (
          <div className="u-row">
            <Button icon={<Square size={13} />} variant="danger" size="sm" onClick={() => setConfirm(true)}>Cancel</Button>
          </div>
        )}
      </Card>

      {running && (
        <Callout tone="info" icon={<Info size={16} />}>
          <strong>You can leave this screen.</strong> The pack keeps writing in the background. Progress shows in the jobs tray at the bottom left and on the pack's card in the Library, and you can come back to this page any time.
          <div className="u-row" style={{ marginTop: 8 }}><Button size="sm" icon={<Home size={14} />} onClick={() => navigate(paths.library())}>Go to Library</Button></div>
        </Callout>
      )}

      {job.state === 'failed' && (
        <Callout tone="danger" icon={<AlertTriangle size={16} />}>
          <strong>The job stopped.</strong> {job.error ?? 'The AI engine reported an error.'}
          <div className="t-small" style={{ marginTop: 4 }}>Anything written before the error is kept in the pack.</div>
        </Callout>
      )}
      {job.state === 'cancelled' && (
        <Callout tone="warn" icon={<AlertTriangle size={16} />}>
          <strong>You cancelled this job.</strong> Whatever was written before is kept in the pack. You can finish it from the pack with Studio, or delete it from the Library.
        </Callout>
      )}

      {job.steps.filter((s) => /^tool:custom:[^:]+$/.test(s.key) && s.state === 'failed').map((s) => (
        <Callout key={s.key} tone="warn" icon={<AlertTriangle size={16} />}>
          <strong>{s.label.replace(/^Tool: /, '')} could not be written.</strong> {s.detail ?? ''}
          <div className="t-small" style={{ marginTop: 4 }}>The practice for that tool's modules uses standard question types instead, so nothing is missing. You can try again later from the pack with Studio, "Add a tool".</div>
        </Callout>
      ))}

      <Card padding="lg" title="Progress">
        <JobSteps job={job} />
      </Card>

      {!running && (
        <div className="st-actions-end">
          {job.state === 'done' ? (
            <Button variant="primary" size="lg" onClick={props.onReview}>See what was created</Button>
          ) : (
            <>
              <Button icon={<ArrowLeft size={15} />} onClick={props.onBackToOutline}>Back to the outline</Button>
              {job.packId && <Button variant="primary" onClick={() => props.onOpenPartial(job.packId as string)}>Open what was written</Button>}
            </>
          )}
        </div>
      )}

      <Modal
        open={confirm}
        onClose={() => !busy && setConfirm(false)}
        size="sm"
        title="Cancel generation?"
        description="The job stops after the step it is on. Lessons and items already written stay in the pack; the rest will be missing."
        footer={<><Button onClick={() => setConfirm(false)} disabled={busy}>Keep writing</Button><Button variant="danger" loading={busy} onClick={() => void doCancel()}>Cancel the job</Button></>}
      >
        <p className="t-muted t-small">You can add the missing parts later from the pack with Studio.</p>
      </Modal>
    </div>
  )
}
