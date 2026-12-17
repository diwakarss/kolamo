import { AlertTriangle, ArrowRight, Clock, Download, Flame, Layers, Loader2, Plus, RotateCcw, Sparkles } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { PackSummary, StudioJob } from '../../../shared/pack'
import { errMsg } from '../lib/format'
import { PackIcon } from '../lib/icons'
import { link, navigate, paths } from '../lib/router'
import { invalidate, useJobs, usePacks, useStats } from '../lib/study'
import { Badge, Bar, Button, Card, EmptyState, PageHeader, Ring, Skeleton, Tag, useToast } from '../ui'

function greeting(): string {
  const h = new Date().getHours()
  return h < 5 ? 'Late night' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'
}

function TodayStrip({ packs }: { packs: PackSummary[] | null }): JSX.Element {
  const stats = useStats()
  const s = stats.data
  const due = (packs ?? []).reduce((n, p) => n + p.progress.dueNow, 0)
  const goal = s?.dailyGoalMinutes ?? 30
  const mins = s?.today.minutes ?? 0
  const next = useMemo(() => {
    if (!packs?.length) return null
    const byRecent = [...packs].sort((a, b) => (b.progress.lastStudiedAt ?? '').localeCompare(a.progress.lastStudiedAt ?? ''))
    const p = byRecent[0]
    return { pack: p, to: p.progress.dueNow > 0 ? paths.pack(p.manifest.id, 'review') : paths.pack(p.manifest.id, 'learn') }
  }, [packs])
  return (
    <div className="today">
      <div className="today-cell">
        <span className="today-icon is-flame"><Flame size={18} /></span>
        <div>
          <div className="today-num">{s ? s.streakDays : <Skeleton width={28} height={22} />}<span className="today-unit"> day streak</span></div>
          <div className="today-sub">{s && s.streakDays > 0 ? 'Keep it going today' : 'Study today to start a streak'}</div>
        </div>
      </div>
      <div className="today-cell">
        <span className="today-icon"><Clock size={18} /></span>
        <div className="today-grow">
          <div className="today-num">{s ? mins : <Skeleton width={28} height={22} />}<span className="today-unit"> / {goal} min today</span></div>
          <Bar value={goal ? mins / goal : 0} color="var(--accent)" height={5} label="Minutes studied today" />
        </div>
      </div>
      <div className="today-cell">
        <span className="today-icon"><RotateCcw size={18} /></span>
        <div>
          <div className="today-num">{packs ? due : <Skeleton width={28} height={22} />}<span className="today-unit"> due for review</span></div>
          <div className="today-sub">{due > 0 ? 'Spaced review is waiting' : 'Nothing due right now'}</div>
        </div>
      </div>
      <div className="today-cta">
        {next ? (
          <>
            <span className="today-next" title={next.pack.manifest.title}>Up next · {next.pack.manifest.title}</span>
            <Button variant="primary" size="lg" icon={<ArrowRight size={16} />} onClick={() => navigate(next.to)}>
              {next.pack.progress.dueNow > 0 ? `Review ${next.pack.progress.dueNow} due` : 'Continue learning'}
            </Button>
          </>
        ) : (
          <Button variant="primary" size="lg" icon={<Sparkles size={16} />} onClick={() => navigate(paths.studio())}>Create your first pack</Button>
        )}
      </div>
    </div>
  )
}

function PackCard({ p, job }: { p: PackSummary; job?: StudioJob }): JSX.Element {
  const m = p.manifest
  const generating = !!job
  const pr = p.progress
  return (
    <a href={link(paths.pack(m.id))} className="pack-card-link" style={{ ['--pack-accent' as string]: m.accent }}>
      <Card interactive accent={m.accent} padding="none" className={'pack-card' + (generating ? ' is-generating' : '')}>
        <div className="pack-card-body">
          <div className="pack-card-head">
            <span className="pack-card-icon"><PackIcon name={m.icon} size={20} /></span>
            <div className="pack-card-titles">
              <h3 className="pack-card-title">{m.title}</h3>
              <p className="pack-card-sub">{m.subtitle}</p>
            </div>
            {generating ? (
              <span className="pack-card-gen"><Loader2 size={18} className="ui-spin" /></span>
            ) : (
              <Ring value={pr.readiness} size={54} stroke={5} label={`Readiness ${Math.round(pr.readiness * 100)} percent`}>{Math.round(pr.readiness * 100)}%</Ring>
            )}
          </div>
          {generating ? (
            <div className="pack-card-genbox">
              <div className="pack-card-genrow"><span>Generating</span><span>{Math.round(job.progress * 100)}%</span></div>
              <Bar value={job.progress} height={5} active />
              <div className="pack-card-gensub">{job.steps.find((s) => s.state === 'running')?.label ?? 'Starting'}</div>
            </div>
          ) : (
            <div className="pack-card-meta">
              <span>{p.counts.lessons} {p.counts.lessons === 1 ? 'lesson' : 'lessons'}</span>
              <i />
              <span>{p.counts.items} {p.counts.items === 1 ? 'item' : 'items'}</span>
              <span className="u-spacer" />
              {pr.dueNow > 0 ? <Badge tone="accent" dot>{pr.dueNow} due</Badge> : pr.itemsSeen > 0 ? <Badge tone="ok">Up to date</Badge> : <Badge>New</Badge>}
            </div>
          )}
        </div>
        <div className="pack-card-foot">
          <Tag>{m.origin === 'builtin' ? 'Built-in' : m.origin === 'generated' ? 'AI-generated' : m.origin === 'imported' ? 'Imported' : 'Manual'}</Tag>
          {m.capabilities.includes('sql') && <Tag>SQL sandbox</Tag>}
          <span className="u-spacer" />
          <span className="pack-card-open">{generating ? 'Building…' : 'Open'}<ArrowRight size={13} /></span>
        </div>
      </Card>
    </a>
  )
}

function Activity(): JSX.Element | null {
  const stats = useStats()
  const days = stats.data?.last30
  if (!days) return null
  const max = Math.max(30, ...days.map((d) => d.minutes))
  const goal = stats.data?.dailyGoalMinutes ?? 30
  const total = days.reduce((a, d) => a + d.minutes, 0)
  const active = days.filter((d) => d.minutes > 0).length
  return (
    <Card padding="md" className="activity">
      <div className="activity-head">
        <h2 className="t-h2">Last 30 days</h2>
        <span className="t-muted t-small">{total} {total === 1 ? 'minute' : 'minutes'} over {active} study {active === 1 ? 'day' : 'days'}</span>
      </div>
      <div className="activity-bars" role="img" aria-label="Minutes studied per day for the last 30 days">
        {days.map((d, i) => (
          <div key={d.date} className="activity-col" title={`${d.date}: ${d.minutes} min`}>
            <div className={'activity-bar' + (d.minutes >= goal ? ' is-goal' : '') + (i === days.length - 1 ? ' is-today' : '')} style={{ height: `${Math.max(d.minutes ? 6 : 2, (d.minutes / max) * 100)}%` }} />
          </div>
        ))}
      </div>
      <div className="activity-axis"><span>30 days ago</span><span>Today</span></div>
    </Card>
  )
}

export function Library(): JSX.Element {
  const packs = usePacks()
  const { running } = useJobs()
  const toast = useToast()
  const [importing, setImporting] = useState(false)
  const jobByPack = useMemo(() => new Map(running.filter((j) => j.packId).map((j) => [j.packId as string, j])), [running])

  const doImport = async (): Promise<void> => {
    setImporting(true)
    try {
      const r = await window.study.importPack()
      if ('cancelled' in r) return
      invalidate('packs')
      toast.success('Pack imported', r.manifest.title)
      navigate(paths.pack(r.manifest.id))
    } catch (e) {
      toast.error('Could not import that file', errMsg(e))
    } finally {
      setImporting(false)
    }
  }

  return (
    <div className="page-wide library">
      <PageHeader
        eyebrow={new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}
        title={`${greeting()}.`}
        actions={<><Button icon={<Download size={15} />} onClick={() => void doImport()} loading={importing}>Import</Button><Button variant="primary" icon={<Plus size={15} />} onClick={() => navigate(paths.studio())}>New pack</Button></>}
      />

      <TodayStrip packs={packs.data} />

      <div className="library-section-head">
        <h2 className="t-h2">Your packs</h2>
        {packs.data && packs.data.length > 0 && <span className="t-muted t-small">{packs.data.length} pack{packs.data.length === 1 ? '' : 's'}</span>}
      </div>

      {packs.error ? (
        <EmptyState tone="error" icon={<AlertTriangle size={22} />} title="Could not load your packs" description={packs.error} action={<Button onClick={packs.reload}>Try again</Button>} />
      ) : packs.loading && !packs.data ? (
        <div className="u-grid-cards">
          {[0, 1, 2].map((i) => <Skeleton key={i} height={170} radius={12} />)}
        </div>
      ) : packs.data && packs.data.length === 0 ? (
        <Card padding="lg">
          <EmptyState
            icon={<Layers size={24} />}
            title="No packs yet"
            description="A pack is a set of lessons and graded practice for one subject. Describe what you want to learn and Pack Studio drafts one, or import a .studypack.json someone shared."
            action={
              <>
                <Button variant="primary" icon={<Sparkles size={15} />} onClick={() => navigate(paths.studio())}>Create a pack</Button>
                <Button icon={<Download size={15} />} onClick={() => void doImport()}>Import a pack</Button>
              </>
            }
          />
        </Card>
      ) : (
        <div className="u-grid-cards">
          {packs.data?.map((p) => <PackCard key={p.manifest.id} p={p} job={jobByPack.get(p.manifest.id)} />)}
        </div>
      )}

      {packs.data && packs.data.length > 0 && (
        <>
          <div className="library-section-head" style={{ marginTop: 'var(--s-7)' }}>
            <h2 className="t-h2">Activity</h2>
          </div>
          <Activity />
        </>
      )}
    </div>
  )
}
