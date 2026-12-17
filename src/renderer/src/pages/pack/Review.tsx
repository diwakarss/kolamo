import { AlertTriangle, ArrowRight, CalendarClock, GraduationCap, RotateCcw, Sparkles } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Pack, PackProgress } from '../../../../shared/pack'
import { itemTypeShort } from '../../components/items/itemMeta'
import { onActivatable, useKeys } from '../../components/items/shared'
import { errMsg } from '../../lib/format'
import { clearSession, loadSession, newSession, saveSession } from '../../lib/place'
import { navigate, paths } from '../../lib/router'
import { invalidate, useProgress } from '../../lib/study'
import { useStudyTimer } from '../../lib/useStudyTimer'
import { Badge, Button, Card, EmptyState, Kbd, PageHeader, Skeleton } from '../../ui'
import { REVIEW_AUTOSTART_KEY, START_EVENT } from './practise/commands'
import { SessionRunner, type SessionSummaryInfo } from './practise/SessionRunner'
import './practise.css'

const DAY = 86_400_000
const NEW_TITLE = 'Learn new items'
const dayName = (d: Date): string => d.toLocaleDateString(undefined, { weekday: 'short' })

/** Counts of items due per day for today (including overdue) and the next 6 days. */
function dueByDay(progress: PackProgress | null, validIds: Set<string>): { label: string; sub: string; n: number }[] {
  const start = new Date()
  start.setHours(0, 0, 0, 0)
  const days = Array.from({ length: 7 }, (_, i) => ({ label: i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : dayName(new Date(start.getTime() + i * DAY)), sub: new Date(start.getTime() + i * DAY).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }), n: 0 }))
  if (!progress) return days
  for (const s of Object.values(progress.items)) {
    if (!s.dueAt || s.attempts === 0 || !validIds.has(s.itemId)) continue
    const due = Date.parse(s.dueAt)
    const i = Math.max(0, Math.floor((due - start.getTime()) / DAY))
    if (i < 7) days[i].n++
  }
  return days
}

function nextDueText(progress: PackProgress | null, validIds: Set<string>): string | null {
  const now = Date.now()
  const future = Object.values(progress?.items ?? {}).filter((s) => s.dueAt && s.attempts > 0 && validIds.has(s.itemId) && Date.parse(s.dueAt) > now).map((s) => Date.parse(s.dueAt as string))
  if (!future.length) return null
  const t = Math.min(...future)
  const mins = Math.round((t - now) / 60_000)
  if (mins < 60) return `in ${Math.max(1, mins)} minutes`
  if (mins < 24 * 60) return `in ${Math.round(mins / 60)} hours`
  const d = new Date(t)
  return `on ${d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' })}`
}

export function Review({ pack }: { pack: Pack }): JSX.Element {
  const packId = pack.manifest.id
  useStudyTimer(packId)
  const progress = useProgress(packId)
  const [queue, setQueue] = useState<{ ids: string[]; title: string; kind: 'due' | 'new' } | null>(() => {
    const s = loadSession(packId, 'review', (id) => pack.items.some((i) => i.id === id))
    return s ? { ids: s.ids, title: s.title, kind: s.title === NEW_TITLE ? 'new' : 'due' } : null
  })
  const [fetched, setFetched] = useState<{ due: string[]; fresh: string[] } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [nonce, setNonce] = useState(0)

  const validIds = useMemo(() => new Set(pack.items.map((i) => i.id)), [pack.items])

  // Pull the due list (and a few unseen items) whenever the screen opens; never while a session is running.
  useEffect(() => {
    if (queue) return
    let alive = true
    setError(null)
    window.study
      .dueItems(packId, 30)
      .then((ids) => {
        if (!alive) return
        const st = progress.data?.items ?? {}
        const now = Date.now()
        const known = ids.filter((id) => validIds.has(id))
        setFetched({
          due: known.filter((id) => st[id] && st[id].attempts > 0 && st[id].dueAt && Date.parse(st[id].dueAt as string) <= now),
          fresh: known.filter((id) => !st[id] || st[id].attempts === 0)
        })
      })
      .catch((e) => alive && setError(errMsg(e)))
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [packId, nonce, !!progress.data, !!queue])

  const begin = useCallback((q: { ids: string[]; title: string; kind: 'due' | 'new' }): void => {
    saveSession(packId, 'review', newSession(q.ids, q.title))
    setQueue(q)
  }, [packId])
  const startDue = useCallback((): void => {
    if (fetched?.due.length) begin({ ids: fetched.due, title: 'Spaced review', kind: 'due' })
  }, [fetched, begin])
  const startNew = useCallback((): void => {
    if (fetched?.fresh.length) begin({ ids: fetched.fresh.slice(0, 10), title: NEW_TITLE, kind: 'new' })
  }, [fetched, begin])

  // Palette "Start spaced review" asks for an immediate start.
  useEffect(() => {
    const check = (): void => {
      let want = false
      try {
        want = sessionStorage.getItem(REVIEW_AUTOSTART_KEY) === '1' && !!fetched
        if (want) sessionStorage.removeItem(REVIEW_AUTOSTART_KEY)
      } catch {
        /* ignore */
      }
      if (want) (fetched?.due.length ? startDue : startNew)()
    }
    check()
    window.addEventListener(START_EVENT, check)
    return () => window.removeEventListener(START_EVENT, check)
  }, [fetched, startDue, startNew])

  useKeys((e) => {
    if (e.key === 'Enter' && !queue && fetched?.due.length && !onActivatable(e)) {
      startDue()
      return true
    }
  }, !queue)

  const exit = (): void => {
    invalidate(`progress:${packId}`)
    clearSession(packId, 'review')
    setQueue(null)
    setFetched(null)
    setNonce((n) => n + 1)
  }

  if (pack.items.length === 0) {
    return (
      <div className="page">
        <EmptyState icon={<RotateCcw size={22} />} title="Nothing to review yet" description="Review schedules the practice items you have answered. This pack has none yet." action={<Button variant="primary" onClick={() => navigate(paths.pack(packId, 'practise'))}>Go to Practise</Button>} />
      </div>
    )
  }
  if (error || progress.error) {
    return (
      <div className="page">
        <EmptyState tone="error" icon={<AlertTriangle size={22} />} title="Could not load your review queue" description={error ?? progress.error ?? ''} action={<Button onClick={() => { progress.reload(); setNonce((n) => n + 1) }}>Try again</Button>} />
      </div>
    )
  }

  if (queue) {
    return (
      <div className="page pr-review">
        <SessionRunner
          key={queue.ids.join()}
          pack={pack}
          ids={queue.ids}
          title={queue.title}
          requeueFailed
          slot="review"
          onExit={exit}
          exitLabel={queue.kind === 'due' ? 'Done' : 'Back to review'}
          summaryExtra={(info) => <NextDue info={info} progress={progress.data} validIds={validIds} />}
        />
      </div>
    )
  }

  if (!fetched || !progress.data) {
    return (
      <div className="page">
        <div className="u-stack-lg"><Skeleton height={30} width="40%" /><Skeleton height={130} radius={12} /><Skeleton height={80} radius={12} /></div>
      </div>
    )
  }

  const due = fetched.due
  const typeCounts = new Map<string, number>()
  due.forEach((id) => {
    const it = pack.items.find((i) => i.id === id)
    if (it) typeCounts.set(itemTypeShort(it, pack), (typeCounts.get(itemTypeShort(it, pack)) ?? 0) + 1)
  })
  const days = dueByDay(progress.data, validIds)
  const nextDue = nextDueText(progress.data, validIds)

  return (
    <div className="page pr-review">
      <PageHeader title="Review" lead="Spaced repetition over everything you have answered." />
      {due.length > 0 ? (
        <Card padding="lg" className="pr-review-hero" accent="var(--pack-accent)">
          <div className="pr-review-count"><span>{due.length}</span> {due.length === 1 ? 'item is' : 'items are'} due</div>
          <p className="t-muted pr-review-sub">About {Math.max(1, Math.round(due.length * 0.75))} minutes. Wrong answers come back once at the end, so you finish on a pass.</p>
          <div className="u-row-wrap">{[...typeCounts].map(([t, n]) => <Badge key={t}>{n} {t.toLowerCase()}</Badge>)}</div>
          <div className="pr-review-cta">
            <Button variant="primary" size="lg" icon={<ArrowRight size={16} />} onClick={startDue}>Start review <Kbd>Enter</Kbd></Button>
            {fetched.fresh.length > 0 && <Button variant="ghost" onClick={startNew}>Or learn {Math.min(10, fetched.fresh.length)} new items</Button>}
          </div>
        </Card>
      ) : (
        <Card padding="lg" className="pr-review-hero is-clear">
          <EmptyState
            compact
            icon={<CalendarClock size={22} />}
            title="Nothing is due"
            description={nextDue ? `Your next review is ${nextDue}.` : progress.data && Object.keys(progress.data.items).length ? 'Nothing is scheduled yet.' : 'You have not answered anything in this pack yet.'}
            action={
              fetched.fresh.length > 0 ? (
                <Button variant="primary" icon={<GraduationCap size={15} />} onClick={startNew}>Learn {Math.min(10, fetched.fresh.length)} new items</Button>
              ) : (
                <Button variant="secondary" onClick={() => navigate(paths.pack(packId, 'practise'))}>Practise anything</Button>
              )
            }
          />
        </Card>
      )}
      {days.some((d) => d.n > 0) && <WeekChart days={days} />}
      {fetched.fresh.length > 0 && due.length > 0 && (
        <p className="t-small t-muted pr-review-foot"><Sparkles size={13} /> You also have unseen items waiting in <a className="ir-link" href={`#${paths.pack(packId, 'practise')}`}>Practise</a>.</p>
      )}
    </div>
  )
}

function WeekChart({ days }: { days: { label: string; sub: string; n: number }[] }): JSX.Element {
  const max = Math.max(1, ...days.map((d) => d.n))
  return (
    <Card padding="md" title="Coming week" className="pr-week">
      <div className="pr-week-cols" role="list" aria-label="Items due per day">
        {days.map((d, i) => (
          <div key={i} className={'pr-week-col' + (i === 0 ? ' is-today' : '')} role="listitem" aria-label={`${d.label}: ${d.n} due`}>
            <span className="pr-week-n">{d.n}</span>
            <div className="pr-week-track"><div className="pr-week-bar" style={{ height: `${d.n ? Math.max(8, (d.n / max) * 100) : 3}%` }} /></div>
            <span className="pr-week-label">{d.label}</span>
            <span className="pr-week-sub">{d.sub}</span>
          </div>
        ))}
      </div>
    </Card>
  )
}

function NextDue({ info, progress, validIds }: { info: SessionSummaryInfo; progress: PackProgress | null; validIds: Set<string> }): JSX.Element {
  void info
  return (
    <section className="pr-nextdue">
      <div className="ir-sec-head"><h3><CalendarClock size={14} /> Coming up</h3><span className="t-xs t-muted">items due per day</span></div>
      <WeekChartInline days={dueByDay(progress, validIds)} />
    </section>
  )
}

function WeekChartInline({ days }: { days: { label: string; sub: string; n: number }[] }): JSX.Element {
  const max = Math.max(1, ...days.map((d) => d.n))
  return (
    <div className="pr-week-cols is-inline" role="list" aria-label="Items due per day">
      {days.map((d, i) => (
        <div key={i} className={'pr-week-col' + (i === 0 ? ' is-today' : '')} role="listitem" aria-label={`${d.label}: ${d.n} due`}>
          <span className="pr-week-n">{d.n}</span>
          <div className="pr-week-track"><div className="pr-week-bar" style={{ height: `${d.n ? Math.max(8, (d.n / max) * 100) : 3}%` }} /></div>
          <span className="pr-week-label">{d.label}</span>
        </div>
      ))}
    </div>
  )
}
