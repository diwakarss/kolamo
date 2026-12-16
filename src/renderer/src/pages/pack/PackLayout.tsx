import { AlertTriangle, BookOpen, ClipboardList, Database, GraduationCap, LayoutDashboard, Mic, NotebookPen, PenLine, RotateCcw, Table2 } from 'lucide-react'
import { Suspense, lazy, useEffect } from 'react'
import { ErrorBoundary } from '../../components/ErrorBoundary'
import { navigate, paths, type PackTab } from '../../lib/router'
import { InstrumentPackProvider } from '../../instruments/PackContext'
import { usePack, usePacks } from '../../lib/study'
import { Badge, Button, EmptyState, Skeleton, Tabs, type TabItem } from '../../ui'
import { Interview } from './Interview'
import { Learn } from './Learn'
import { Notes } from './Notes'
import { Overview } from './Overview'
import { Practise } from './Practise'
import { Reference } from './Reference'
import { Review } from './Review'
import { usePackPractiseCommands } from './practise/commands'
const Edit = lazy(() => import('./Edit').then((m) => ({ default: m.Edit })))
const Sandbox = lazy(() => import('./Sandbox').then((m) => ({ default: m.Sandbox })))

function PageSkeleton(): JSX.Element {
  return <div className="page"><div className="u-stack-lg"><Skeleton height={34} width="46%" /><Skeleton lines={4} /><Skeleton height={140} radius={12} /></div></div>
}

/** Loads one pack and renders the tab bar plus the active tab. Route: #/pack/:packId/:tab?/:rest... */
export function PackLayout(props: { packId: string; tab: PackTab; rest: string[]; query: Record<string, string> }): JSX.Element {
  const { packId, tab, rest, query } = props
  const pack = usePack(packId)
  const packs = usePacks()
  const summary = packs.data?.find((p) => p.manifest.id === packId)?.progress
  const p = pack.data
  const hasSql = !!p?.manifest.capabilities.includes('sql')
  const builtin = p?.manifest.origin === 'builtin'
  usePackPractiseCommands(p ?? undefined)

  // Hidden tabs fall back to the overview.
  useEffect(() => {
    if (p && ((tab === 'sandbox' && !hasSql) || (tab === 'edit' && builtin))) navigate(paths.pack(packId))
  }, [p, tab, hasSql, builtin, packId])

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
        <div className="pack-tabbar"><Skeleton width={420} height={22} /></div>
        <div className="page"><div className="u-stack-lg"><Skeleton height={34} width="46%" /><Skeleton lines={4} /><Skeleton height={140} radius={12} /></div></div>
      </div>
    )
  }

  const due = summary.dueNow
  const items: TabItem[] = [
    { id: 'overview', label: 'Overview', icon: <LayoutDashboard size={15} /> },
    { id: 'learn', label: 'Learn', icon: <BookOpen size={15} /> },
    { id: 'practise', label: 'Practise', icon: <ClipboardList size={15} /> },
    { id: 'review', label: 'Review', icon: <RotateCcw size={15} />, badge: due > 0 ? due : undefined },
    { id: 'interview', label: 'Interview', icon: <Mic size={15} /> },
    { id: 'reference', label: 'Reference', icon: <Table2 size={15} /> },
    { id: 'notes', label: 'Notes', icon: <NotebookPen size={15} /> },
    { id: 'sandbox', label: 'Sandbox', icon: <Database size={15} />, hidden: !hasSql },
    { id: 'edit', label: 'Edit', icon: <PenLine size={15} />, hidden: !!builtin }
  ]

  let body: JSX.Element
  switch (tab) {
    case 'learn': body = <Learn pack={p} lessonId={rest[0]} />; break
    case 'practise': body = <Practise key={JSON.stringify(query)} pack={p} itemId={rest[0]} query={query} />; break
    case 'review': body = <Review pack={p} />; break
    case 'interview': body = <Interview pack={p} sessionId={rest[0]} />; break
    case 'reference': body = <Reference pack={p} />; break
    case 'notes': body = <Notes pack={p} />; break
    case 'sandbox': body = <Sandbox pack={p} />; break
    case 'edit': body = <Edit pack={p} section={rest[0]} subId={rest[1]} />; break
    default: body = <Overview pack={p} summary={summary} />
  }
  const fullBleed = tab === 'sandbox'

  return (
    <div className="pack-layout" style={{ ['--pack-accent' as string]: p.manifest.accent }}>
      <div className="pack-tabbar">
        <Tabs items={items} value={tab} accent={p.manifest.accent} onChange={(t) => navigate(paths.pack(packId, t as PackTab))} ariaLabel="Pack sections" />
        <span className="u-spacer" />
        {p.manifest.origin === 'builtin' && <Badge icon={<GraduationCap size={11} />}>Built-in · read-only</Badge>}
      </div>
      <div className={'pack-body' + (fullBleed ? ' is-bleed' : '')}>
        <InstrumentPackProvider pack={p}><ErrorBoundary resetKey={`${packId}/${tab}/${rest.join('/')}`}><Suspense fallback={<PageSkeleton />}>{body}</Suspense></ErrorBoundary></InstrumentPackProvider>
      </div>
    </div>
  )
}
