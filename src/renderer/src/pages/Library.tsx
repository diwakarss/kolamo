import { AlertTriangle, Download, Layers, Loader2, Plus, Sparkles } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { Pack, PackSummary, StudioJob } from '../../../shared/pack'
import { hasTab, packTabs } from '../../../shared/tabs'
import { errMsg } from '../lib/format'
import { PackIcon } from '../lib/icons'
import { packPlace, placeTime, studyPlace, tabKey } from '../lib/place'
import { link, navigate, parseRoute, paths } from '../lib/router'
import { invalidate, useJobs, usePack, usePacks, useStats } from '../lib/study'
import { Bar, Button, EmptyState, Kolam, PageHeader, Skeleton, useToast } from '../ui'
import { orderedLessons } from './pack/learn/util'

const TAB_LABEL: Record<string, string> = { learn: 'Lessons', practise: 'Practice', review: 'Review', interview: 'Mock interview', reference: 'Reference', notes: 'Your notes', sandbox: 'SQL sandbox' }

/** The pack studied last: by the screen it was on, else by recorded study time. */
function latest(packs: PackSummary[]): PackSummary | null {
  const seen = packs.filter((p) => placeTime(p.manifest.id) > 0 || p.progress.lastStudiedAt)
  const time = (p: PackSummary): number => Math.max(placeTime(p.manifest.id), Date.parse(p.progress.lastStudiedAt ?? '') || 0)
  return seen.sort((a, b) => time(b) - time(a))[0] ?? null
}

/** Where to go on, and what to call it: the open lesson or item, else the next unread lesson. */
function resume(p: PackSummary, pack: Pack | null): { to: string; title: string } {
  const id = p.manifest.id
  const to = studyPlace(id)
  const r = parseRoute(to)
  const learn = pack ? hasTab(pack, 'learn') : p.counts.lessons > 0 && !p.manifest.tabs?.some((t) => t.id === 'learn' && t.hidden)
  const key = tabKey(r)
  const label = (k: string, dflt: string | undefined): string | undefined => p.manifest.tabs?.find((t) => t.id === k)?.label || dflt
  // Never land on a tab this pack does not have. A lesson, item or page opened by its id is fine while it exists.
  const missing = r.tab !== 'overview' && r.tab !== 'edit' && !!r.tab && (pack ? !packTabs(pack).some((t) => t.id === key) : p.manifest.tabs?.some((t) => t.id === key && t.hidden) || (!r.subId && ((r.tab === 'learn' && !learn) || (r.tab === 'practise' && p.counts.items === 0))))
  const lost = r.tab === 'page' && !!pack && !pack.pages?.some((x) => x.id === r.subId)
  if (missing || lost) {
    const page = pack ? packTabs(pack).find((t) => t.id.startsWith('page:')) : undefined
    if (learn) return { to: paths.pack(id, 'learn'), title: label('learn', TAB_LABEL.learn) as string }
    if (pack ? hasTab(pack, 'practise') : p.counts.items > 0) return { to: paths.pack(id, 'practise'), title: label('practise', TAB_LABEL.practise) as string }
    if (page) return { to: paths.pack(id, 'page', page.id.slice(5)), title: page.label }
    return { to: paths.pack(id), title: p.manifest.title }
  }
  const name = r.tab === 'learn' ? pack?.lessons.find((l) => l.id === r.subId)?.title : r.tab === 'practise' ? pack?.items.find((i) => i.id === r.subId)?.title : r.tab === 'page' ? pack?.pages?.find((x) => x.id === r.subId)?.title : undefined
  if (name) return { to, title: name }
  if (r.tab === 'learn') {
    const first = pack && p.progress.lessonsRead === 0 ? orderedLessons(pack)[0] : undefined
    return first ? { to: paths.pack(id, 'learn', first.id), title: first.title } : { to: paths.pack(id, 'learn'), title: label('learn', TAB_LABEL.learn) as string }
  }
  return { to, title: label(key, TAB_LABEL[r.tab ?? 'learn']) ?? p.manifest.title }
}

function Continue({ p }: { p: PackSummary }): JSX.Element {
  const m = p.manifest
  const pack = usePack(m.id)
  const pr = p.progress
  const r = resume(p, pack.data)
  return (
    <section className="resume" aria-label="Continue" style={{ ['--pack-accent' as string]: m.accent }}>
      <p className="resume-pack">{m.title}</p>
      <h2 className="resume-title">{pack.data ? r.title : <Skeleton width={320} height={32} />}</h2>
      {pr.lessonsTotal > 0 && <Kolam done={pr.lessonsRead} total={pr.lessonsTotal} size={16} label={`${pr.lessonsRead} of ${pr.lessonsTotal} lessons read`} />}
      <div className="resume-actions">
        <Button variant="primary" size="lg" onClick={() => navigate(r.to)}>Continue</Button>
        {pr.dueNow > 0 && <Button size="lg" variant="ghost" onClick={() => navigate(paths.pack(m.id, 'review'))}>Review {pr.dueNow} due</Button>}
      </div>
    </section>
  )
}

function PackRow({ p, job }: { p: PackSummary; job?: StudioJob }): JSX.Element {
  const m = p.manifest
  const pr = p.progress
  return (
    <a href={link(packPlace(m.id))} className="pack-card-link" style={{ ['--pack-accent' as string]: m.accent }}>
      <span className="pack-row-icon"><PackIcon name={m.icon} size={20} /></span>
      <span className="pack-row-text">
        <span className="pack-row-title">{m.title}</span>
        <span className="pack-row-sub">{m.subtitle}</span>
      </span>
      {job ? (
        <span className="pack-row-job">
          <span><Loader2 size={13} className="ui-spin" /> {job.steps.find((s) => s.state === 'running')?.label ?? 'Starting'}</span>
          <Bar value={job.progress} height={4} color="var(--accent)" active />
        </span>
      ) : (
        <span className="pack-row-progress">
          {p.counts.lessons > 0 && <Kolam done={pr.lessonsRead} total={p.counts.lessons} size={9} label={`${pr.lessonsRead} of ${p.counts.lessons} lessons read`} />}
          <span className="pack-row-counts">
            {p.counts.lessons > 0 && <span>{p.counts.lessons} {p.counts.lessons === 1 ? 'lesson' : 'lessons'}</span>}
            {p.counts.items > 0 && <span>{p.counts.items} {p.counts.items === 1 ? 'item' : 'items'}</span>}
            {pr.dueNow > 0 && <span className="is-due">{pr.dueNow} due</span>}
          </span>
        </span>
      )}
    </a>
  )
}

function Activity(): JSX.Element | null {
  const stats = useStats()
  const s = stats.data
  if (!s) return null
  const days = s.last30
  const max = Math.max(30, ...days.map((d) => d.minutes))
  const today = Math.round(s.today.minutes)
  return (
    <section className="activity" aria-label="Study time">
      <p>
        <b>{today} of {s.dailyGoalMinutes} minutes today</b>
        {s.streakDays > 0 && <span>{s.streakDays}-day streak</span>}
      </p>
      <div className="activity-bars" role="img" aria-label="Minutes studied per day for the last 30 days">
        {days.map((d, i) => (
          <i key={d.date} title={`${d.date}: ${Math.round(d.minutes)} min`} className={(d.minutes > 0 ? 'is-on' : '') + (i === days.length - 1 ? ' is-today' : '')} style={{ height: `${Math.max(d.minutes ? 12 : 6, (d.minutes / max) * 100)}%` }} />
        ))}
      </div>
    </section>
  )
}

export function Library(): JSX.Element {
  const packs = usePacks()
  const { running } = useJobs()
  const toast = useToast()
  const [importing, setImporting] = useState(false)
  const jobByPack = useMemo(() => new Map(running.filter((j) => j.packId).map((j) => [j.packId as string, j])), [running])

  const last = useMemo(() => latest(packs.data ?? []), [packs.data])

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
        title="Library"
        actions={<><Button variant="ghost" icon={<Download size={15} />} onClick={() => void doImport()} loading={importing}>Import</Button><Button icon={<Plus size={15} />} onClick={() => navigate(paths.studio())}>New pack</Button></>}
      />

      {last && <Continue key={last.manifest.id} p={last} />}

      {packs.error ? (
        <EmptyState tone="error" icon={<AlertTriangle size={22} />} title="Could not load your packs" description={packs.error} action={<Button onClick={packs.reload}>Try again</Button>} />
      ) : packs.loading && !packs.data ? (
        <div className="u-stack">{[0, 1, 2].map((i) => <Skeleton key={i} height={64} radius={8} />)}</div>
      ) : packs.data && packs.data.length === 0 ? (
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
      ) : (
        <div className="pack-rows">
          {packs.data?.map((p) => <PackRow key={p.manifest.id} p={p} job={jobByPack.get(p.manifest.id)} />)}
        </div>
      )}

      {packs.data && packs.data.length > 0 && <Activity />}
    </div>
  )
}
