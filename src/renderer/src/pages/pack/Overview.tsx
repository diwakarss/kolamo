import { AlertTriangle, BookOpen, RefreshCw, ShieldCheck, Sparkles } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { Pack, PackProgressSummary } from '../../../../shared/pack'
import { hasTab, isPageTab, packTabs } from '../../../../shared/tabs'
import { errMsg } from '../../lib/format'
import { PackIcon } from '../../lib/icons'
import { link, navigate, paths } from '../../lib/router'
import { trackJob, useJobs, useProgress } from '../../lib/study'
import { Button, EmptyState, Kolam, Skeleton, useToast } from '../../ui'
import { INSTRUMENT_INFO, isNativeInstrumentId, packInstruments } from '../../../../shared/instruments'
import { instrumentIconName, instrumentTitle } from '../../instruments/meta'
import '../../instruments/instruments.css'
import { orderedLessons, orderedModules, pct, readLastLesson } from './learn/util'
import { usePackCommands } from './learn/usePackCommands'
import './learn.css'

const MIN_PER_ITEM = 1.5

interface Cta { label: string; hint: string; to: string }

export function Overview({ pack, summary }: { pack: Pack; summary: PackProgressSummary }): JSX.Element {
  const m = pack.manifest
  const progress = useProgress(m.id)
  const { jobs } = useJobs()
  const toast = useToast()
  const [checking, setChecking] = useState(false)

  const lessons = useMemo(() => orderedLessons(pack), [pack])
  const canLearn = hasTab(pack, 'learn')
  const canPractise = hasTab(pack, 'practise')
  const canInterview = hasTab(pack, 'interview')
  const pages = useMemo(() => packTabs(pack).filter((t) => isPageTab(t.id)), [pack])
  const pagePath = (id: string): string => paths.pack(m.id, 'page', id.slice(5))
  const modules = useMemo(() => orderedModules(pack), [pack])
  const read = useMemo(() => new Set(progress.data?.lessonsRead ?? []), [progress.data])
  const unread = lessons.filter((l) => !read.has(l.id))
  const modTitle = (id: string): string => modules.find((x) => x.id === id)?.title ?? id

  const weakest = useMemo(() => {
    const withItems = summary.modules.filter((x) => x.itemsTotal > 0)
    return withItems.length ? withItems.reduce((a, b) => (b.mastery < a.mastery ? b : a)) : null
  }, [summary.modules])

  const cta: Cta | null = useMemo(() => {
    const first = canLearn ? lessons[0] : undefined
    const firstPage = pages[0]
    const pageCta = firstPage ? { label: `Open ${firstPage.label}`, hint: '', to: pagePath(firstPage.id) } : null
    if (lessons.length === 0 && pack.items.length === 0) return pageCta
    if (summary.lessonsRead === 0 && summary.itemsSeen === 0) {
      if (first) return { label: 'Start', hint: first.title, to: paths.pack(m.id, 'learn', first.id) }
      if (canPractise) return { label: 'Start practising', hint: '', to: paths.pack(m.id, 'practise') }
    }
    if (summary.dueNow > 0 && hasTab(pack, 'review')) return { label: `Review ${summary.dueNow} due`, hint: '', to: paths.pack(m.id, 'review') }
    if (canLearn && summary.lessonsRead < summary.lessonsTotal && progress.data) {
      const open = readLastLesson(m.id)
      const next = unread.find((l) => l.id === open) ?? unread[0]
      if (next) return { label: 'Continue', hint: next.title, to: paths.pack(m.id, 'learn', next.id) }
    }
    if (canPractise && (summary.lessonsRead >= summary.lessonsTotal || !canLearn) && weakest && weakest.mastery < 0.7)
      return { label: `Practise ${modTitle(weakest.moduleId)}`, hint: `Your weakest module at ${pct(weakest.mastery)}% mastery.`, to: paths.pack(m.id, 'practise') + `?module=${encodeURIComponent(weakest.moduleId)}` }
    if (canLearn && summary.lessonsRead < summary.lessonsTotal) return { label: 'Continue learning', hint: '', to: paths.pack(m.id, 'learn') }
    if (canInterview) return { label: 'Run a mock interview', hint: '', to: paths.pack(m.id, 'interview') }
    if (canPractise) return { label: 'Practise', hint: '', to: paths.pack(m.id, 'practise') }
    if (first) return { label: 'Read again', hint: first.title, to: paths.pack(m.id, 'learn', first.id) }
    return pageCta
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [summary, lessons, unread.length, progress.data, weakest, pack.items.length, m.id, canLearn, canPractise, canInterview, pages])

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
      toast.info('Checking sources', 'Progress is shown at the bottom of the sidebar.')
    } catch (e) {
      toast.error('Could not start the check', errMsg(e))
    } finally {
      setChecking(false)
    }
  }

  usePackCommands(m.id, m.title, () => trust.sources === 0 ? [] : [{ id: 'pack:check-sources', title: 'Check sources', subtitle: m.title, group: 'Actions', icon: <ShieldCheck size={15} />, run: () => void checkSources() }], [m.id])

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

  const hasWork = lessons.length > 0 || pack.items.length > 0
  // A module with nothing in it is left out when the pack has content elsewhere.
  const hasContent = (id: string): boolean => { const r = summary.modules.find((x) => x.moduleId === id); return !!r && r.lessonsTotal + r.itemsTotal > 0 }
  const shownModules = modules.some((x) => hasContent(x.id)) || pages.length ? modules.filter((x) => hasContent(x.id)) : modules
  const empty = !hasWork && pages.length === 0 && !(pack.pages?.length)
  const tools = packInstruments(pack)

  return (
    <div className="lc lc-ov">
      <header className="ov-head">
        <h1 className="ov-title">{m.title}</h1>
        <p className="ov-desc">{m.description || m.subtitle}</p>
        {hasWork && (
          <div className="ov-progress">
            {summary.lessonsTotal > 0 && <Kolam done={summary.lessonsRead} total={summary.lessonsTotal} size={16} label={`${summary.lessonsRead} of ${summary.lessonsTotal} lessons read`} />}
            <p><b title={summary.lessonsTotal > 0 && summary.itemsTotal > 0 ? '30% lessons read, 70% mastery of the practice items' : undefined}>{pct(summary.readiness)}% ready</b>{summary.lessonsTotal > 0 && <span>{summary.lessonsRead} of {summary.lessonsTotal} lessons read</span>}{summary.itemsTotal > 0 && <span>{summary.itemsSeen} of {summary.itemsTotal} items tried</span>}</p>
          </div>
        )}
        <div className="ov-cta">
          {empty ? (
            m.origin !== 'builtin' && (
              <>
                <Button variant="primary" size="lg" icon={<Sparkles size={16} />} onClick={() => navigate(paths.studio(m.id))}>Add content with AI</Button>
                <Button size="lg" onClick={() => navigate(paths.pack(m.id, 'edit'))}>Write it by hand</Button>
              </>
            )
          ) : cta ? (
            <>
              <Button variant="primary" size="lg" onClick={() => navigate(cta.to)}>{cta.label}</Button>
              {cta.hint && <span className="ov-cta-hint">{cta.hint}</span>}
            </>
          ) : progress.loading ? (
            <Skeleton width={160} height={42} radius={8} />
          ) : null}
        </div>
        {plan && (
          <p className="ov-plan">
            {plan.days > 0
              ? <><b>{plan.days} day{plan.days === 1 ? '' : 's'} to your deadline.</b> {plan.total > 0 ? `About ${plan.perDay} minutes a day covers the ${plan.unreadMin} min of unread lessons and ${plan.unseen} untried item${plan.unseen === 1 ? '' : 's'}.` : `Everything is read and tried, so spend the time on weak spots${canInterview ? ' and mock interviews' : ''}.`}</>
              : <><b>Your deadline ({plan.date.toLocaleDateString()}) has passed.</b> {plan.total > 0 ? `${plan.total} min of material is still new to you.` : 'You have covered everything.'}</>}
          </p>
        )}
      </header>

      {empty ? (
        <EmptyState
          icon={<BookOpen size={22} />}
          title="This pack has no content yet"
          description={m.origin === 'builtin' ? 'Built-in packs always ship with content. Try reloading the app.' : 'Let the AI draft lessons and practice items for it, or write them yourself in the editor.'}
        />
      ) : (
        <section aria-label="Modules" className="ov-modules">
          {modules.length === 0 && pages.length === 0 && <EmptyState compact title="No modules yet" description="Modules group lessons and items. Add one in the editor." />}
          {shownModules.map((mod) => {
            const r = summary.modules.find((x) => x.moduleId === mod.id)
            const lessonsTotal = r?.lessonsTotal ?? 0
            const lessonsRead = r?.lessonsRead ?? 0
            const itemsTotal = r?.itemsTotal ?? 0
            const firstUnread = lessons.find((l) => l.moduleId === mod.id && !read.has(l.id)) ?? lessons.find((l) => l.moduleId === mod.id)
            return (
              <div className="ov-mod" key={mod.id}>
                <div className="ov-mod-main">
                  <h2>{firstUnread ? <a href={link(paths.pack(m.id, 'learn', firstUnread.id))}>{mod.title}</a> : mod.title}</h2>
                  {mod.summary && <p>{mod.summary}</p>}
                </div>
                {lessonsTotal > 0 ? <Kolam done={lessonsRead} total={lessonsTotal} size={14} label={`${mod.title}: ${lessonsRead} of ${lessonsTotal} lessons read`} /> : <span />}
                {itemsTotal > 0 && canPractise ? <Button size="sm" variant="ghost" title={`${r?.itemsSeen ?? 0} of ${itemsTotal} items tried`} onClick={() => navigate(paths.pack(m.id, 'practise') + `?module=${encodeURIComponent(mod.id)}`)}>Practise</Button> : <span />}
              </div>
            )
          })}
          {pages.map((t) => (
            <div className="ov-mod" key={t.id}>
              <div className="ov-mod-main"><h2><a href={link(pagePath(t.id))}>{t.label}</a></h2></div>
              <span />
              <Button size="sm" variant="ghost" onClick={() => navigate(pagePath(t.id))}>Open</Button>
            </div>
          ))}
        </section>
      )}

      {progress.error && <EmptyState compact tone="error" icon={<AlertTriangle size={18} />} title="Reading progress unavailable" description={progress.error} action={<Button size="sm" onClick={progress.reload}>Try again</Button>} />}

      {tools.length > 0 && (
        <details className="ov-more">
          <summary>Tools in this pack <span>{tools.length}</span></summary>
          <ul className="in-ov-list" aria-label="Tools this pack uses">
            {tools.map((id) => {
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
          {m.origin !== 'builtin' && <Button size="sm" onClick={() => navigate(paths.pack(m.id, 'edit', 'details'))}>Manage tools</Button>}
        </details>
      )}

      {pack.lessons.length > 0 && (
        <details className="ov-more">
          <summary>Sources and trust <span>{trust.verified} of {pack.lessons.length} lessons checked by you</span></summary>
          <p>
            {m.origin === 'generated'
              ? 'An AI engine wrote this pack from your brief, so it can contain mistakes. Read each lesson with its sources open and tick "I\'ve checked this" at the end of the lesson once you trust it.'
              : m.origin === 'builtin'
                ? 'This pack ships with the app. Each lesson lists where its facts come from, so you can check them yourself.'
                : 'Each lesson lists where its facts come from. Mark it as checked once you have confirmed it against its sources.'}
          </p>
          <p>
            {trust.sources} source link{trust.sources === 1 ? '' : 's'}.
            {trust.unreachable > 0 && ` ${trust.unreachable} could not be reached.`}
            {trust.unchecked > 0 && ` ${trust.unchecked} ${trust.unchecked === 1 ? 'has' : 'have'} never been tested.`}
            {trust.unsourced > 0 && ` ${trust.unsourced} lesson${trust.unsourced === 1 ? ' has' : 's have'} no sources.`}
          </p>
          <Button size="sm" icon={<RefreshCw size={13} />} loading={checking || !!verifyJob} disabled={trust.sources === 0} onClick={() => void checkSources()}>Check sources</Button>
        </details>
      )}
    </div>
  )
}
