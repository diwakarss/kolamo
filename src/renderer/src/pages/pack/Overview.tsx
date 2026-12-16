import { AlertTriangle, ArrowRight, BookOpen, CalendarClock, CheckCircle2, ClipboardList, Clock, History, Mic, RefreshCw, ShieldCheck, Sparkles, Wrench } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import type { InterviewSession, Pack, PackProgressSummary } from '../../../../shared/pack'
import { errMsg } from '../../lib/format'
import { PackIcon } from '../../lib/icons'
import { navigate, paths } from '../../lib/router'
import { trackJob, useJobs, useProgress } from '../../lib/study'
import { Badge, Bar, Button, Card, EmptyState, Ring, Skeleton, useToast } from '../../ui'
import { INSTRUMENT_INFO, isNativeInstrumentId, packInstruments } from '../../../../shared/instruments'
import { instrumentIconName, instrumentTitle } from '../../instruments/meta'
import '../../instruments/instruments.css'
import { PackActions } from './learn/PackActions'
import { orderedLessons, orderedModules, pct, relTime } from './learn/util'
import { usePackCommands } from './learn/usePackCommands'
import './learn.css'

const GOAL_LABEL = { interview: 'Interview prep', skill: 'Build a skill', exam: 'Exam prep', general: 'General learning' } as const
const MIN_PER_ITEM = 1.5

interface Cta { label: string; hint: string; to: string; icon: JSX.Element }

export function Overview({ pack, summary }: { pack: Pack; summary: PackProgressSummary }): JSX.Element {
  const m = pack.manifest
  const progress = useProgress(m.id)
  const { jobs } = useJobs()
  const toast = useToast()
  const [interviews, setInterviews] = useState<InterviewSession[] | null>(null)
  const [checking, setChecking] = useState(false)

  useEffect(() => {
    let alive = true
    setInterviews(null)
    window.study.listInterviews(m.id).then((r) => alive && setInterviews(r), () => alive && setInterviews([]))
    return () => {
      alive = false
    }
  }, [m.id])

  const lessons = useMemo(() => orderedLessons(pack), [pack])
  const modules = useMemo(() => orderedModules(pack), [pack])
  const read = useMemo(() => new Set(progress.data?.lessonsRead ?? []), [progress.data])
  const unread = lessons.filter((l) => !read.has(l.id))
  const modTitle = (id: string): string => modules.find((x) => x.id === id)?.title ?? id

  const weakest = useMemo(() => {
    const withItems = summary.modules.filter((x) => x.itemsTotal > 0)
    return withItems.length ? withItems.reduce((a, b) => (b.mastery < a.mastery ? b : a)) : null
  }, [summary.modules])

  const cta: Cta | null = useMemo(() => {
    if (lessons.length === 0 && pack.items.length === 0) return null
    const first = lessons[0]
    if (summary.lessonsRead === 0 && summary.itemsSeen === 0 && first) return { label: `Start with ${first.title}`, hint: 'First visit: begin at the beginning.', to: paths.pack(m.id, 'learn', first.id), icon: <BookOpen size={17} /> }
    if (summary.dueNow > 0) return { label: `Review ${summary.dueNow} due`, hint: 'Spaced review keeps what you learned.', to: paths.pack(m.id, 'review'), icon: <ArrowRight size={17} /> }
    if (summary.lessonsRead < summary.lessonsTotal && progress.data) {
      const next = unread[0]
      if (next) return { label: `Continue: ${next.title}`, hint: `${unread.length} lesson${unread.length === 1 ? '' : 's'} left to read.`, to: paths.pack(m.id, 'learn', next.id), icon: <BookOpen size={17} /> }
    }
    if (summary.lessonsRead >= summary.lessonsTotal && weakest && weakest.mastery < 0.7)
      return { label: `Practise ${modTitle(weakest.moduleId)}`, hint: `Your weakest module at ${pct(weakest.mastery)}% mastery.`, to: paths.pack(m.id, 'practise') + `?module=${encodeURIComponent(weakest.moduleId)}`, icon: <ClipboardList size={17} /> }
    if (summary.lessonsRead < summary.lessonsTotal) return { label: 'Continue learning', hint: '', to: paths.pack(m.id, 'learn'), icon: <BookOpen size={17} /> }
    return { label: 'Run a mock interview', hint: 'Everything is read and strong. Test it out loud.', to: paths.pack(m.id, 'interview'), icon: <Mic size={17} /> }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [summary, lessons, unread.length, progress.data, weakest, pack.items.length, m.id])

  // Sources and trust
  const trust = useMemo(() => {
    const verified = pack.lessons.filter((l) => l.verified).length
    const unsourced = pack.lessons.filter((l) => l.sources.length === 0).length
    const all = pack.lessons.flatMap((l) => l.sources)
    const unique = new Map(all.map((s) => [s.url, s]))
    const list = [...unique.values()]
    return { verified, unverified: pack.lessons.length - verified, unsourced, sources: list.length, unreachable: list.filter((s) => s.reachable === false).length, unchecked: list.filter((s) => s.reachable === null).length }
  }, [pack.lessons])
  const verifyJob = jobs.find((j) => j.kind === 'verify-sources' && j.packId === m.id && (j.state === 'running' || j.state === 'queued'))
  const checkSources = async (): Promise<void> => {
    setChecking(true)
    try {
      const job = await window.study.verifySources(m.id)
      trackJob(job)
      toast.info('Checking sources', 'Progress is in the jobs tray, bottom left.')
    } catch (e) {
      toast.error('Could not start the check', errMsg(e))
    } finally {
      setChecking(false)
    }
  }

  usePackCommands(m.id, m.title, () => [{ id: 'pack:check-sources', title: 'Check sources', subtitle: m.title, group: 'Actions', icon: <ShieldCheck size={15} />, run: () => void checkSources() }], [m.id])

  // Deadline plan
  const plan = useMemo(() => {
    const dl = m.brief?.deadline
    if (!dl) return null
    const end = new Date(dl)
    if (Number.isNaN(end.getTime())) return null
    end.setHours(23, 59, 59, 999)
    const days = Math.ceil((end.getTime() - Date.now()) / 86_400_000)
    const unreadMin = progress.data ? unread.reduce((a, l) => a + l.minutes, 0) : lessons.reduce((a, l) => a + l.minutes, 0) * (1 - summary.lessonsRead / Math.max(1, summary.lessonsTotal))
    const unseen = Math.max(0, summary.itemsTotal - summary.itemsSeen)
    const total = Math.round(unreadMin + unseen * MIN_PER_ITEM)
    return { days, date: end, unreadMin: Math.round(unreadMin), unseen, total, perDay: days > 0 ? Math.max(5, Math.ceil(total / days / 5) * 5) : total }
  }, [m.brief?.deadline, unread, lessons, summary, progress.data])

  const lastInterview = interviews?.find((s) => s.report)
  const empty = lessons.length === 0 && pack.items.length === 0
  const ready = pct(summary.readiness)

  return (
    <div className="lc lc-ov">
      <header className="ov-hero">
        <div className="ov-hero-main">
          <div className="ov-hero-top">
            <span className="ov-icon"><PackIcon name={m.icon} size={22} /></span>
            <div className="ov-badges">
              <Badge tone="accent">{GOAL_LABEL[m.goal]}</Badge>
              {m.origin === 'generated' && <Badge icon={<Sparkles size={11} />}>AI-generated</Badge>}
              {m.origin === 'imported' && <Badge>Imported</Badge>}
            </div>
            <span className="u-spacer" />
            <PackActions pack={pack} />
          </div>
          <h1 className="ov-title">{m.title}</h1>
          <p className="ov-sub">{m.subtitle}</p>
          {m.description && m.description !== m.subtitle && <p className="ov-desc">{m.description}</p>}
          <div className="ov-cta">
            {empty ? (
              <>
                {m.origin !== 'builtin' && <Button variant="primary" size="lg" icon={<Sparkles size={16} />} onClick={() => navigate(paths.studio(m.id))}>Add content with AI</Button>}
                {m.origin !== 'builtin' && <Button size="lg" onClick={() => navigate(paths.pack(m.id, 'edit'))}>Write it by hand</Button>}
              </>
            ) : cta ? (
              <>
                <Button variant="primary" size="lg" icon={cta.icon} onClick={() => navigate(cta.to)}>{cta.label}</Button>
                {cta.hint && <span className="ov-cta-hint">{cta.hint}</span>}
              </>
            ) : progress.loading ? (
              <Skeleton width={260} height={40} radius={8} />
            ) : null}
          </div>
        </div>
        <div className="ov-hero-ring">
          <Ring value={summary.readiness} size={116} stroke={9} label={`Readiness ${ready} percent`}>
            <span className="ov-ring-num">{ready}<small>%</small></span>
          </Ring>
          <div className="ov-ring-label">Readiness</div>
          <div className="ov-ring-sub">30% lessons read, 70% mastery</div>
        </div>
      </header>

      {empty ? (
        <Card padding="lg">
          <EmptyState
            icon={<BookOpen size={22} />}
            title="This pack has no content yet"
            description={m.origin === 'builtin' ? 'Built-in packs always ship with content. Try reloading the app.' : 'Let the AI draft lessons and practice items for it, or write them yourself in the editor.'}
            action={m.origin !== 'builtin' ? <Button variant="primary" icon={<Sparkles size={15} />} onClick={() => navigate(paths.studio(m.id))}>Extend with AI</Button> : undefined}
          />
        </Card>
      ) : (
        <div className="ov-grid">
          <section className="ov-col" aria-label="Modules">
            <div className="lc-sechead">
              <h2 className="t-h2">Modules</h2>
              <span className="t-muted t-small">{summary.lessonsRead} of {summary.lessonsTotal} lessons read · {summary.itemsSeen} of {summary.itemsTotal} items seen</span>
            </div>
            <Card padding="none" className="ov-modules">
              {modules.length === 0 && <EmptyState compact title="No modules yet" description="Modules group lessons and items. Add one in the editor." />}
              {modules.map((mod) => {
                const r = summary.modules.find((x) => x.moduleId === mod.id)
                const lessonsTotal = r?.lessonsTotal ?? 0
                const lessonsRead = r?.lessonsRead ?? 0
                const itemsTotal = r?.itemsTotal ?? 0
                const readiness = (lessonsTotal ? 0.3 * (lessonsRead / lessonsTotal) : 0) + 0.7 * (r?.mastery ?? 0)
                const firstUnread = lessons.find((l) => l.moduleId === mod.id && !read.has(l.id)) ?? lessons.find((l) => l.moduleId === mod.id)
                const isWeak = weakest?.moduleId === mod.id && summary.modules.length > 1 && weakest.mastery < 0.7 && itemsTotal > 0
                return (
                  <div className="ov-mod" key={mod.id}>
                    <div className="ov-mod-main">
                      <div className="ov-mod-title">
                        <h3>{mod.title}</h3>
                        {isWeak && <Badge tone="warn" dot>Weakest</Badge>}
                      </div>
                      {mod.summary && <p className="ov-mod-sum">{mod.summary}</p>}
                      <div className="ov-mod-stats">
                        <span><BookOpen size={12} /> {lessonsRead}/{lessonsTotal} lessons</span>
                        <span><ClipboardList size={12} /> {r?.itemsSeen ?? 0}/{itemsTotal} items</span>
                      </div>
                    </div>
                    <div className="ov-mod-bar">
                      <div className="ov-mod-pct">{pct(readiness)}%</div>
                      <Bar value={readiness} color="var(--pack-accent)" height={6} label={`${mod.title} readiness`} />
                    </div>
                    <div className="ov-mod-actions">
                      <Button size="sm" variant="secondary" disabled={!firstUnread} onClick={() => firstUnread && navigate(paths.pack(m.id, 'learn', firstUnread.id))}>Learn</Button>
                      <Button size="sm" variant="secondary" disabled={itemsTotal === 0} onClick={() => navigate(paths.pack(m.id, 'practise') + `?module=${encodeURIComponent(mod.id)}`)}>Practise</Button>
                    </div>
                  </div>
                )
              })}
            </Card>
          </section>

          <aside className="ov-col ov-side" aria-label="Plan, sources and activity">
            {plan && (
              <Card padding="md" title={<span className="lc-cardtitle"><CalendarClock size={15} /> Deadline</span>}>
                {plan.days > 0 ? (
                  <>
                    <div className="ov-plan-big"><b>{plan.days}</b> day{plan.days === 1 ? '' : 's'} left <span className="t-muted">· {plan.date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span></div>
                    {plan.total > 0 ? (
                      <>
                        <p className="ov-plan-line">Suggested plan: <b>{plan.perDay} min a day</b></p>
                        <p className="t-muted t-small">Covers about {plan.unreadMin} min of unread lessons and {plan.unseen} item{plan.unseen === 1 ? '' : 's'} you have not seen yet (about {MIN_PER_ITEM} min each).</p>
                      </>
                    ) : (
                      <p className="t-muted t-small">Everything is read and seen. Spend the time on weak spots and mock interviews.</p>
                    )}
                  </>
                ) : (
                  <p className="ov-plan-line">The deadline ({plan.date.toLocaleDateString()}) has passed. {plan.total > 0 ? `${plan.total} min of material is still new to you.` : 'You have covered everything.'}</p>
                )}
              </Card>
            )}

            {packInstruments(pack).length > 0 && (
              <Card padding="md" title={<span className="lc-cardtitle"><Wrench size={15} /> Instruments</span>} actions={m.origin !== 'builtin' ? <Button size="sm" variant="ghost" onClick={() => navigate(paths.pack(m.id, 'edit', 'details'))}>Manage</Button> : undefined}>
                <ul className="in-ov-list" aria-label="Tools this pack uses">
                  {packInstruments(pack).map((id) => {
                    const n = pack.items.filter((i) => (i.type === 'instrument' ? i.instrument === id : id === 'sql' && i.type === 'sql')).length
                    const purpose = m.instruments.find((u) => u.id === id)?.purpose || (isNativeInstrumentId(id) ? INSTRUMENT_INFO[id].description : '')
                    return (
                      <li key={id}>
                        <span className="in-tool-icon"><PackIcon name={instrumentIconName(id)} size={15} /></span>
                        <div><b>{instrumentTitle(id, pack)}</b><span>{purpose}</span></div>
                        <span className="in-ov-n">{n} item{n === 1 ? '' : 's'}</span>
                      </li>
                    )
                  })}
                </ul>
              </Card>
            )}

            <Card padding="md" title={<span className="lc-cardtitle"><ShieldCheck size={15} /> Sources and trust</span>} actions={<Button size="sm" icon={<RefreshCw size={13} />} loading={checking || !!verifyJob} disabled={trust.sources === 0} onClick={() => void checkSources()}>Check sources</Button>}>
              <dl className="ov-trust">
                <div><dt>Verified lessons</dt><dd className={trust.verified === pack.lessons.length && pack.lessons.length > 0 ? 'is-ok' : ''}>{trust.verified}<small> / {pack.lessons.length}</small></dd></div>
                <div><dt>Unverified</dt><dd className={trust.unverified > 0 ? 'is-warn' : ''}>{trust.unverified}</dd></div>
                <div><dt>Without sources</dt><dd className={trust.unsourced > 0 ? 'is-warn' : ''}>{trust.unsourced}</dd></div>
                <div><dt>Unreachable links</dt><dd className={trust.unreachable > 0 ? 'is-bad' : ''}>{trust.unreachable}<small> / {trust.sources}</small></dd></div>
              </dl>
              {trust.unchecked > 0 && trust.sources > 0 && <p className="t-muted t-small ov-trust-note">{trust.unchecked} link{trust.unchecked === 1 ? ' has' : 's have'} never been checked.</p>}
              <p className="ov-note">
                {m.origin === 'generated'
                  ? 'This pack was written by an AI engine from your brief. It can contain mistakes, so every lesson starts unverified. Read it with its sources open and tick "I\'ve checked this" in the lesson once you trust it.'
                  : m.origin === 'builtin'
                    ? 'Built-in content ships with the app. Lessons list where their facts come from, so you can check them yourself.'
                    : 'Lessons show where their facts come from. Mark a lesson as checked once you have confirmed it against its sources.'}
              </p>
            </Card>

            <Card padding="md" title={<span className="lc-cardtitle"><History size={15} /> Recent activity</span>}>
              <ul className="ov-activity">
                <li><Clock size={14} /><span>Last studied</span><b>{relTime(summary.lastStudiedAt)}</b></li>
                <li>
                  <Mic size={14} /><span>Last interview</span>
                  {interviews === null ? <Skeleton width={70} height={14} /> : lastInterview?.report ? <b>{pct(lastInterview.report.overall)}% <small>{relTime(lastInterview.endedAt ?? lastInterview.startedAt)}</small></b> : <b className="t-muted">None yet</b>}
                </li>
                <li><CheckCircle2 size={14} /><span>Due now</span><b>{summary.dueNow}</b></li>
              </ul>
              {interviews && !lastInterview && summary.itemsSeen > 0 && <Button size="sm" variant="ghost" onClick={() => navigate(paths.pack(m.id, 'interview'))}>Try a mock interview</Button>}
            </Card>

            {progress.error && (
              <Card padding="md">
                <EmptyState compact tone="error" icon={<AlertTriangle size={18} />} title="Reading progress unavailable" description={progress.error} action={<Button size="sm" onClick={progress.reload}>Try again</Button>} />
              </Card>
            )}
          </aside>
        </div>
      )}
    </div>
  )
}
