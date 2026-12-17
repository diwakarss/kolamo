import { ArrowLeft, ArrowRight, Check, ClipboardList, Clock, Database, ShieldAlert, ShieldCheck } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { Pack, PackLesson } from '../../../../../shared/pack'
import { LessonDiagram } from '../../../components/diagrams'
import { errMsg } from '../../../lib/format'
import { invalidatePack } from '../../../lib/study'
import { navigate, paths } from '../../../lib/router'
import { Badge, Button, Card, Checkbox, CodeBlock, Kbd, MarkdownView, SourceList, useToast } from '../../../ui'
import { Inline, isTypingTarget } from './util'

const DIFF_TONE = { basic: 'ok', intermediate: 'info', advanced: 'warn', expert: 'danger' } as const

export interface ReaderProps {
  pack: Pack
  lesson: PackLesson
  prev?: PackLesson
  next?: PackLesson
  isRead: boolean
  readKnown: boolean
  itemCount: number
  onSetRead: (read: boolean) => void
  onGo: (id: string) => void
  /** Called by the keyboard handler; ReaderProps handlers are kept in a ref by the parent. */
}

export function LessonReader({ pack, lesson, prev, next, isRead, readKnown, itemCount, onSetRead, onGo }: ReaderProps): JSX.Element {
  const m = pack.manifest
  const toast = useToast()
  const scroller = useRef<HTMLDivElement>(null)
  const content = useRef<HTMLDivElement>(null)
  const bar = useRef<HTMLDivElement>(null)
  const [busyVerify, setBusyVerify] = useState(false)
  const reachedEnd = useRef(false)
  const elapsed = useRef(0)
  const autoDone = useRef(false)
  const latest = useRef({ isRead, readKnown, onSetRead })
  latest.current = { isRead, readKnown, onSetRead }
  const moduleTitle = m.modules.find((x) => x.id === lesson.moduleId)?.title ?? ''
  const hasSql = m.capabilities.includes('sql')

  const measure = useCallback(() => {
    const el = scroller.current
    if (!el) return
    const max = el.scrollHeight - el.clientHeight
    const p = max <= 4 ? 1 : Math.min(1, el.scrollTop / max)
    // Written straight to the DOM: scrolling must not re-render the lesson.
    if (bar.current) {
      bar.current.style.setProperty('--p', String(p))
      bar.current.setAttribute('aria-valuenow', String(Math.round(p * 100)))
    }
    if (p >= 0.97) reachedEnd.current = true
  }, [])

  // New lesson: reset scroll, timers and the auto-mark state.
  useEffect(() => {
    scroller.current?.scrollTo({ top: 0 })
    reachedEnd.current = false
    elapsed.current = 0
    autoDone.current = false
    measure()
    const t = window.setTimeout(measure, 60)
    return () => window.clearTimeout(t)
  }, [lesson.id, measure])

  // Late layout changes (mermaid, fonts) alter the scroll height.
  useEffect(() => {
    if (!content.current || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(measure)
    ro.observe(content.current)
    return () => ro.disconnect()
  }, [lesson.id, measure])

  // Auto-mark: reached the end and at least 30% of the estimated time has passed with the tab visible.
  useEffect(() => {
    const need = Math.max(5, lesson.minutes * 60 * 0.3)
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') elapsed.current += 1
      const l = latest.current
      if (!autoDone.current && l.readKnown && !l.isRead && reachedEnd.current && elapsed.current >= need) {
        autoDone.current = true
        l.onSetRead(true)
        toast.info('Marked as read', lesson.title)
      }
    }, 1000)
    return () => window.clearInterval(id)
  }, [lesson.id, lesson.minutes, lesson.title, toast])

  // Keyboard: j/k and arrows move between lessons, m toggles read.
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.ctrlKey || e.metaKey || e.altKey || isTypingTarget(e.target) || document.querySelector('[role="dialog"]')) return
      const k = e.key
      if ((k === 'j' || k === 'ArrowRight') && next) { e.preventDefault(); onGo(next.id) }
      else if ((k === 'k' || k === 'ArrowLeft') && prev) { e.preventDefault(); onGo(prev.id) }
      else if (k === 'm' && readKnown) { e.preventDefault(); onSetRead(!isRead) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [next, prev, isRead, readKnown, onGo, onSetRead])

  const toggleVerified = async (v: boolean): Promise<void> => {
    setBusyVerify(true)
    try {
      await window.study.setLessonVerified(m.id, lesson.id, v)
      invalidatePack(m.id)
    } catch (e) {
      toast.error('Could not update the lesson', errMsg(e))
    } finally {
      setBusyVerify(false)
    }
  }
  const openInSandbox = (sql: string): void => {
    try {
      sessionStorage.setItem('sandbox:prefill', sql)
    } catch {
      /* the sandbox just opens empty */
    }
    navigate(paths.pack(m.id, 'sandbox'))
  }

  return (
    <div className="lc-reader" ref={scroller} onScroll={measure} tabIndex={-1}>
      <div className="lc-readbar" ref={bar} role="progressbar" aria-label="Reading progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={0}>
        <i />
      </div>
      <article className="lc-article" ref={content}>
        <p className="lc-crumb">{moduleTitle}</p>
        <h1 className="lc-h1">{lesson.title}</h1>
        <div className="lc-meta">
          <span className="lc-meta-i"><Clock size={13} /> {lesson.minutes} min</span>
          <Badge tone={DIFF_TONE[lesson.difficulty]}>{lesson.difficulty}</Badge>
          {lesson.verified ? <Badge tone="ok" icon={<ShieldCheck size={11} />}>Verified</Badge> : <Badge tone="warn" icon={<ShieldAlert size={11} />}>Unverified</Badge>}
          <span className="u-spacer" />
          <Checkbox checked={lesson.verified} disabled={busyVerify} onChange={(v) => void toggleVerified(v)} label="I've checked this" />
        </div>

        {lesson.keyPoints.length > 0 && (
          <aside className="lc-keys" aria-label="Key points">
            <div className="lc-keys-h">Key points</div>
            <ul>{lesson.keyPoints.map((k, i) => <li key={i}><Inline text={k} /></li>)}</ul>
          </aside>
        )}

        <div className="lc-body"><MarkdownView prose source={lesson.bodyMd} /></div>

        {lesson.legacyDiagram && (
          <div className="lc-diagram"><LessonDiagram kind={lesson.legacyDiagram as never} /></div>
        )}

        {lesson.sqlExamples && lesson.sqlExamples.length > 0 && (
          <section className="lc-examples">
            <h2 className="lc-h2">Examples</h2>
            {lesson.sqlExamples.map((ex, i) => (
              <div key={i} className="lc-example">
                <div className="lc-example-h">
                  <h3>{ex.title}</h3>
                  {hasSql && <Button size="sm" icon={<Database size={13} />} onClick={() => openInSandbox(ex.sql)}>Open in sandbox</Button>}
                </div>
                <CodeBlock code={ex.sql} language="sql" wrap />
                {ex.tsql && ex.tsql !== ex.sql && <CodeBlock code={ex.tsql} language="sql" title="SQL Server (T-SQL)" wrap />}
                {ex.note && <p className="lc-example-note">{ex.note}</p>}
              </div>
            ))}
          </section>
        )}

        <section className="lc-sources">
          <h2 className="lc-h2">Sources</h2>
          <SourceList sources={lesson.sources} />
        </section>

        <footer className="lc-foot">
          <Card padding="md" className="lc-foot-card">
            <div className="lc-foot-row">
              <div className="lc-foot-text">
                <b>{itemCount > 0 ? 'Now practise it' : 'No practice items linked yet'}</b>
                <span className="t-muted t-small">{itemCount > 0 ? `${itemCount} item${itemCount === 1 ? '' : 's'} test this lesson. Reading alone barely moves readiness.` : 'Items that belong to this lesson will appear here.'}</span>
              </div>
              <Button variant="primary" icon={<ClipboardList size={15} />} disabled={itemCount === 0} onClick={() => navigate(`${paths.pack(m.id, 'practise')}?lesson=${encodeURIComponent(lesson.id)}`)}>
                Practise this lesson{itemCount > 0 ? ` (${itemCount})` : ''}
              </Button>
            </div>
          </Card>
          <div className="lc-foot-nav">
            <Button variant="ghost" icon={<ArrowLeft size={15} />} disabled={!prev} onClick={() => prev && onGo(prev.id)} title={prev?.title}>Previous</Button>
            <Button variant={isRead ? 'secondary' : 'primary'} icon={<Check size={15} />} disabled={!readKnown} onClick={() => onSetRead(!isRead)}>{isRead ? 'Read. Mark unread' : 'Mark as read'}</Button>
            <Button variant="ghost" disabled={!next} onClick={() => next && onGo(next.id)} title={next?.title}>Next<ArrowRight size={15} /></Button>
          </div>
          <p className="lc-keyhint"><Kbd keys="K" /> / <Kbd keys="J" /> or <Kbd keys="←" /> <Kbd keys="→" /> change lesson · <Kbd keys="M" /> toggles read</p>
        </footer>
      </article>
    </div>
  )
}
