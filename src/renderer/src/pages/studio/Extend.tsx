import { AlertTriangle, ArrowRight, Copy, FilePlus2, Layers, Link2, PenLine, RotateCw, Square, Dumbbell } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import type { InstrumentPlanKey, Pack, StudioJob } from '../../../../shared/pack'
import { packInstruments } from '../../../../shared/instruments'
import '../../instruments/index'
import { instrumentTitle } from '../../instruments/meta'
import { errMsg } from '../../lib/format'
import { PackIcon } from '../../lib/icons'
import { link, navigate, paths } from '../../lib/router'
import { hasAiEngine, invalidate, trackJob, useAiStatus, useJob, useJobs, usePack } from '../../lib/study'
import { Badge, Button, Card, EmptyState, Field, Input, PageHeader, Select, Skeleton, Textarea, useToast } from '../../ui'
import { AddTool } from './AddTool'
import { AiNeeded, Callout, ITEM_TYPES, JobStateBadge, JobSteps, JobSummaryBar, NumberStepper, plural, useElapsed, type GenItemType } from './common'

/** One job, shown inline under the form that started it. */
export function InlineJob(props: { jobId: string | null; onCancel: (id: string) => void; doneAction?: ReactNode }): JSX.Element | null {
  const job = useJob(props.jobId)
  const elapsed = useElapsed(job)
  if (!props.jobId) return null
  if (!job) return <Skeleton height={48} radius={8} />
  const running = job.state === 'running' || job.state === 'queued'
  return (
    <div className="st-inline-job" role="status">
      <JobSummaryBar job={job} elapsed={elapsed} />
      <JobSteps job={job} grouped={false} />
      {running && <div className="u-row"><Button size="sm" variant="danger" icon={<Square size={12} />} onClick={() => props.onCancel(job.id)}>Cancel</Button><span className="t-xs t-muted">You can leave this page; the job keeps running.</span></div>}
      {job.state === 'done' && <div className="u-row"><Badge tone="ok">Done</Badge>{props.doneAction}</div>}
      {job.state === 'failed' && <Callout tone="danger" icon={<AlertTriangle size={16} />}>{job.error ?? 'The job failed.'}</Callout>}
      {job.state === 'cancelled' && <span className="t-small t-muted">Cancelled. Anything already written was kept.</span>}
    </div>
  )
}

function ActionCard(props: { icon: ReactNode; title: string; blurb: string; children: ReactNode }): JSX.Element {
  return (
    <Card padding="lg" className="st-action">
      <div className="st-action-head">
        <span className="st-action-icon">{props.icon}</span>
        <div>
          <h3 className="st-action-title">{props.title}</h3>
          <p className="t-muted t-small">{props.blurb}</p>
        </div>
      </div>
      <div className="u-stack">{props.children}</div>
    </Card>
  )
}

const isActive = (j: StudioJob | null): boolean => !!j && (j.state === 'running' || j.state === 'queued')

export function Extend({ packId }: { packId: string }): JSX.Element {
  const pack = usePack(packId)
  const ai = useAiStatus()
  const toast = useToast()
  const { jobs, cancel } = useJobs()
  const [dupBusy, setDupBusy] = useState(false)

  const aiOk = hasAiEngine(ai.data)
  const p = pack.data

  if (pack.error) return <div className="st-wrap"><EmptyState tone="error" icon={<AlertTriangle size={22} />} title="Could not open this pack" description={pack.error} action={<Button onClick={pack.reload}>Try again</Button>} /></div>
  if (!p) return <div className="st-wrap"><Skeleton height={36} width="40%" /><Skeleton height={110} radius={12} /><Skeleton height={260} radius={12} /></div>

  const recent = jobs.filter((j) => j.packId === packId)

  const duplicate = async (): Promise<void> => {
    setDupBusy(true)
    try {
      const s = await window.study.duplicatePack(packId, `${p.manifest.title} (my copy)`)
      invalidate('packs')
      toast.success('Copy created', s.manifest.title)
      navigate(paths.studio(s.manifest.id))
    } catch (e) {
      toast.error('Could not duplicate the pack', errMsg(e))
    } finally {
      setDupBusy(false)
    }
  }

  const m = p.manifest
  return (
    <div className="st-wrap" style={{ ['--pack-accent' as string]: m.accent }}>
      <PageHeader title="Extend a pack" lead="Add to this pack, improve its practice, or re-check its sources. Each action runs in the background and changes only what you ask for." />

      <Card padding="md" className="st-packbar">
        <span className="pack-row-icon" style={{ ['--pack-accent' as string]: m.accent }}><PackIcon name={m.icon} size={20} /></span>
        <div className="st-packbar-text">
          <div className="st-packbar-title">{m.title}</div>
          <div className="t-small t-muted">{[p.lessons.length > 0 && plural(p.lessons.length, 'lesson'), p.items.length > 0 && plural(p.items.length, 'item'), plural(m.modules.length, 'module')].filter(Boolean).join(' · ')}</div>
        </div>
        <a className="st-packbar-link" href={link(paths.pack(packId))}>Open pack <ArrowRight size={13} /></a>
      </Card>

      {m.origin === 'builtin' ? (
        <Card padding="lg">
          <EmptyState
            icon={<Copy size={22} />}
            title="Built-in packs are read-only"
            description="This pack ships with the app, so Studio cannot add to it. Make a copy in your library and you can extend, edit and rewrite that copy freely. The original stays untouched."
            action={<Button variant="primary" icon={<Copy size={15} />} loading={dupBusy} onClick={() => void duplicate()}>Duplicate to my library</Button>}
          />
        </Card>
      ) : (
        <>
          {ai.data && !aiOk && <AiNeeded compact what="Adding modules, more practice and rewrites" />}
          <div className="st-actions-grid">
            <AddModule pack={p} disabled={!aiOk} cancel={(id) => void cancel(id)} />
            <MorePractice pack={p} disabled={!aiOk} cancel={(id) => void cancel(id)} />
            <RewriteLesson pack={p} disabled={!aiOk} cancel={(id) => void cancel(id)} />
            <CheckSources pack={p} cancel={(id) => void cancel(id)} />
          </div>
          <AddTool pack={p} disabled={!aiOk} />
        </>
      )}

      {(m.origin !== 'builtin' || recent.length > 0) && <section className="st-section">
        <header className="st-section-head"><h2 className="t-h2">Recent jobs for this pack</h2><p className="t-muted">This session only.</p></header>
        {recent.length === 0 ? (
          <p className="t-muted t-small">Nothing has run for this pack yet.</p>
        ) : (
          <ul className="st-recent">
            {recent.map((j) => (
              <RecentRow key={j.id} job={j} />
            ))}
          </ul>
        )}
      </section>}
    </div>
  )
}

function RecentRow({ job }: { job: StudioJob }): JSX.Element {
  const el = useElapsed(job)
  return (
    <li>
      <span className="st-recent-title">{job.title}</span>
      <span className="t-xs t-muted">{new Date(job.startedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} · {el}</span>
      <JobStateBadge state={job.state} />
    </li>
  )
}

interface FormProps { pack: Pack; disabled?: boolean; cancel: (id: string) => void }

function useStarter(): { busy: boolean; err: string | null; start: (fn: () => Promise<StudioJob>) => Promise<string | null> } {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const start = async (fn: () => Promise<StudioJob>): Promise<string | null> => {
    setBusy(true)
    setErr(null)
    try {
      const job = await fn()
      trackJob(job)
      return job.id
    } catch (e) {
      setErr(errMsg(e))
      return null
    } finally {
      setBusy(false)
    }
  }
  return { busy, err, start }
}

function AddModule({ pack, disabled, cancel }: FormProps): JSX.Element {
  const [text, setText] = useState('')
  const [jobId, setJobId] = useState<string | null>(null)
  const job = useJob(jobId)
  const { busy, err, start } = useStarter()
  const ok = text.trim().length >= 5
  return (
    <ActionCard icon={<FilePlus2 size={18} />} title="Add a module on…" blurb="Describe a new sub-topic. It becomes a new module with its own lessons and practice.">
      <Field label="What should the new module cover?" hint="Be specific: the more concrete, the better the lessons.">
        {(id) => <Textarea id={id} rows={3} value={text} placeholder="e.g. Reading GPU profiler output and spotting memory bottlenecks" onChange={(e) => setText(e.target.value)} />}
      </Field>
      {err && <div className="ui-field-error">{err}</div>}
      <div className="u-row"><Button variant="primary" loading={busy} disabled={disabled || !ok || isActive(job)} onClick={() => void start(() => window.study.extendPack(pack.manifest.id, text.trim())).then((id) => id && setJobId(id))}>Add module</Button></div>
      <InlineJob jobId={jobId} onCancel={cancel} doneAction={<a className="st-issue-link" href={link(paths.pack(pack.manifest.id, 'learn'))}>See it in Learn <ArrowRight size={12} /></a>} />
    </ActionCard>
  )
}

function MorePractice({ pack, disabled, cancel }: FormProps): JSX.Element {
  const mods = pack.manifest.modules
  const [moduleId, setModuleId] = useState(mods[0]?.id ?? '')
  const [type, setType] = useState<GenItemType | InstrumentPlanKey>('mcq')
  const tools = packInstruments(pack).filter((i) => i !== 'sql')
  const [count, setCount] = useState(10)
  const [focus, setFocus] = useState('')
  const [jobId, setJobId] = useState<string | null>(null)
  const job = useJob(jobId)
  const { busy, err, start } = useStarter()
  return (
    <ActionCard icon={<Dumbbell size={18} />} title="More practice" blurb="Write extra practice items for a module. Existing items are not changed.">
      <div className="st-grid2">
        <Field label="Module">{(id) => <Select id={id} value={moduleId} onChange={(e) => setModuleId(e.target.value)} options={mods.map((x) => ({ value: x.id, label: x.title }))} />}</Field>
        <Field label="Type of item">{(id) => <Select id={id} value={type} onChange={(e) => setType(e.target.value as GenItemType | InstrumentPlanKey)} options={[...ITEM_TYPES.map((t) => ({ value: t.type as string, label: t.label })), ...tools.map((i) => ({ value: `instrument:${i}`, label: `${instrumentTitle(i, pack)} (tool)` }))]} />}</Field>
      </div>
      <div className="u-row"><span className="st-label" style={{ margin: 0 }}>How many</span><NumberStepper label="Count" value={count} min={5} max={30} onChange={setCount} /><span className="t-xs t-muted">5 to 30</span></div>
      <Field label="Focus" optional hint="Narrow it to a theme, e.g. “error messages” or “things asked in screening calls”.">{(id) => <Input id={id} value={focus} onChange={(e) => setFocus(e.target.value)} />}</Field>
      {err && <div className="ui-field-error">{err}</div>}
      <div className="u-row"><Button variant="primary" loading={busy} disabled={disabled || !moduleId || isActive(job)} onClick={() => void start(() => window.study.moreItems(pack.manifest.id, moduleId, type, count, focus.trim())).then((id) => id && setJobId(id))}>Write {count} items</Button></div>
      <InlineJob jobId={jobId} onCancel={cancel} doneAction={<a className="st-issue-link" href={link(paths.pack(pack.manifest.id, 'practise'))}>Open Practise <ArrowRight size={12} /></a>} />
    </ActionCard>
  )
}

function RewriteLesson({ pack, disabled, cancel }: FormProps): JSX.Element {
  const [lessonId, setLessonId] = useState(pack.lessons[0]?.id ?? '')
  const [text, setText] = useState('')
  const [jobId, setJobId] = useState<string | null>(null)
  const job = useJob(jobId)
  const { busy, err, start } = useStarter()
  const groups = useMemo(() => pack.manifest.modules.map((m) => ({ m, lessons: pack.lessons.filter((l) => l.moduleId === m.id).sort((a, b) => a.order - b.order) })).filter((g) => g.lessons.length), [pack])
  const ok = text.trim().length >= 5 && !!lessonId
  return (
    <ActionCard icon={<PenLine size={18} />} title="Rewrite a lesson" blurb="Ask for a different angle, more depth or simpler words. The rewritten lesson is marked unverified again.">
      {groups.length === 0 ? (
        <p className="t-muted t-small">This pack has no lessons yet.</p>
      ) : (
        <>
          <Field label="Lesson">
            {(id) => (
              <Select id={id} value={lessonId} onChange={(e) => setLessonId(e.target.value)}>
                {groups.map((g) => <optgroup key={g.m.id} label={g.m.title}>{g.lessons.map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}</optgroup>)}
              </Select>
            )}
          </Field>
          <Field label="What should change?">{(id) => <Textarea id={id} rows={3} value={text} placeholder="e.g. Explain it with a worked example and cut the history" onChange={(e) => setText(e.target.value)} />}</Field>
          {err && <div className="ui-field-error">{err}</div>}
          <div className="u-row"><Button variant="primary" icon={<RotateCw size={14} />} loading={busy} disabled={disabled || !ok || isActive(job)} onClick={() => void start(() => window.study.regenerateLesson(pack.manifest.id, lessonId, text.trim())).then((id) => id && setJobId(id))}>Rewrite lesson</Button></div>
        </>
      )}
      <InlineJob jobId={jobId} onCancel={cancel} doneAction={<a className="st-issue-link" href={link(paths.pack(pack.manifest.id, 'learn', lessonId))}>Read it <ArrowRight size={12} /></a>} />
    </ActionCard>
  )
}

function CheckSources({ pack, cancel }: FormProps): JSX.Element {
  const [jobId, setJobId] = useState<string | null>(null)
  const job = useJob(jobId)
  const { busy, err, start } = useStarter()
  const all = pack.lessons.flatMap((l) => l.sources)
  const bad = all.filter((s) => s.reachable === false).length
  const unchecked = all.filter((s) => s.reachable === null).length
  return (
    <ActionCard icon={<Link2 size={18} />} title="Check sources" blurb="Re-fetch every page the lessons cite and update which ones still load. Needs no AI engine.">
      <div className="st-statline">
        <span><b>{all.length}</b> cited</span>
        <span><b>{all.length - bad - unchecked}</b> reachable</span>
        <span className={bad ? 'is-bad' : ''}><b>{bad}</b> broken</span>
        <span><b>{unchecked}</b> unchecked</span>
      </div>
      {err && <div className="ui-field-error">{err}</div>}
      <div className="u-row"><Button variant="primary" icon={<Layers size={14} />} loading={busy} disabled={all.length === 0 || isActive(job)} onClick={() => void start(() => window.study.verifySources(pack.manifest.id)).then((id) => id && setJobId(id))}>Check {all.length} source{all.length === 1 ? '' : 's'}</Button>{all.length === 0 && <span className="t-xs t-muted">No lesson cites a source yet.</span>}</div>
      <InlineJob jobId={jobId} onCancel={cancel} doneAction={<span className="t-small t-muted">Reachability is updated on each lesson.</span>} />
    </ActionCard>
  )
}
