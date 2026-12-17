import { Check, Copy, Printer, Search, Sparkles, Table2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { CheatEntry, Pack } from '../../../../shared/pack'
import { copyText } from '../../lib/format'
import { useStored } from '../../lib/place'
import { navigate, paths } from '../../lib/router'
import { useStudyTimer } from '../../lib/useStudyTimer'
import { Button, EmptyState, Input, Kbd, MarkdownView, PageHeader } from '../../ui'
import { SQL_SECTIONS } from './SqlReference'
import { isTypingTarget } from './learn/util'
import { usePackCommands } from './learn/usePackCommands'
import './learn.css'

const norm = (s: string): string => s.toLowerCase()

function CopyButton({ text }: { text: string }): JSX.Element {
  const [done, setDone] = useState(false)
  return (
    <button
      type="button"
      className="ref-copy"
      aria-label="Copy example"
      title="Copy example"
      onClick={() => {
        void copyText(text).then((ok) => {
          if (!ok) return
          setDone(true)
          window.setTimeout(() => setDone(false), 1400)
        })
      }}
    >
      {done ? <Check size={13} /> : <Copy size={13} />}
    </button>
  )
}

export function Reference({ pack }: { pack: Pack }): JSX.Element {
  const m = pack.manifest
  const entries = pack.cheatsheet
  const [q, setQ] = useStored(`${m.id}/reference-q`, '')
  const [savedSection, setSection] = useStored<string | null>(`${m.id}/reference-section`, null)
  const extras = m.capabilities.includes('sql') ? SQL_SECTIONS : []
  const section = savedSection && (entries.some((e) => e.section === savedSection) || extras.some((x) => x.name === savedSection)) ? savedSection : null
  const search = useRef<HTMLInputElement>(null)
  useStudyTimer(m.id)
  usePackCommands(m.id, m.title)

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey && !isTypingTarget(e.target)) {
        e.preventDefault()
        search.current?.focus()
        search.current?.select()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const sections = useMemo(() => {
    const order: string[] = []
    for (const e of entries) if (!order.includes(e.section)) order.push(e.section)
    return order
  }, [entries])

  const filtered = useMemo(() => {
    const needle = norm(q.trim())
    return entries.filter((e) => (!section || e.section === section) && (!needle || norm(`${e.term} ${e.meaningMd} ${e.example ?? ''}`).includes(needle)))
  }, [entries, q, section])

  const groups = useMemo(() => {
    const map = new Map<string, CheatEntry[]>()
    for (const e of filtered) map.set(e.section, [...(map.get(e.section) ?? []), e])
    return [...map.entries()]
  }, [filtered])

  const needle = norm(q.trim())
  const shownExtras = extras.filter((x) => (!section || x.name === section) && (!needle || norm(`${x.name} ${x.words}`).includes(needle)))
  const extraSections = (after: boolean): JSX.Element[] =>
    shownExtras.filter((x) => !!x.after === after).map(({ name, Body }) => (
      <section key={name} className="ref-sec ref-drawn">
        <h2 className="ref-sec-h"><span>{name}</span></h2>
        <Body />
      </section>
    ))

  if (entries.length === 0 && extras.length === 0) {
    return (
      <div className="page">
        <EmptyState
          icon={<Table2 size={22} />}
          title="No reference entries yet"
          description="The reference sheet is a compact list of terms, what they mean and a short example. This pack does not have one."
          action={m.origin !== 'builtin' ? <><Button variant="primary" icon={<Sparkles size={15} />} onClick={() => navigate(paths.studio(m.id))}>Generate with AI</Button><Button onClick={() => navigate(paths.pack(m.id, 'edit'))}>Write entries by hand</Button></> : undefined}
        />
      </div>
    )
  }

  return (
    <div className="lc lc-ref">
      <div className="ref-wrap">
        <PageHeader className="ref-head" title="Reference" actions={<Button variant="ghost" icon={<Printer size={15} />} onClick={() => window.print()} className="ref-print-btn">Print / save as PDF</Button>} />

        <div className="ref-tools">
          <div className="ref-search">
            <Input ref={search} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter terms, meanings and examples" icon={<Search size={14} />} aria-label="Filter reference" suffix={q ? undefined : <Kbd keys="/" />} onKeyDown={(e) => { if (e.key === 'Escape') { setQ(''); (e.target as HTMLElement).blur() } }} />
          </div>
          <div className="ref-chips" role="group" aria-label="Sections">
            <button type="button" className={'ref-chip' + (section === null ? ' is-on' : '')} aria-pressed={section === null} onClick={() => setSection(null)}>All</button>
            {extras.map((x) => (
              <button key={x.name} type="button" className={'ref-chip' + (section === x.name ? ' is-on' : '')} aria-pressed={section === x.name} onClick={() => setSection(section === x.name ? null : x.name)}>{x.name}</button>
            ))}
            {sections.map((s) => (
              <button key={s} type="button" className={'ref-chip' + (section === s ? ' is-on' : '')} aria-pressed={section === s} onClick={() => setSection(section === s ? null : s)}>{s} <em>{entries.filter((e) => e.section === s).length}</em></button>
            ))}
          </div>
        </div>

        <p className="sr-only" aria-live="polite">{filtered.length} of {entries.length} entries</p>

        {extraSections(false)}
        {filtered.length === 0 && shownExtras.length === 0 ? (
          <EmptyState compact icon={<Search size={20} />} title="Nothing matches" description={`No entry contains "${q}"${section ? ` in ${section}` : ''}.`} action={<Button onClick={() => { setQ(''); setSection(null) }}>Clear filters</Button>} />
        ) : (
          groups.map(([name, list]) => (
            <section key={name} className="ref-sec">
              <h2 className="ref-sec-h"><span>{name}</span><em>{list.length}</em></h2>
              <div className="ref-rows">
                {list.map((e, i) => (
                  <div className="ref-row" key={`${e.term}-${i}`}>
                    <div className="ref-term">{e.term}</div>
                    <div className="ref-body">
                      <MarkdownView source={e.meaningMd} className="ref-md" />
                      {e.example && (
                        <div className="ref-ex"><code>{e.example}</code><CopyButton text={e.example} /></div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ))
        )}
        {extraSections(true)}
      </div>
    </div>
  )
}
