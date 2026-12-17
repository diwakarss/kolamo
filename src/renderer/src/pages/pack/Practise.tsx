import { AlertTriangle, ArrowLeft, ArrowRight, CheckCircle2, ChevronLeft, ChevronRight, CircleDashed, ClipboardList, Clock, ListChecks, Search, SlidersHorizontal, Sparkles, XCircle } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { GradeOutcome, ItemState, ItemType, Pack, PackItem } from '../../../../shared/pack'
import { ItemRunner } from '../../components/items/ItemRunner'
import { DIFF_LABEL, DIFF_ORDER, OPEN_TYPES, TYPE_LABEL, isDue, isQuickItem, itemStatus, itemTypeLabel, itemTypeShort, pct, scoreTone, type ItemStatus } from '../../components/items/itemMeta'
import { onActivatable, useKeys } from '../../components/items/shared'
import { clearSession, loadSession, newSession, saveSession, useScrollMemory, useStored } from '../../lib/place'
import { navigate, paths } from '../../lib/router'
import { useProgress } from '../../lib/study'
import { useStudyTimer } from '../../lib/useStudyTimer'
import { Button, EmptyState, IconButton, Input, Kbd, Select, Skeleton } from '../../ui'
import { DRILL_KEY, START_EVENT, START_KEY } from './practise/commands'
import { SessionRunner } from './practise/SessionRunner'
import './practise.css'

type StatusFilter = 'all' | ItemStatus | 'due'
type SortKey = 'pack' | 'weak' | 'due'
interface Filters { q: string; module: string; type: string; status: StatusFilter; difficulty: string; lesson: string }
const NO_FILTERS: Filters = { q: '', module: '', type: '', status: 'all', difficulty: '', lesson: '' }

const QUERY_FILTERS = ['module', 'type', 'status', 'difficulty', 'lesson'] as const
const filtersKey = (packId: string): string => `payirchi.ui.${packId}/practise-filters`

/** Filters in the address win and start clean ("Practise this lesson"); otherwise the ones used last time. */
function initialFilters(packId: string, query: Record<string, string>): Filters {
  const q = { get: (k: string): string | null => query[k] ?? null }
  let saved: Partial<Filters> = {}
  try {
    if (!QUERY_FILTERS.some((k) => query[k])) saved = JSON.parse(localStorage.getItem(filtersKey(packId)) ?? '{}') as Partial<Filters>
  } catch {
    /* ignore */
  }
  const status = (q.get('status') ?? saved.status ?? 'all') as StatusFilter
  return {
    q: saved.q ?? '',
    module: q.get('module') ?? saved.module ?? '',
    type: q.get('type') ?? saved.type ?? '',
    status: ['all', 'unseen', 'learning', 'mastered', 'failed', 'due'].includes(status) ? status : 'all',
    difficulty: q.get('difficulty') ?? saved.difficulty ?? '',
    lesson: q.get('lesson') ?? saved.lesson ?? ''
  }
}

const STATUS_LABEL: Record<StatusFilter, string> = { all: 'All', unseen: 'Unseen', learning: 'Learning', mastered: 'Mastered', failed: 'Failed', due: 'Due' }

function StatusMark({ status, due }: { status: ItemStatus; due: boolean }): JSX.Element {
  const label = status === 'unseen' ? 'Not attempted' : status === 'mastered' ? 'Mastered' : status === 'failed' ? 'Last attempt failed' : 'Learning'
  return (
    <span className={`pr-mark is-${status}`} role="img" aria-label={label + (due ? ', due for review' : '')} title={label + (due ? ', due for review' : '')}>
      {status === 'mastered' ? <CheckCircle2 size={16} /> : status === 'failed' ? <XCircle size={16} /> : status === 'learning' ? <CircleDashed size={16} /> : <span className="pr-mark-empty" />}
    </span>
  )
}

function shuffle<T>(a: T[]): T[] {
  const r = [...a]
  for (let i = r.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[r[i], r[j]] = [r[j], r[i]]
  }
  return r
}

/** Filter key of an item: its type, or `instrument:<id>` for instrument items so each tool can be filtered on its own. */
const typeKey = (it: PackItem): string => (it.type === 'instrument' ? `instrument:${it.instrument}` : it.type)

export function Practise({ pack, itemId: rawItemId, query = {} }: { pack: Pack; itemId?: string; query?: Record<string, string> }): JSX.Element {
  const packId = pack.manifest.id
  const itemId = rawItemId?.split('?')[0] || undefined
  useStudyTimer(packId)
  const progress = useProgress(packId)
  const [filters, setFilters] = useState<Filters>(() => initialFilters(packId, query))
  const [sort, setSort] = useStored<SortKey>(`${packId}/practise-sort`, 'pack')
  const [drill, setDrill] = useState<string[] | null>(null)
  const [showFilters, setShowFilters] = useState(false)
  // A quick set left halfway is still running when the learner comes back to the board.
  const hasQuery = QUERY_FILTERS.some((k) => query[k])
  const [session, setSession] = useState<{ ids: string[]; title: string } | null>(() => (itemId || hasQuery ? null : loadSession(packId, 'practise', (id) => pack.items.some((i) => i.id === id))))
  const [answered, setAnswered] = useState<Set<string>>(new Set())
  const [justAnswered, setJustAnswered] = useState<string | null>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const editable = pack.manifest.origin !== 'builtin'

  useEffect(() => {
    try {
      localStorage.setItem(filtersKey(packId), JSON.stringify(filters))
    } catch {
      /* ignore */
    }
  }, [packId, filters])

  // Drill list handed over by the interview report.
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(DRILL_KEY)
      if (raw) {
        sessionStorage.removeItem(DRILL_KEY)
        const ids = (JSON.parse(raw) as string[]).filter((id) => pack.items.some((i) => i.id === id))
        if (ids.length) {
          setDrill(ids)
          setFilters(NO_FILTERS)
          if (!itemId) navigate(paths.pack(packId, 'practise', pack.items.find((i) => ids.includes(i.id))?.id ?? ids[0]))
        }
      }
    } catch {
      /* ignore */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [packId])

  const states = progress.data?.items
  // Order and membership are computed from a snapshot that refreshes when the selection or filters change, so
  // answering an item does not reshuffle the list under the learner's feet. Marks and scores stay live.
  const filterSig = JSON.stringify([filters, sort, drill])
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const frozen = useMemo(() => states, [!!states, itemId, filterSig, pack.items])
  const now = useMemo(() => Date.now(), [frozen]) // eslint-disable-line react-hooks/exhaustive-deps

  const matches = useCallback(
    (it: PackItem, f: Filters, skip?: keyof Filters): boolean => {
      const st = frozen?.[it.id]
      if (drill && !drill.includes(it.id)) return false
      if (skip !== 'module' && f.module && it.moduleId !== f.module) return false
      if (skip !== 'type' && f.type && typeKey(it) !== f.type) return false
      if (skip !== 'difficulty' && f.difficulty && it.difficulty !== f.difficulty) return false
      if (skip !== 'lesson' && f.lesson && it.lessonId !== f.lesson) return false
      if (skip !== 'status' && f.status !== 'all') {
        if (f.status === 'due' ? !isDue(st, now) : itemStatus(st) !== f.status) return false
      }
      if (skip !== 'q' && f.q.trim()) {
        const q = f.q.trim().toLowerCase()
        if (!(it.title.toLowerCase().includes(q) || it.tags.some((t) => t.toLowerCase().includes(q)))) return false
      }
      return true
    },
    [frozen, drill, now]
  )

  const filtered = useMemo(() => {
    const idx = new Map(pack.items.map((it, i) => [it.id, i]))
    const list = pack.items.filter((it) => matches(it, filters))
    const bestOf = (it: PackItem): number | null => frozen?.[it.id]?.bestScore ?? null
    if (sort === 'weak') {
      list.sort((a, b) => {
        const x = bestOf(a)
        const y = bestOf(b)
        if (x === null && y === null) return (idx.get(a.id) ?? 0) - (idx.get(b.id) ?? 0)
        if (x === null) return 1
        if (y === null) return -1
        return x - y || DIFF_ORDER[b.difficulty] - DIFF_ORDER[a.difficulty]
      })
    } else if (sort === 'due') {
      const due = (it: PackItem): number => {
        const s = frozen?.[it.id]
        return s?.dueAt && s.attempts > 0 ? Date.parse(s.dueAt) : Infinity
      }
      list.sort((a, b) => due(a) - due(b) || (idx.get(a.id) ?? 0) - (idx.get(b.id) ?? 0))
    }
    return list
  }, [pack.items, matches, filters, sort, frozen])

  // Facet counts: every filter shows how many items it would give with the other filters applied.
  const counts = useMemo(() => {
    const c = {
      status: { all: 0, unseen: 0, learning: 0, mastered: 0, failed: 0, due: 0 } as Record<StatusFilter, number>,
      module: new Map<string, number>(),
      type: new Map<string, number>(),
      difficulty: new Map<string, number>(),
      lesson: new Map<string, number>()
    }
    for (const it of pack.items) {
      const st = frozen?.[it.id]
      if (matches(it, filters, 'status')) {
        c.status.all++
        c.status[itemStatus(st)]++
        if (isDue(st, now)) c.status.due++
      }
      if (matches(it, filters, 'module')) c.module.set(it.moduleId, (c.module.get(it.moduleId) ?? 0) + 1)
      if (matches(it, filters, 'type')) c.type.set(typeKey(it), (c.type.get(typeKey(it)) ?? 0) + 1)
      if (matches(it, filters, 'difficulty')) c.difficulty.set(it.difficulty, (c.difficulty.get(it.difficulty) ?? 0) + 1)
      if (it.lessonId && matches(it, filters, 'lesson')) c.lesson.set(it.lessonId, (c.lesson.get(it.lessonId) ?? 0) + 1)
    }
    return c
  }, [pack.items, matches, filters, frozen, now])

  const set = (patch: Partial<Filters>): void => setFilters((f) => ({ ...f, ...patch }))
  const filtersActive = JSON.stringify({ ...filters, q: filters.q.trim() }) !== JSON.stringify(NO_FILTERS) || !!drill
  const clearFilters = (): void => {
    setFilters(NO_FILTERS)
    setDrill(null)
  }

  const open = useCallback((id: string): void => {
    clearSession(packId, 'practise')
    setSession(null)
    navigate(paths.pack(packId, 'practise', id))
  }, [packId])
  const item = itemId ? pack.items.find((i) => i.id === itemId) : undefined
  const pos = item ? filtered.findIndex((i) => i.id === item.id) : -1
  const go = (delta: number): void => {
    if (!filtered.length) return
    const next = pos < 0 ? (delta > 0 ? 0 : filtered.length - 1) : Math.min(filtered.length - 1, Math.max(0, pos + delta))
    open(filtered[next].id)
  }
  const nextUnanswered = (): void => {
    const start = pos < 0 ? 0 : pos + 1
    const cand = [...filtered.slice(start), ...filtered.slice(0, Math.max(0, start))].find((i) => i.id !== item?.id && !answered.has(i.id) && itemStatus(states?.[i.id]) === 'unseen')
    if (cand) open(cand.id)
    else go(1)
  }
  useEffect(() => setJustAnswered(null), [itemId])
  useScrollMemory(listRef, progress.data && filtered.length ? `${packId}/practise-list` : null)
  // Keep the open item visible in the list.
  useEffect(() => {
    listRef.current?.querySelector('.pr-row.is-active')?.scrollIntoView({ block: 'nearest' })
  }, [itemId, filtered.length])

  // ───── quick sets ─────
  const pools = useMemo(() => {
    const ok = (it: PackItem, accept: (i: PackItem) => boolean): boolean => accept(it)
    const weakFirst = (a: PackItem, b: PackItem): number => (states?.[a.id]?.bestScore ?? -1) - (states?.[b.id]?.bestScore ?? -1)
    const prioritise = (accept: (i: PackItem) => boolean, n: number): string[] => {
      const pool = pack.items.filter((it) => ok(it, accept))
      const unseen = shuffle(pool.filter((it) => itemStatus(states?.[it.id]) === 'unseen'))
      const weak = pool.filter((it) => itemStatus(states?.[it.id]) !== 'unseen' && itemStatus(states?.[it.id]) !== 'mastered').sort(weakFirst)
      const rest = shuffle(pool.filter((it) => itemStatus(states?.[it.id]) === 'mastered'))
      // interleave: weak first, then unseen, then mastered
      return [...weak, ...unseen, ...rest].slice(0, n).map((i) => i.id)
    }
    return {
      quick: () => prioritise(isQuickItem, 10),
      weak: () => {
        const attempted = pack.items.filter((it) => (states?.[it.id]?.attempts ?? 0) > 0 && (states?.[it.id]?.bestScore ?? 1) < 0.9).sort(weakFirst)
        return attempted.slice(0, 10).map((i) => i.id)
      },
      open: () => prioritise((i) => OPEN_TYPES.includes(i.type), 5)
    }
  }, [pack.items, states])
  const available = {
    quick: pack.items.filter(isQuickItem).length,
    weak: pack.items.filter((it) => (states?.[it.id]?.attempts ?? 0) > 0 && (states?.[it.id]?.bestScore ?? 1) < 0.9).length,
    open: pack.items.filter((i) => OPEN_TYPES.includes(i.type)).length
  }
  const start = useCallback(
    (kind: 'quick' | 'weak' | 'open'): void => {
      const ids = pools[kind]()
      if (!ids.length) return
      const title = kind === 'quick' ? `${ids.length} quick questions` : kind === 'weak' ? 'Weak spots' : 'Open answers'
      saveSession(packId, 'practise', newSession(ids, title))
      setSession({ ids, title })
      if (itemId || hasQuery) navigate(paths.pack(packId, 'practise'))
    },
    [pools, itemId, hasQuery, packId]
  )
  // One-shot start requests from the palette.
  const startRef = useRef(start)
  startRef.current = start
  useEffect(() => {
    const check = (): void => {
      let k: string | null = null
      try {
        k = sessionStorage.getItem(START_KEY)
        if (k && progress.data) sessionStorage.removeItem(START_KEY)
        else k = null
      } catch {
        /* ignore */
      }
      if (k === 'quick' || k === 'weak' || k === 'open') startRef.current(k)
    }
    check()
    window.addEventListener(START_EVENT, check)
    return () => window.removeEventListener(START_EVENT, check)
  }, [progress.data])

  const onAnswered = useCallback((id: string, _o?: GradeOutcome): void => setAnswered((s) => new Set(s).add(id)), [])
  const onDone = useCallback((o: GradeOutcome): void => {
    onAnswered(o.itemId)
    setJustAnswered(o.itemId)
  }, [onAnswered])

  // Keyboard: Enter after answering moves on.
  useKeys((e) => {
    if (e.key === 'Enter' && justAnswered && item && justAnswered === item.id && !onActivatable(e)) {
      go(1)
      return true
    }
  }, !session)

  // ───── render ─────
  if (pack.items.length === 0) {
    return (
      <div className="page-wide">
        <EmptyState
          icon={<ClipboardList size={22} />}
          title="This pack has no practice items yet"
          description={editable ? 'Practice items are flash cards, multiple choice, sequences, open questions and diagnoses. Let the AI write some for the lessons you have, or add your own in the editor.' : 'This built-in pack has no practice items.'}
          action={
            editable ? (
              <>
                <Button variant="primary" icon={<Sparkles size={15} />} onClick={() => navigate(paths.studio(packId))}>Generate practice with AI</Button>
                <Button variant="secondary" onClick={() => navigate(paths.pack(packId, 'edit', 'items'))}>Add items by hand</Button>
              </>
            ) : undefined
          }
        />
      </div>
    )
  }
  if (progress.error) {
    return (
      <div className="page-wide">
        <EmptyState tone="error" icon={<AlertTriangle size={22} />} title="Could not load your progress" description={progress.error} action={<Button onClick={progress.reload}>Try again</Button>} />
      </div>
    )
  }

  const total = pack.items.length
  const loading = progress.loading && !progress.data
  const inPane = !!session || !!itemId
  const moduleOptions = [{ value: '', label: 'All modules' }, ...pack.manifest.modules.map((m) => ({ value: m.id, label: `${m.title} (${counts.module.get(m.id) ?? 0})` }))]
  const instrumentKinds = [...new Set(pack.items.filter((i) => i.type === 'instrument').map((i) => typeKey(i)))]
  const typeOptions = [
    { value: '', label: 'All types' },
    ...(Object.keys(TYPE_LABEL) as ItemType[]).filter((t) => t !== 'instrument' && pack.items.some((i) => i.type === t)).map((t) => ({ value: t, label: `${TYPE_LABEL[t]} (${counts.type.get(t) ?? 0})` })),
    ...instrumentKinds.map((k) => ({ value: k, label: `${itemTypeLabel(pack.items.find((i) => typeKey(i) === k) as PackItem, pack)} (${counts.type.get(k) ?? 0})` }))
  ]
  const diffOptions = [{ value: '', label: 'Any difficulty' }, ...(Object.keys(DIFF_LABEL) as (keyof typeof DIFF_LABEL)[]).filter((d) => pack.items.some((i) => i.difficulty === d)).map((d) => ({ value: d, label: `${DIFF_LABEL[d]} (${counts.difficulty.get(d) ?? 0})` }))]
  const lessonsWithItems = pack.lessons.filter((l) => pack.items.some((i) => i.lessonId === l.id))
  const lessonOptions = [{ value: '', label: 'All lessons' }, ...lessonsWithItems.map((l) => ({ value: l.id, label: `${l.title} (${counts.lesson.get(l.id) ?? 0})` }))]
  const attempted = states ? Object.values(states).filter((s) => s.attempts > 0).length : 0
  const activeLabels = [
    filters.status !== 'all' && STATUS_LABEL[filters.status],
    filters.lesson && pack.lessons.find((l) => l.id === filters.lesson)?.title,
    filters.module && pack.manifest.modules.find((m) => m.id === filters.module)?.title,
    filters.type && typeOptions.find((o) => o.value === filters.type)?.label.replace(/ \(\d+\)$/, ''),
    filters.difficulty && DIFF_LABEL[filters.difficulty as keyof typeof DIFF_LABEL]
  ].filter(Boolean) as string[]
  const nFilters = activeLabels.length

  return (
    <div className={'pr-board' + (inPane ? ' has-pane' : '')}>
      <div className="pr-split">
        <aside className="pr-list-pane" aria-label="Items">
          <div className="pr-list-head" role="search">
            <div className="u-row">
              <Input className="pr-search" icon={<Search size={14} />} placeholder={`Search ${total} items`} aria-label="Search items" value={filters.q} onChange={(e) => set({ q: e.target.value })} />
              <IconButton icon={<SlidersHorizontal size={16} />} label="Filter and sort" active={showFilters || nFilters > 0} aria-expanded={showFilters} onClick={() => setShowFilters((v) => !v)} />
            </div>
            <div className="pr-filters" hidden={!showFilters}>
              <Select size="sm" aria-label="Status" value={filters.status} onChange={(e) => set({ status: e.target.value as StatusFilter })} options={(Object.keys(STATUS_LABEL) as StatusFilter[]).map((v) => ({ value: v, label: v === 'all' ? 'Any status' : `${STATUS_LABEL[v]} (${counts.status[v]})` }))} />
              <Select size="sm" aria-label="Module" value={filters.module} onChange={(e) => set({ module: e.target.value })} options={moduleOptions} />
              {lessonsWithItems.length > 0 && <Select size="sm" aria-label="Lesson" value={filters.lesson} onChange={(e) => set({ lesson: e.target.value })} options={lessonOptions} />}
              <Select size="sm" aria-label="Type" value={filters.type} onChange={(e) => set({ type: e.target.value })} options={typeOptions} />
              <Select size="sm" aria-label="Difficulty" value={filters.difficulty} onChange={(e) => set({ difficulty: e.target.value })} options={diffOptions} />
              <Select size="sm" aria-label="Sort" value={sort} onChange={(e) => setSort(e.target.value as SortKey)} options={[{ value: 'pack', label: 'In pack order' }, { value: 'weak', label: 'Weakest first' }, { value: 'due', label: 'Due first' }]} />
            </div>
            {filtersActive && (
              <p className="pr-active">
                <span>{[drill && 'From your interview', ...activeLabels].filter(Boolean).join(', ') || 'Search'}: {filtered.length} of {total}</span>
                <button type="button" onClick={clearFilters}>Clear</button>
              </p>
            )}
          </div>
          {loading ? (
            <div className="pr-list-skel">{Array.from({ length: 9 }, (_, i) => <Skeleton key={i} height={34} radius={8} />)}</div>
          ) : filtered.length === 0 ? (
            <EmptyState compact icon={<ListChecks size={20} />} title="No items match" description="Loosen a filter or search for something else." action={<Button size="sm" onClick={clearFilters}>Clear filters</Button>} />
          ) : (
            <ul
              className="pr-list"
              ref={listRef}
              onKeyDown={(e) => {
                if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
                const btns = [...(listRef.current?.querySelectorAll<HTMLButtonElement>('button.pr-row') ?? [])]
                const i = btns.indexOf(document.activeElement as HTMLButtonElement)
                if (i < 0) return
                e.preventDefault()
                btns[Math.min(btns.length - 1, Math.max(0, i + (e.key === 'ArrowDown' ? 1 : -1)))]?.focus()
              }}
            >
              {filtered.map((it) => {
                const st: ItemState | undefined = states?.[it.id]
                const status = itemStatus(st)
                const due = isDue(st)
                return (
                  <li key={it.id}>
                    <button type="button" className={'pr-row' + (it.id === itemId && !session ? ' is-active' : '')} aria-current={it.id === itemId ? 'true' : undefined} onClick={() => open(it.id)}>
                      <StatusMark status={status} due={due} />
                      <span className="pr-row-title" title={it.title}>{it.title}</span>
                      {due && <span className="pr-due" title="Due for review"><Clock size={12} /></span>}
                      {st?.bestScore != null
                        ? <span className={`pr-row-score is-${scoreTone(st.bestScore)}`} title="Best score">{pct(st.bestScore)}</span>
                        : <span className="pr-row-type" title={itemTypeLabel(it, pack)}>{itemTypeShort(it, pack)}</span>}
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </aside>

        <section className="pr-pane" aria-label="Practice">
          {session ? (
            <SessionRunner key={session.ids.join()} pack={pack} ids={session.ids} title={session.title} onExit={() => { clearSession(packId, 'practise'); setSession(null) }} exitLabel="Back to all items" slot="practise" onAnswered={onAnswered} />
          ) : item ? (
            <>
              <div className="pr-pane-nav">
                <Button size="sm" variant="ghost" className="pr-back" icon={<ArrowLeft size={14} />} onClick={() => navigate(paths.pack(packId, 'practise'))}>All items</Button>
                <span className="u-spacer" />
                <Button size="sm" variant="ghost" onClick={nextUnanswered}>Next unanswered</Button>
                <IconButton icon={<ChevronLeft size={17} />} label="Previous item" disabled={!filtered.length || pos === 0} onClick={() => go(-1)} />
                <span className="pr-pos">{pos >= 0 ? `${pos + 1} of ${filtered.length}` : 'Not in this filter'}</span>
                <IconButton icon={<ChevronRight size={17} />} label="Next item" disabled={!filtered.length || pos === filtered.length - 1} onClick={() => go(1)} />
              </div>
              <div className="pr-pane-scroll">
                <ItemRunner pack={pack} item={item} onDone={onDone} />
              </div>
              {justAnswered === item.id && (
                <div className="pr-nextbar" role="region" aria-label="Next item">
                  <span className="u-spacer" />
                  <Button variant="primary" icon={<ArrowRight size={15} />} disabled={pos === filtered.length - 1} onClick={() => go(1)}>Next <Kbd>Enter</Kbd></Button>
                </div>
              )}
            </>
          ) : itemId ? (
            <EmptyState icon={<AlertTriangle size={22} />} tone="error" title="That item is not in this pack" description="It may have been renamed or removed." action={<Button onClick={() => navigate(paths.pack(packId, 'practise'))}>Back to the board</Button>} />
          ) : (
            <div className="pr-front">
              <h1 className="t-title">Practise</h1>
              <p className="t-muted">{attempted === 0 ? 'Pick an item from the list, or start a short set.' : `You have tried ${attempted} of ${total} items.`}</p>
              <div className="pr-sets">
                <button type="button" disabled={!filtered.length || loading} onClick={nextUnanswered}><b>Next unanswered</b><span>Carry on through the list</span></button>
                <button type="button" disabled={!available.quick || loading} onClick={() => start('quick')}><b>10 quick questions</b><span>Marked automatically, new and weak items first</span></button>
                <button type="button" disabled={!available.weak || loading} onClick={() => start('weak')}><b>Weak spots</b><span>{available.weak ? 'The items you scored lowest on' : 'Answer a few items and your lowest scores collect here'}</span></button>
                <button type="button" disabled={!available.open || loading} onClick={() => start('open')}><b>Open answers</b><span>Five questions to explain in your own words</span></button>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
