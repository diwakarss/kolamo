import { AlertTriangle, ArrowRight, CheckCircle2, ListChecks, PenLine, ShieldAlert, XCircle } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import type { FetchedSource, ItemType, PackBrief, ValidationIssue } from '../../../../shared/pack'
import { errMsg } from '../../lib/format'
import { link } from '../../lib/router'
import { usePack } from '../../lib/study'
import { Badge, Button, Card, EmptyState, Skeleton } from '../../ui'
import { ITEM_TYPES, issueTarget, plural } from './common'

export function ReviewStep(props: { packId: string; brief: PackBrief; onOpen: () => void; onFix: () => void; onAnother: () => void }): JSX.Element {
  const { packId, brief } = props
  const pack = usePack(packId)
  const [issues, setIssues] = useState<ValidationIssue[] | null>(null)
  const [issuesErr, setIssuesErr] = useState<string | null>(null)
  const [fetched, setFetched] = useState<FetchedSource[] | null>(null)

  useEffect(() => {
    let alive = true
    window.study.validatePack(packId).then((r) => alive && setIssues(r), (e) => alive && setIssuesErr(errMsg(e)))
    if (brief.urls.length) window.study.fetchSources(brief.urls).then((r) => alive && setFetched(r), () => alive && setFetched([]))
    return () => {
      alive = false
    }
  }, [packId]) // eslint-disable-line react-hooks/exhaustive-deps

  const p = pack.data
  const perModule = useMemo(() => {
    if (!p) return []
    return p.manifest.modules.map((m) => {
      const byType: Partial<Record<ItemType, number>> = {}
      for (const it of p.items) if (it.moduleId === m.id) byType[it.type] = (byType[it.type] ?? 0) + 1
      return { m, lessons: p.lessons.filter((l) => l.moduleId === m.id).length, byType, items: p.items.filter((i) => i.moduleId === m.id).length }
    })
  }, [p])

  if (pack.error) return <Card padding="lg"><EmptyState tone="error" icon={<AlertTriangle size={22} />} title="Could not open the new pack" description={pack.error} action={<Button onClick={pack.reload}>Try again</Button>} /></Card>
  if (!p) return <div className="u-stack-lg"><Skeleton height={120} radius={12} /><Skeleton height={220} radius={12} /></div>

  const unverified = p.lessons.filter((l) => !l.verified).length
  const unsourced = p.lessons.filter((l) => l.sources.length === 0).length
  const errors = issues?.filter((i) => i.severity === 'error') ?? []
  const warnings = issues?.filter((i) => i.severity === 'warning') ?? []
  // Per-lesson "unverified" and "no sources" warnings are summarised above; keep the list for everything else.
  const other = warnings.filter((w) => !/unverified|no sources/i.test(w.message))
  const lessonSources = new Map<string, boolean | null>()
  for (const l of p.lessons) for (const s of l.sources) lessonSources.set(s.url, s.reachable)
  const itemsTotal = p.items.length
  const pages = p.pages ?? []
  const hasLessons = p.lessons.length > 0
  const typeCols = ITEM_TYPES.filter((t) => p.items.some((i) => i.type === t.type))
  const hasTools = p.items.some((i) => i.type === 'instrument')
  const made = [hasLessons && plural(p.lessons.length, 'lesson'), itemsTotal > 0 && `${plural(itemsTotal, 'practice item')}`, pages.length > 0 && plural(pages.length, 'page'), p.cheatsheet.length > 0 && `${plural(p.cheatsheet.length, 'reference entry', 'reference entries')}`].filter(Boolean) as string[]

  return (
    <div className="u-stack-lg">
      <Card padding="lg" className="st-donehead">
          <div className="st-done-text">
            <div className="t-eyebrow" style={{ color: 'var(--ok)' }}>Pack created</div>
            <h2 className="st-done-title">{p.manifest.title}</h2>
            <p className="t-muted">{made.length ? `${made.join(', ')}` : 'Nothing was written'} across {plural(p.manifest.modules.length, 'module')}. Read the notes below before you rely on it.</p>
            <div className="u-row" style={{ marginTop: 'var(--s-4)' }}>
              <Button variant="primary" size="lg" icon={<ArrowRight size={16} />} onClick={props.onOpen}>Open the pack</Button>
              <Button size="lg" icon={<PenLine size={15} />} onClick={props.onFix}>Fix issues in the editor</Button>
            </div>
          </div>
      </Card>

      <div className="st-review-grid">
        <Card padding="lg" title="What was created" className="st-span2">
          {perModule.length === 0 ? (
            <p className="t-muted">No modules were created.</p>
          ) : (
            <div className="st-table-wrap">
              <table className="st-table">
                <thead>
                  <tr><th>Module</th>{hasLessons && <th className="num">Lessons</th>}{typeCols.map((t) => <th key={t.type} className="num">{t.label}</th>)}{hasTools && <th className="num">Tool items</th>}{itemsTotal > 0 && <th className="num">Items</th>}</tr>
                </thead>
                <tbody>
                  {perModule.map(({ m, lessons, byType, items }) => (
                    <tr key={m.id}>
                      <td className="st-td-title">{m.title}{((hasLessons && lessons === 0) || (itemsTotal > 0 && items === 0)) && <Badge tone="warn" style={{ marginLeft: 8 }}>{hasLessons && lessons === 0 ? 'no lessons' : 'no items'}</Badge>}</td>
                      {hasLessons && <td className="num">{lessons}</td>}
                      {typeCols.map((t) => <td key={t.type} className="num">{byType[t.type] ?? 0}</td>)}
                      {hasTools && <td className="num">{byType.instrument ?? 0}</td>}
                      {itemsTotal > 0 && <td className="num"><b>{items}</b></td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        {pages.length > 0 && (
          <Card padding="lg" title="Pages" className="st-span2">
            <ul className="st-srclist">
              {pages.map((pg) => {
                const words = pg.bodyMd.trim() ? pg.bodyMd.trim().split(/\s+/).length : 0
                return <li key={pg.id}>{words ? <CheckCircle2 size={15} className="st-ico-ok" /> : <XCircle size={15} className="st-ico-bad" />}<span className="st-src-main"><span className="st-src-title">{pg.title}</span><span className="st-src-sub">{words ? `${words} words` : 'Nothing was written. The tab will not show until you add text in the editor (Tabs).'}</span></span></li>
              })}
            </ul>
          </Card>
        )}

        <Card padding="lg" className="st-trust" title="How far to trust it" actions={!hasLessons ? undefined : unverified > 0 ? <Badge tone="warn">{unverified} unverified</Badge> : <Badge tone="ok">All verified</Badge>}>
          <div className="u-stack">
            {hasLessons ? <p>
              <b>{unverified} of {p.lessons.length} lessons are unverified.</b> The AI wrote them and nobody has checked them against their sources yet, so they can contain mistakes or out-of-date details. Open a lesson, read the pages it cites, and mark it verified when you are satisfied.
            </p> : <p>The AI wrote this pack and nobody has checked it against sources yet, so it can contain mistakes or out-of-date details. Read it before you rely on it.</p>}
            {unsourced > 0 && <p className="t-muted">{unsourced} lesson{unsourced === 1 ? ' has' : 's have'} no sources at all. Those are labelled "Unsourced" in the lesson, treat them as the AI's general knowledge.</p>}
            {hasLessons && itemsTotal > 0 && <p className="t-muted">Practice items are graded against the lessons' content, so check a lesson before you rely on its questions.</p>}
          </div>
        </Card>

        <Card padding="lg" title="Sources">
          {brief.urls.length === 0 && lessonSources.size === 0 ? (
            <p className="t-muted">You did not give any pages, so lessons were written from the AI's general knowledge and carry no sources. Add sources in the editor, or extend the pack later with links.</p>
          ) : (
            <ul className="st-srclist">
              {(fetched ?? []).map((s) => (
                <li key={s.url}>
                  {s.ok ? <CheckCircle2 size={15} className="st-ico-ok" /> : <XCircle size={15} className="st-ico-bad" />}
                  <span className="st-src-main"><span className="st-src-title">{s.ok ? s.title || s.url : s.url}</span><span className="st-src-sub">{s.ok ? 'Read while writing' : `Could not be loaded${s.error ? `: ${s.error}` : ''}, so no lesson cites it`}</span></span>
                </li>
              ))}
              {brief.urls.length > 0 && fetched === null && <li><Skeleton width="80%" height={14} /></li>}
              {lessonSources.size > 0 && (
                <li className="st-src-sum">{[...lessonSources.values()].filter((v) => v === true).length} of {lessonSources.size} cited pages checked and reachable; the rest have not been checked yet. Use "Check sources" in Studio on the pack to re-test them.</li>
              )}
            </ul>
          )}
        </Card>

        <Card padding="lg" title="Checks" className="st-span2" actions={issues ? errors.length ? <Badge tone="danger">{errors.length} error{errors.length === 1 ? '' : 's'}</Badge> : <Badge tone="ok">No errors</Badge> : undefined}>
          {issuesErr ? (
            <p className="ui-field-error">{issuesErr}</p>
          ) : !issues ? (
            <Skeleton lines={3} />
          ) : errors.length === 0 && other.length === 0 ? (
            <div className="u-row"><ListChecks size={18} className="st-ico-ok" /><span>The pack passed every structural check.</span></div>
          ) : (
            <div className="u-stack">
              {errors.length > 0 && <IssueGroup title="Errors: fix these first" tone="danger" packId={packId} list={errors} />}
              {other.length > 0 && <IssueGroup title="Warnings" tone="warn" packId={packId} list={other} />}
            </div>
          )}
          {issues && warnings.length > other.length && (
            <p className="t-small t-muted" style={{ marginTop: 'var(--s-3)' }}><ShieldAlert size={13} style={{ verticalAlign: '-2px' }} /> {warnings.length - other.length} further warnings are the per-lesson "unverified" and "no sources" notes summarised above.</p>
          )}
        </Card>
      </div>

      <div className="u-row" style={{ justifyContent: 'center' }}>
        <Button variant="ghost" onClick={props.onAnother}>Create another pack</Button>
      </div>
    </div>
  )
}

export function IssueGroup(props: { title: string; tone: 'danger' | 'warn'; packId: string; list: ValidationIssue[]; max?: number }): JSX.Element {
  const [all, setAll] = useState(false)
  const max = props.max ?? 8
  const shown = all ? props.list : props.list.slice(0, max)
  return (
    <div>
      <div className="st-issue-head"><Badge tone={props.tone}>{props.list.length}</Badge><b>{props.title}</b></div>
      <ul className="st-issues">
        {shown.map((i, k) => (
          <li key={k} className={'is-' + props.tone}>
            <span className="st-issue-msg">{i.message}<code>{i.where}</code></span>
            <a className="st-issue-link" href={link(issueTarget(props.packId, i.where))}>Fix <ArrowRight size={12} /></a>
          </li>
        ))}
      </ul>
      {props.list.length > max && <Button variant="ghost" size="sm" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${props.list.length}`}</Button>}
    </div>
  )
}
