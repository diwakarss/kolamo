import { AlertTriangle } from 'lucide-react'
import { Suspense, lazy, useEffect, useRef } from 'react'
import { ErrorBoundary } from '../../components/ErrorBoundary'
import { packTabs } from '../../../../shared/tabs'
import { forgetTab, rememberPlace, tabKey, useScrollMemory } from '../../lib/place'
import { navigate, paths, type PackTab } from '../../lib/router'
import { InstrumentPackProvider } from '../../instruments/PackContext'
import { usePack, usePacks } from '../../lib/study'
import { Button, EmptyState, Skeleton } from '../../ui'
import { Interview } from './Interview'
import { Learn } from './Learn'
import { Notes } from './Notes'
import { Overview } from './Overview'
import { Page } from './Page'
import { Practise } from './Practise'
import { Reference } from './Reference'
import { Review } from './Review'
import { usePackPractiseCommands } from './practise/commands'
const Edit = lazy(() => import('./Edit').then((m) => ({ default: m.Edit })))
const Sandbox = lazy(() => import('./Sandbox').then((m) => ({ default: m.Sandbox })))

function PageSkeleton(): JSX.Element {
  return <div className="page"><div className="u-stack-lg"><Skeleton height={34} width="46%" /><Skeleton lines={4} /><Skeleton height={140} radius={12} /></div></div>
}

/** Tabs whose page scrolls in the pack body. Learn and Practise scroll their own panes. */
const BODY_SCROLL: PackTab[] = ['overview', 'review', 'interview', 'reference', 'notes', 'page', 'edit']

/** Loads one pack, remembers the screen it is on and renders the active tab (the tab bar is in AppBar). Route: #/pack/:packId/:tab?/:rest... */
export function PackLayout(props: { packId: string; tab: PackTab; rest: string[]; query: Record<string, string> }): JSX.Element {
  const { packId, tab, rest, query } = props
  const pack = usePack(packId)
  const packs = usePacks()
  const summary = packs.data?.find((p) => p.manifest.id === packId)?.progress
  const p = pack.data
  const builtin = p?.manifest.origin === 'builtin'
  usePackPractiseCommands(p ?? undefined)

  // A tab the pack does not show falls back to the overview (replacing this entry, so Back does not land here again).
  // A lesson, item or session opened by its id still opens. Overview and Edit are always there.
  const sub = rest[0]
  const key = tabKey({ tab, subId: sub })
  const missing = !!p && ((tab === 'edit' && builtin) || (tab === 'page' ? !p.pages?.some((x) => x.id === sub) : tab !== 'overview' && tab !== 'edit' && !sub && !packTabs(p).some((t) => t.id === tab)))
  useEffect(() => {
    if (!missing) return
    if (key !== 'edit') forgetTab(packId, key)
    navigate(paths.pack(packId), { replace: true })
  }, [missing, packId, key])

  // Remember this screen, so its tab and its pack come back to it. A lesson or item that is gone is forgotten instead.
  const search = JSON.stringify(query)
  useEffect(() => {
    if (!p || missing) return
    const gone = !!sub && ((tab === 'learn' && !p.lessons.some((l) => l.id === sub)) || (tab === 'practise' && !p.items.some((i) => i.id === sub)))
    if (gone) forgetTab(packId, tab)
    else if (tab === 'edit') rememberPlace(packId, tab, paths.pack(packId, 'edit', ...rest.slice(0, 1)))
    else rememberPlace(packId, key, paths.pack(packId, tab, ...rest) + (Object.keys(query).length ? `?${new URLSearchParams(query)}` : ''))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p, packId, tab, sub, search, missing])

  const bodyRef = useRef<HTMLDivElement>(null)
  useScrollMemory(bodyRef, p && summary && BODY_SCROLL.includes(tab) ? `${packId}/${tab}/${rest.join('/')}` : null)

  if (pack.error) {
    return (
      <div className="page">
        <EmptyState tone="error" icon={<AlertTriangle size={22} />} title="Could not open this pack" description={pack.error} action={<><Button onClick={pack.reload}>Try again</Button><Button variant="ghost" onClick={() => navigate('/')}>Back to Library</Button></>} />
      </div>
    )
  }
  if (!p || !summary) {
    return (
      <div className="pack-layout">
        <div className="page"><div className="u-stack-lg"><Skeleton height={34} width="46%" /><Skeleton lines={4} /><Skeleton height={140} radius={12} /></div></div>
      </div>
    )
  }

  let body: JSX.Element
  switch (tab) {
    case 'learn': body = <Learn pack={p} lessonId={rest[0]} />; break
    case 'practise': body = <Practise key={JSON.stringify(query)} pack={p} itemId={rest[0]} query={query} />; break
    case 'review': body = <Review pack={p} />; break
    case 'interview': body = <Interview pack={p} sessionId={rest[0]} />; break
    case 'reference': body = <Reference pack={p} />; break
    case 'notes': body = <Notes pack={p} />; break
    case 'sandbox': body = <Sandbox pack={p} />; break
    case 'page': body = <Page pack={p} pageId={rest[0] ?? ''} />; break
    case 'edit': body = <Edit pack={p} section={rest[0]} subId={rest[1]} />; break
    default: body = <Overview pack={p} summary={summary} />
  }
  const fullBleed = tab === 'sandbox'

  return (
    <div className="pack-layout" style={{ ['--pack-accent' as string]: p.manifest.accent }}>
      <div ref={bodyRef} className={'pack-body' + (fullBleed ? ' is-bleed' : '')}>
        <InstrumentPackProvider pack={p}><ErrorBoundary resetKey={`${packId}/${tab}/${rest.join('/')}`}><Suspense fallback={<PageSkeleton />}>{body}</Suspense></ErrorBoundary></InstrumentPackProvider>
      </div>
    </div>
  )
}
