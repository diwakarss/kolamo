import { AlertTriangle, Check, Eye, Loader2, Lock, NotebookPen, PenLine } from 'lucide-react'
import { lazy, Suspense, useEffect } from 'react'
import { packInstruments } from '../../../../shared/instruments'
import type { Pack } from '../../../../shared/pack'
import { hasTab } from '../../../../shared/tabs'
import { useStored } from '../../lib/place'
import { useRoute } from '../../lib/router'
import { useStudyTimer } from '../../lib/useStudyTimer'
import { Button, EmptyState, MarkdownView, PageHeader, SegmentedControl, Skeleton, Textarea } from '../../ui'
import { Stories } from './learn/Stories'
import { useNotes, type SaveState } from './learn/useNotes'
import { usePackCommands } from './learn/usePackCommands'
import './learn.css'

const PracticeLogView = lazy(() => import('./log/PracticeLogView').then((m) => ({ default: m.PracticeLogView })))

function SaveBadge({ state, error, retry }: { state: SaveState; error: string | null; retry: () => void }): JSX.Element {
  if (state === 'saving') return <span className="nt-save"><Loader2 size={13} className="ui-spin" /> Saving…</span>
  if (state === 'dirty') return <span className="nt-save is-dirty">Unsaved changes</span>
  if (state === 'saved') return <span className="nt-save is-ok"><Check size={13} /> Saved</span>
  if (state === 'error') return <span className="nt-save is-bad" title={error ?? undefined}><AlertTriangle size={13} /> Not saved <button type="button" onClick={retry}>Retry</button></span>
  return <span className="nt-save is-idle">Autosaves as you type</span>
}

export function Notes({ pack }: { pack: Pack }): JSX.Element {
  const m = pack.manifest
  const n = useNotes(m.id)
  const hasLog = packInstruments(pack).some((i) => i === 'procedure' || i === 'practice-log')
  const route = useRoute()
  const [savedTab, setTab] = useStored<'notes' | 'stories' | 'log'>(`${m.id}/notes-tab`, 'notes')
  // Stories are for packs that prepare for interviews, or that already have some.
  const stories = hasTab(pack, 'interview') || !!n.doc?.stories.length
  const tab = (savedTab === 'log' && !hasLog) || (savedTab === 'stories' && !stories && !n.loading) ? 'notes' : savedTab
  useEffect(() => { if (hasLog && route.query.view === 'log') setTab('log') }, [hasLog, route.query.view, setTab])
  const [view, setView] = useStored<'split' | 'edit' | 'preview'>('notes-view', 'split')
  useStudyTimer(m.id)
  usePackCommands(m.id, m.title)

  return (
    <div className="lc lc-notes">
      <div className="nt-wrap">
        <PageHeader className="nt-head" title={stories ? 'Notes and stories' : 'Notes'} actions={<SegmentedControl value={tab} onChange={setTab} ariaLabel="Notes sections" options={[{ value: 'notes', label: 'Notes' }, ...(stories ? [{ value: 'stories' as const, label: `My stories${n.doc && n.doc.stories.length ? ` (${n.doc.stories.length})` : ''}` }] : []), ...(hasLog ? [{ value: 'log' as const, label: 'Practice log' }] : [])]} />} />
        <div className="nt-privacy" role="note">
          <Lock size={15} />
          <p>Private to this computer. Never exported with the pack{tab === 'log' ? ', and photos go to an AI engine only when you ask it to assess one' : ''}.</p>
        </div>

        {tab === 'log' ? (
          <Suspense fallback={<Skeleton height={240} radius={12} />}><PracticeLogView pack={pack} /></Suspense>
        ) : n.error ? (
          <EmptyState tone="error" icon={<AlertTriangle size={22} />} title="Could not load your notes" description={n.error} action={<Button onClick={n.reload}>Try again</Button>} />
        ) : n.loading || !n.doc ? (
          <div className="u-stack-lg"><Skeleton height={36} width={240} /><Skeleton height={320} radius={12} /></div>
        ) : tab === 'notes' ? (
          <section className="nt-notes" aria-label="Notes">
            <div className="nt-bar">
              <SegmentedControl size="sm" value={view} onChange={setView} ariaLabel="Editor layout" options={[{ value: 'edit', label: 'Write', icon: <PenLine size={13} /> }, { value: 'split', label: 'Split' }, { value: 'preview', label: 'Preview', icon: <Eye size={13} /> }]} />
              <span className="u-spacer" />
              <SaveBadge state={n.save} error={n.saveError} retry={n.flush} />
            </div>
            <div className={'nt-panes is-' + view}>
              {view !== 'preview' && (
                <Textarea
                  className="nt-editor"
                  mono
                  value={n.doc.notesMd}
                  onChange={(e) => n.update({ notesMd: e.target.value })}
                  onBlur={n.flush}
                  placeholder={'# What I want to remember\n\n- Markdown works: **bold**, `code`, lists, tables\n- Jot down questions to ask, gaps to close, phrases to reuse'}
                  aria-label="Notes in markdown"
                  spellCheck
                />
              )}
              {view !== 'edit' && (
                <div className="nt-preview" aria-label="Preview">
                  {n.doc.notesMd.trim() ? <MarkdownView source={n.doc.notesMd} /> : <EmptyState compact icon={<NotebookPen size={20} />} title="Nothing to preview yet" description="Write on the left; formatting appears here as you type." />}
                </div>
              )}
            </div>
          </section>
        ) : (
          <>
            <div className="nt-bar nt-bar-s"><span className="t-muted t-small">Situation, action, result. Tag a story to match it to interview questions.</span><span className="u-spacer" /><SaveBadge state={n.save} error={n.saveError} retry={n.flush} /></div>
            <Stories pack={pack} stories={n.doc.stories} onChange={(stories) => n.update({ stories })} />
          </>
        )}
      </div>
    </div>
  )
}
