import { AlertCircle, CheckCircle2, Loader2, XCircle } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { StudioJob } from '../../../shared/pack'
import { navigate, paths } from '../lib/router'
import { useJobs } from '../lib/study'
import { Bar, Button, Tooltip, cx } from '../ui'

const KIND: Record<StudioJob['kind'], string> = {
  outline: 'Outline',
  generate: 'Generate pack',
  extend: 'Extend pack',
  'more-items': 'More items',
  'regenerate-lesson': 'Rewrite lesson',
  'verify-sources': 'Check sources',
  instrument: 'Write a tool'
}

function JobRow({ job, onCancel, onOpen }: { job: StudioJob; onCancel: () => void; onOpen: () => void }): JSX.Element {
  const live = job.state === 'running' || job.state === 'queued'
  const Icon = live ? Loader2 : job.state === 'done' ? CheckCircle2 : job.state === 'failed' ? AlertCircle : XCircle
  const step = job.steps.find((s) => s.state === 'running')
  return (
    <div className="job-row">
      <div className="job-top">
        <Icon size={15} className={cx('job-icon', `is-${live ? 'live' : job.state}`, live && 'ui-spin')} />
        <div className="job-text">
          <div className="job-title">{job.title}</div>
          <div className="job-sub">{KIND[job.kind]} · {live ? step?.label ?? job.state : job.error ?? job.state}</div>
        </div>
        {live ? <Button size="sm" variant="ghost" onClick={onCancel}>Cancel</Button> : job.packId && job.state === 'done' ? <Button size="sm" variant="ghost" onClick={onOpen}>Open</Button> : null}
      </div>
      {live && <Bar value={job.progress} height={4} color="var(--accent)" active />}
    </div>
  )
}

export function JobsTray({ collapsed }: { collapsed: boolean }): JSX.Element | null {
  const { jobs, running, cancel } = useJobs()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent): void => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    window.addEventListener('mousedown', onDown)
    return () => window.removeEventListener('mousedown', onDown)
  }, [open])
  if (jobs.length === 0) return null
  const failed = jobs.filter((j) => j.state === 'failed').length
  const label = running.length > 0 ? `${running.length} running` : failed ? `${failed} failed` : 'Jobs'
  const trigger = (
    <button className={cx('rail-item', 'jobs-trigger', open && 'is-active')} onClick={() => setOpen((o) => !o)} aria-expanded={open}>
      {running.length > 0 ? <Loader2 size={18} className="ui-spin job-live" /> : failed ? <AlertCircle size={18} className="job-failed" /> : <CheckCircle2 size={18} />}
      {!collapsed && <span className="rail-label">{label}</span>}
      {!collapsed && running.length > 0 && <span className="jobs-mini"><Bar value={running[0].progress} height={3} color="var(--accent)" /></span>}
    </button>
  )
  return (
    <div className="jobs-tray" ref={ref}>
      {collapsed ? <Tooltip content={label} side="right">{trigger}</Tooltip> : trigger}
      {open && (
        <div className="jobs-pop" role="dialog" aria-label="Jobs">
          <div className="jobs-pop-head">Studio jobs</div>
          <div className="jobs-pop-list">
            {jobs.slice(0, 8).map((j) => (
              <JobRow
                key={j.id}
                job={j}
                onCancel={() => void cancel(j.id)}
                onOpen={() => {
                  setOpen(false)
                  if (j.packId) navigate(paths.pack(j.packId))
                }}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
