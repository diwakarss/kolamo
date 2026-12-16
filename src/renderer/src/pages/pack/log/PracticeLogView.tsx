// The pack's practice log: everything the learner has recorded (procedure runs and practice-log entries), newest first,
// as a timeline with photos, a score trend, a before/after comparison and delete. Private: it never leaves this computer.
import { ArrowRight, Camera, ChefHat, Columns2, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Pack, PracticeEntry } from '../../../../../shared/pack'
import { groupByMonth, scoreTrend } from '../../../../../shared/practiceLog'
import '../../../instruments/practice-log/practiceLog.css'
import { errMsg } from '../../../lib/format'
import { link, paths } from '../../../lib/router'
import { Badge, Button, EmptyState, IconButton, MarkdownView, Modal, Select, Skeleton, useToast } from '../../../ui'

const cache = new Map<string, string | null>()
function usePhoto(packId: string, id: string | undefined): string | null {
  const key = `${packId}/${id}`
  const [url, setUrl] = useState<string | null>(id ? cache.get(key) ?? null : null)
  useEffect(() => {
    if (!id) return
    if (cache.has(key)) { setUrl(cache.get(key) ?? null); return }
    let alive = true
    window.study.getPracticePhoto(packId, id).then((u) => { cache.set(key, u); if (alive) setUrl(u) }, () => undefined)
    return () => { alive = false }
  }, [key, packId, id])
  return url
}

function Photo({ packId, id, alt, className }: { packId: string; id: string; alt: string; className?: string }): JSX.Element {
  const url = usePhoto(packId, id)
  return url ? <img className={className} src={url} alt={alt} loading="lazy" /> : <span className={className} style={{ background: 'var(--surface-2)', display: 'block', width: '100%', height: '100%' }} aria-hidden />
}

const fmtDay = (iso: string): string => new Date(iso).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
const fmtTime = (iso: string): string => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
const pct = (s: number | null): string => (s === null ? 'Not scored' : `${Math.round(s * 100)}%`)
const tone = (s: number | null): 'ok' | 'warn' | 'danger' | 'neutral' => (s === null ? 'neutral' : s >= 0.7 ? 'ok' : s >= 0.4 ? 'warn' : 'danger')

/** Score over time. Dots are buttons: pressing one opens the entry. */
function TrendChart({ entries, onOpen }: { entries: PracticeEntry[]; onOpen(e: PracticeEntry): void }): JSX.Element | null {
  const pts = entries.filter((e) => e.score !== null).sort((a, b) => (a.at < b.at ? -1 : 1))
  if (pts.length < 2) return null
  const W = 520, H = 150, L = 30, R = 10, T = 10, B = 24
  const t0 = Date.parse(pts[0].at), t1 = Date.parse(pts[pts.length - 1].at)
  const x = (i: number): number => (t1 === t0 ? L + ((W - L - R) * i) / (pts.length - 1) : L + ((W - L - R) * (Date.parse(pts[i].at) - t0)) / (t1 - t0))
  const y = (s: number): number => T + (H - T - B) * (1 - s)
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.score as number).toFixed(1)}`).join(' ')
  const short = (iso: string): string => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Score over time, from ${pct(pts[0].score)} to ${pct(pts[pts.length - 1].score)} across ${pts.length} entries`}>
      {[0, 0.5, 1].map((g) => (<g key={g}><line className={g === 0 ? 'pv-axis' : 'pv-grid'} x1={L} x2={W - R} y1={y(g)} y2={y(g)} /><text x={L - 6} y={y(g) + 3} textAnchor="end">{g * 100}%</text></g>))}
      <path className="pv-line" d={d} />
      {pts.map((p, i) => (
        <circle key={p.id} className="pv-dot" r={5} cx={x(i)} cy={y(p.score as number)} tabIndex={0} role="button" aria-label={`${fmtDay(p.at)}, ${pct(p.score)}. Open entry`} onClick={() => onOpen(p)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen(p) } }}><title>{`${fmtDay(p.at)}: ${pct(p.score)}`}</title></circle>
      ))}
      <text x={L} y={H - 6}>{short(pts[0].at)}</text>
      <text x={W - R} y={H - 6} textAnchor="end">{short(pts[pts.length - 1].at)}</text>
    </svg>
  )
}

export function PracticeLogView({ pack }: { pack: Pack }): JSX.Element {
  const packId = pack.manifest.id
  const toast = useToast()
  const [entries, setEntries] = useState<PracticeEntry[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [filter, setFilter] = useState('')
  const [picked, setPicked] = useState<string[]>([])
  const [open, setOpen] = useState<PracticeEntry | null>(null)
  const [comparing, setComparing] = useState(false)
  const [deleting, setDeleting] = useState<PracticeEntry | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(() => {
    window.study.listPracticeLog(packId).then((r) => { setEntries(r); setError(null) }, (e) => setError(errMsg(e)))
  }, [packId])
  useEffect(() => { setEntries(null); load() }, [load])

  const itemOf = useMemo(() => new Map(pack.items.map((i) => [i.id, i])), [pack.items])
  const title = (e: PracticeEntry): string => itemOf.get(e.itemId)?.title ?? 'A removed item'
  const isRun = (e: PracticeEntry): boolean => { const it = itemOf.get(e.itemId); return !!it && it.type === 'instrument' && it.instrument === 'procedure' }
  const logItems = useMemo(() => pack.items.filter((i) => i.type === 'instrument' && (i.instrument === 'practice-log' || i.instrument === 'procedure')), [pack.items])
  const shown = useMemo(() => (entries ?? []).filter((e) => !filter || e.itemId === filter), [entries, filter])
  const groups = useMemo(() => groupByMonth(shown), [shown])
  const trend = useMemo(() => scoreTrend(shown), [shown])
  const withPhotos = shown.filter((e) => e.photoIds.length > 0).length
  const recent = shown.filter((e) => e.score !== null).slice(0, 5)
  const avg = recent.length ? recent.reduce((a, e) => a + (e.score as number), 0) / recent.length : null

  const togglePick = (id: string): void => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length >= 2 ? [p[1], id] : [...p, id]))
  const pair = useMemo(() => (picked.length === 2 && entries ? picked.map((id) => entries.find((e) => e.id === id)).filter((e): e is PracticeEntry => !!e).sort((a, b) => (a.at < b.at ? -1 : 1)) : []), [picked, entries])

  const remove = async (): Promise<void> => {
    if (!deleting) return
    setBusy(true)
    try {
      const r = await window.study.deletePracticeEntry(packId, deleting.id)
      setPicked((p) => p.filter((x) => x !== deleting.id))
      setDeleting(null)
      setOpen(null)
      load()
      toast.success('Entry deleted', r.removedPhotos ? `${r.removedPhotos} photo${r.removedPhotos === 1 ? '' : 's'} deleted from this computer.` : undefined)
    } catch (e) {
      toast.error('Could not delete it', errMsg(e))
    } finally {
      setBusy(false)
    }
  }

  if (error) return <EmptyState tone="error" title="Could not load your practice log" description={error} action={<Button onClick={load}>Try again</Button>} />
  if (entries === null) return <div className="u-stack-lg"><Skeleton height={150} radius={12} /><Skeleton height={110} radius={12} /></div>
  if (entries.length === 0) {
    const first = logItems[0]
    return (
      <EmptyState
        icon={<Camera size={22} />}
        title="Nothing in your practice log yet"
        description="Every procedure you finish and every practice-log entry you submit appears here, with its photos, so you can see your work improve."
        action={first ? <a className="ui-btn ui-btn-primary ui-btn-md" href={link(paths.pack(packId, 'practise', first.id))}>Start with "{first.title}" <ArrowRight size={15} /></a> : undefined}
      />
    )
  }

  return (
    <div className="pv" data-testid="practice-log">
      <div className="pv-summary">
        <div className="pv-card pv-trend">
          <h4>Score over time</h4>
          {entries.filter((e) => e.score !== null).length >= 2 ? <TrendChart entries={shown} onOpen={setOpen} /> : <p className="pv-trend-note">Your score trend appears here after two scored entries.</p>}
          {trend && <p className="pv-trend-note">{trend.direction === 'up' ? 'Your scores are trending up.' : trend.direction === 'down' ? 'Your recent scores are lower than your earlier ones: look at the feedback on the latest entries.' : 'Your scores are steady.'}</p>}
        </div>
        <div className="pv-card pv-stats">
          <div className="pv-stat"><b>{shown.length}</b><span>entr{shown.length === 1 ? 'y' : 'ies'}{withPhotos ? `, ${withPhotos} with photos` : ''}</span></div>
          <div className="pv-stat"><b>{avg === null ? 'None yet' : pct(avg)}</b><span>average of your last {recent.length || 'few'}</span></div>
        </div>
      </div>

      <div className="pv-toolbar">
        {logItems.length > 1 && (
          <Select aria-label="Show entries for" value={filter} onChange={(e) => setFilter(e.target.value)} options={[{ value: '', label: 'All entries' }, ...logItems.map((i) => ({ value: i.id, label: i.title }))]} style={{ maxWidth: 320 }} />
        )}
        <span className="u-spacer" />
        <span className="t-small t-muted">{picked.length === 0 ? 'Pick two entries to compare them side by side.' : picked.length === 1 ? 'Pick one more to compare.' : ''}</span>
        <Button variant="primary" icon={<Columns2 size={15} />} disabled={pair.length !== 2} onClick={() => setComparing(true)}>Compare</Button>
      </div>

      {groups.map((g) => (
        <section key={g.key} aria-label={g.label}>
          <h3 className="pv-month">{g.label}</h3>
          <ul className="pv-timeline">
            {g.entries.map((e) => (
              <li key={e.id} className={`pv-entry${picked.includes(e.id) ? ' is-picked' : ''}`}>
                <article className="pv-card" aria-label={`${title(e)}, ${fmtDay(e.at)}`}>
                  <div className={`pv-photos is-n${Math.min(3, e.photoIds.length)}`}>
                    {e.photoIds.slice(0, 3).map((id, i) => (
                      <button key={id} type="button" className="pv-photo" aria-label={`Open ${title(e)}, photo ${i + 1}`} onClick={() => setOpen(e)}><Photo packId={packId} id={id} alt={`${title(e)}, photo ${i + 1}`} /></button>
                    ))}
                  </div>
                  <div className="pv-entry-main">
                    <div className="pv-entry-top">
                      {isRun(e) ? <ChefHat size={14} aria-label="Procedure run" /> : <Camera size={14} aria-label="Practice entry" />}
                      <span className="pv-entry-title">{title(e)}</span>
                      <span className="pv-entry-date">{fmtDay(e.at)}, {fmtTime(e.at)}</span>
                    </div>
                    {e.notes.trim() && <p className="pv-entry-notes">{e.notes}</p>}
                    {e.photoIds.length > 3 && <span className="pv-more">+{e.photoIds.length - 3} more photo{e.photoIds.length - 3 === 1 ? '' : 's'}</span>}
                  </div>
                  <div className="pv-entry-tools">
                    <Badge tone={tone(e.score)} className="pv-score">{pct(e.score)}</Badge>
                    <div className="pv-actions">
                      <Button size="sm" variant="ghost" onClick={() => setOpen(e)}>Open</Button>
                      <Button size="sm" variant={picked.includes(e.id) ? 'secondary' : 'ghost'} aria-pressed={picked.includes(e.id)} onClick={() => togglePick(e.id)}>{picked.includes(e.id) ? 'Picked' : 'Compare'}</Button>
                      <IconButton size="sm" icon={<Trash2 size={14} />} label={`Delete ${title(e)}, ${fmtDay(e.at)}`} onClick={() => setDeleting(e)} />
                    </div>
                  </div>
                </article>
              </li>
            ))}
          </ul>
        </section>
      ))}

      <Modal open={!!open} onClose={() => setOpen(null)} title={open ? title(open) : ''} description={open ? `${fmtDay(open.at)}, ${fmtTime(open.at)} · ${pct(open.score)}` : undefined} size="lg"
        footer={open ? <><Button variant="danger" icon={<Trash2 size={14} />} onClick={() => setDeleting(open)}>Delete entry</Button><Button onClick={() => setOpen(null)}>Close</Button></> : undefined}>
        {open && (
          <div className="u-stack">
            {open.photoIds.length > 0 && <div className="pv-detail-photos">{open.photoIds.map((id, i) => <Photo key={id} packId={packId} id={id} alt={`Photo ${i + 1}`} />)}</div>}
            {open.notes.trim() && <div><div className="t-eyebrow">Your notes</div><p className="pl-res-note">{open.notes}</p></div>}
            {open.feedbackMd.trim() && <div><div className="t-eyebrow">Feedback</div><MarkdownView source={open.feedbackMd} /></div>}
          </div>
        )}
      </Modal>

      <Modal open={comparing && pair.length === 2} onClose={() => setComparing(false)} title="Before and after" size="lg" footer={<Button onClick={() => setComparing(false)}>Close</Button>}>
        {pair.length === 2 && (
          <div className="pv-compare">
            {pair.map((e, k) => (
              <div key={e.id} className="pv-cmp-col" aria-label={k === 0 ? 'Before' : 'After'}>
                <h5>{k === 0 ? 'Before' : 'After'} <span>· {fmtDay(e.at)} · {pct(e.score)}</span></h5>
                {e.photoIds[0] ? <Photo packId={packId} id={e.photoIds[0]} alt={`${k === 0 ? 'Before' : 'After'}: ${title(e)}`} className="pv-cmp-photo" /> : <div className="pv-cmp-empty">No photo</div>}
                <div className="t-small"><b>{title(e)}</b></div>
                {e.notes.trim() && <p className="pl-res-note">{e.notes}</p>}
              </div>
            ))}
          </div>
        )}
      </Modal>

      <Modal open={!!deleting} onClose={() => !busy && setDeleting(null)} title="Delete this entry?" size="sm"
        footer={<><Button variant="ghost" disabled={busy} onClick={() => setDeleting(null)}>Keep it</Button><Button variant="danger" loading={busy} onClick={() => void remove()}>Delete entry and photos</Button></>}>
        <p style={{ margin: 0 }}>{deleting ? `"${title(deleting)}" from ${fmtDay(deleting.at)}` : ''} and its {deleting && deleting.photoIds.length ? `${deleting.photoIds.length} photo${deleting.photoIds.length === 1 ? '' : 's'}` : 'photos'} will be removed from this computer. This cannot be undone. Your progress on the item is not affected.</p>
      </Modal>
    </div>
  )
}
