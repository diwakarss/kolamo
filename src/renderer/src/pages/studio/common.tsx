import { AlertTriangle, ArrowRight, CheckCircle2, Circle, Loader2, Minus, Plus, Settings as SettingsIcon, Sparkles, XCircle } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import type { Depth, ItemType, KnowledgeItemType, PackBrief, PackGoal, StudioJob, StudioStep } from '../../../../shared/pack'
import { PackIcon } from '../../lib/icons'
import { navigate, paths } from '../../lib/router'
import { Badge, Bar, Button, Card, EmptyState, Ring, Tag, cx } from '../../ui'
import './studio.css'

// ───────── constants ─────────
export type GenItemType = KnowledgeItemType
export const ITEM_TYPES: { type: GenItemType; label: string; plural: string; hint: string }[] = [
  { type: 'recall', label: 'Flash card', plural: 'Flash cards', hint: 'Reveal the answer, rate yourself' },
  { type: 'mcq', label: 'Multiple choice', plural: 'Multiple choice', hint: 'Pick the right choice, graded instantly' },
  { type: 'explain', label: 'Explain aloud', plural: 'Explain aloud', hint: 'Open question, graded against a rubric' },
  { type: 'diagnose', label: 'Diagnose', plural: 'Diagnose', hint: 'Read a log or error, say what is wrong' },
  { type: 'sequence', label: 'Order the steps', plural: 'Order the steps', hint: 'Put shuffled steps in order' }
]
export const typeLabel = (t: ItemType): string => (t === 'sql' ? 'SQL' : ITEM_TYPES.find((x) => x.type === t)?.label ?? t)

export const ICON_CHOICES = [
  'BookOpen', 'Database', 'Cpu', 'Server', 'Cloud', 'Code', 'Terminal', 'GitBranch', 'Shield', 'Network', 'Wrench', 'Bug',
  'Brain', 'Bot', 'Calculator', 'Receipt', 'Landmark', 'Briefcase', 'GraduationCap', 'Globe', 'Layers', 'Rocket', 'Scale', 'Lightbulb'
]
export const ACCENTS = ['#4f46e5', '#2563eb', '#0d9488', '#16a34a', '#d97706', '#e11d48', '#7c3aed', '#475569']

export const GOALS: { value: PackGoal; label: string; blurb: string; effect: string }[] = [
  { value: 'interview', label: 'Interview', blurb: 'You have an interview coming up.', effect: 'More spoken-answer and "tell me about a time" questions, plus realistic troubleshooting cases.' },
  { value: 'skill', label: 'Skill', blurb: 'You want to be able to do the thing.', effect: 'More diagnose and ordering exercises: read a failure, work out the cause.' },
  { value: 'exam', label: 'Exam', blurb: 'You are working through a syllabus.', effect: 'Broader coverage with more flash cards and multiple choice for recall under pressure.' },
  { value: 'general', label: 'General', blurb: 'You are curious and want to understand.', effect: 'A balanced mix of reading, short quizzes and a few open questions.' }
]

export const DEPTHS: { value: Depth; label: string; lessons: number; items: number; study: string; write: string; hours: number }[] = [
  { value: 'quick', label: 'Quick', lessons: 8, items: 40, study: '2 h', write: '', hours: 2 },
  { value: 'standard', label: 'Standard', lessons: 24, items: 150, study: '8 h', write: '', hours: 8 },
  { value: 'deep', label: 'Deep', lessons: 45, items: 300, study: '20 h', write: '', hours: 20 }
]

/** One call through the Claude Code CLI takes roughly 40 to 90 seconds. */
export const SECONDS_PER_CALL = { low: 40, high: 90 }
const LESSONS_PER_CALL = 4 // keep in step with MAX_LESSONS_PER_CALL in src/main/studio/prompts.ts
const ITEMS_PER_CALL = 15 // and MAX_ITEMS_PER_CALL

/** AI calls to write a pack: per module ceil(lessons/4) + ceil(items/15) + 1 (reference sheet); +1 for the outline. */
export function estimateCalls(modules: { lessons: number; items: number }[], includeOutline = false): number {
  return (includeOutline ? 1 : 0) + modules.reduce((a, m) => a + Math.ceil(m.lessons / LESSONS_PER_CALL) + Math.ceil(m.items / ITEMS_PER_CALL) + 1, 0)
}

export interface TimeEstimate { calls: number; lowMin: number; highMin: number; label: string }
export function estimateTime(calls: number): TimeEstimate {
  const lowMin = Math.max(1, Math.round((calls * SECONDS_PER_CALL.low) / 60))
  const highMin = Math.max(lowMin + 1, Math.round((calls * SECONDS_PER_CALL.high) / 60))
  return { calls, lowMin, highMin, label: `${lowMin} to ${highMin} min` }
}

/** Rough estimate for a depth preset before there is an outline (modules split the lessons and items evenly). */
export function depthEstimate(depth: Depth): TimeEstimate {
  const t = { quick: { m: 3, l: 8, i: 40 }, standard: { m: 6, l: 24, i: 150 }, deep: { m: 10, l: 45, i: 300 } }[depth]
  return estimateTime(estimateCalls(Array.from({ length: t.m }, () => ({ lessons: t.l / t.m, items: t.i / t.m })), true))
}

export const plural = (n: number, one: string, many = one + 's'): string => `${n} ${n === 1 ? one : many}`

export const MIN_PER_ITEM = 2.5

/** Rough writing time for the AI: about 15 s per lesson-equivalent (a lesson, or four items). A range, because engines vary. */
export function writeEstimate(lessons: number, items: number): string {
  const mid = Math.max(2, (lessons + items / 4) * 0.25)
  const r = (n: number): number => (n < 10 ? Math.round(n) : Math.round(n / 5) * 5)
  const lo = r(mid * 0.7)
  const hi = Math.max(lo + 1, r(mid * 1.4))
  return `${lo} to ${hi} min`
}

export function emptyBrief(): PackBrief {
  return { topic: '', goal: 'skill', material: '', urls: [], level: 'new', depth: 'standard', emphasis: '' }
}

// ───────── helpers ─────────
export const uid = (p = 'x'): string => `${p}-${Math.random().toString(36).slice(2, 8)}`
export function slugify(s: string): string {
  return s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'item'
}
export function uniqueId(base: string, taken: Iterable<string>): string {
  const set = new Set(taken)
  const b = slugify(base)
  if (!set.has(b)) return b
  let n = 2
  while (set.has(`${b}-${n}`)) n++
  return `${b}-${n}`
}
export const isHttpUrl = (s: string): boolean => {
  try {
    const u = new URL(s.trim())
    return u.protocol === 'http:' || u.protocol === 'https:'
  } catch {
    return false
  }
}
export function fmtDuration(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000))
  const m = Math.floor(s / 60)
  return m > 0 ? `${m}m ${String(s % 60).padStart(2, '0')}s` : `${s}s`
}
export function fmtHours(h: number): string {
  if (h < 1) return `${Math.max(5, Math.round(h * 60 / 5) * 5)} min`
  return `${h < 10 ? (Math.round(h * 2) / 2).toString() : Math.round(h)} h`
}

/** Elapsed time of a job, ticking while it runs. */
export function useElapsed(job: StudioJob | null): string {
  const [, tick] = useState(0)
  const live = !!job && !job.endedAt && (job.state === 'running' || job.state === 'queued')
  useEffect(() => {
    if (!live) return
    const t = window.setInterval(() => tick((n) => n + 1), 1000)
    return () => window.clearInterval(t)
  }, [live])
  if (!job) return ''
  const end = job.endedAt ? new Date(job.endedAt).getTime() : Date.now()
  return fmtDuration(end - new Date(job.startedAt).getTime())
}

/** Maps a `where` from ValidationIssue to an editor path. */
export function issueTarget(packId: string, where: string): string {
  const [kind, id] = where.split(':')
  if (kind === 'lesson') return paths.pack(packId, 'edit', 'lessons', id ?? '')
  if (kind === 'item') return paths.pack(packId, 'edit', 'items', id ?? '')
  if (kind === 'items') return paths.pack(packId, 'edit', 'items')
  if (kind === 'lessons') return paths.pack(packId, 'edit', 'lessons')
  if (kind === 'cheatsheet' || kind === 'reference') return paths.pack(packId, 'edit', 'reference')
  return paths.pack(packId, 'edit', 'details')
}

// ───────── small components ─────────
export function NumberStepper(props: { value: number; onChange: (n: number) => void; min?: number; max?: number; step?: number; label: string; className?: string }): JSX.Element {
  const { value, onChange, min = 0, max = 999, step = 1, label } = props
  const clamp = (n: number): number => Math.min(max, Math.max(min, n))
  return (
    <span className={cx('st-num', props.className)} role="group" aria-label={label}>
      <button type="button" aria-label={`Decrease ${label}`} disabled={value <= min} onClick={() => onChange(clamp(value - step))}><Minus size={13} /></button>
      <input
        type="number"
        aria-label={label}
        value={value}
        min={min}
        max={max}
        onChange={(e) => {
          const n = Number(e.target.value)
          if (!Number.isNaN(n)) onChange(clamp(n))
        }}
      />
      <button type="button" aria-label={`Increase ${label}`} disabled={value >= max} onClick={() => onChange(clamp(value + step))}><Plus size={13} /></button>
    </span>
  )
}

/** A short "Pack Studio needs an AI engine" panel. `compact` is the inline variant used next to a single action. */
export function AiNeeded(props: { onEmpty?: () => void; emptyBusy?: boolean; compact?: boolean; what?: string }): JSX.Element {
  if (props.compact) {
    return (
      <div className="st-callout is-warn">
        <AlertTriangle size={16} />
        <div>
          <strong>{props.what ?? 'This'} needs an AI engine.</strong> Connect one in Settings, then come back.
          <div className="u-row" style={{ marginTop: 8 }}><Button size="sm" icon={<SettingsIcon size={14} />} onClick={() => navigate(paths.settings())}>Open Settings</Button></div>
        </div>
      </div>
    )
  }
  return (
    <Card padding="lg" className="st-noai">
      <EmptyState
        icon={<Sparkles size={24} />}
        title="Pack Studio needs an AI engine"
        description="Pack Studio uses an AI engine to read what you give it, draft an outline and write lessons and practice. Nothing is sent anywhere until you connect one and press a button. You can connect your Claude subscription, an API key or a local model."
        action={
          <>
            <Button variant="primary" icon={<SettingsIcon size={15} />} onClick={() => navigate(paths.settings())}>Open Settings to connect one</Button>
            {props.onEmpty && <Button loading={props.emptyBusy} onClick={props.onEmpty}>Create an empty pack and write it yourself</Button>}
          </>
        }
      />
      <p className="st-noai-foot">Everything else in the app works without an engine: built-in packs, flash cards, multiple choice, ordering and self-checked open answers. An empty pack can be filled by hand in the editor.</p>
    </Card>
  )
}

export function Callout(props: { tone?: 'info' | 'warn' | 'ok' | 'danger'; icon?: ReactNode; children: ReactNode; className?: string }): JSX.Element {
  return (
    <div className={cx('st-callout', `is-${props.tone ?? 'info'}`, props.className)}>
      {props.icon}
      <div>{props.children}</div>
    </div>
  )
}

export function StepIcon({ state }: { state: StudioStep['state'] }): JSX.Element {
  if (state === 'done') return <CheckCircle2 size={16} className="st-ico-ok" />
  if (state === 'running') return <Loader2 size={16} className="ui-spin st-ico-run" />
  if (state === 'failed') return <XCircle size={16} className="st-ico-bad" />
  return <Circle size={16} className="st-ico-wait" />
}

/** What a failed step means in plain words. */
export function failedMeaning(label: string): string {
  if (/^Tool:/i.test(label)) return 'The tool could not be written, so it is not in the pack. The practice for its modules uses standard question types instead; you can add a tool later from the pack with Studio ("Add a tool").'
  if (/item|practice/i.test(label)) return 'This module will be missing its practice items. You can generate them later from the pack (Studio, "More practice").'
  if (/lesson/i.test(label)) return 'This module will have no lessons. You can ask for them later from the pack (Studio, "Add a module on...") or write them in the editor.'
  if (/reference|cheat/i.test(label)) return 'The reference sheet will have fewer entries for this module. You can add entries by hand in the editor.'
  if (/source|fetch/i.test(label)) return 'Some pages could not be read, so lessons were written without them and may have fewer sources.'
  return 'This part was skipped and the rest carried on. The pack still opens; you can fill the gap later in the editor or with Studio.'
}

interface Row { step: StudioStep; part: string }
type Group = { kind: 'single'; step: StudioStep } | { kind: 'group'; name: string; rows: Row[] }
function groupSteps(steps: StudioStep[]): Group[] {
  const out: Group[] = []
  for (const s of steps) {
    const i = s.label.lastIndexOf(' · ')
    if (i < 0) {
      out.push({ kind: 'single', step: s })
      continue
    }
    const name = s.label.slice(0, i)
    const part = s.label.slice(i + 3)
    const g = out.find((x): x is Extract<Group, { kind: 'group' }> => x.kind === 'group' && x.name === name)
    if (g) g.rows.push({ step: s, part })
    else out.push({ kind: 'group', name, rows: [{ step: s, part }] })
  }
  return out
}

/** Steps of a job. Steps labelled "Module · part" are grouped per module. */
export function JobSteps({ job, grouped = true }: { job: StudioJob; grouped?: boolean }): JSX.Element {
  const groups: Group[] = grouped ? groupSteps(job.steps) : job.steps.map((step) => ({ kind: 'single', step }))
  return (
    <ul className="st-steps">
      {groups.map((g, i) =>
        g.kind === 'single' ? (
          <li key={g.step.key + i} className={cx('st-step', `is-${g.step.state}`)}>
            <StepIcon state={g.step.state} />
            <div className="st-step-main">
              <span className="st-step-label">{g.step.label}</span>
              {g.step.detail && g.step.state !== 'failed' && <span className="st-step-detail">{g.step.detail}</span>}
              {g.step.state === 'failed' && <FailedBox step={g.step} />}
            </div>
          </li>
        ) : (
          <li key={g.name + i} className="st-step st-step-group">
            <div className="st-step-main">
              <span className="st-step-label">{g.name}</span>
              <div className="st-parts">
                {g.rows.map((r) => (
                  <span key={r.step.key} className={cx('st-part', `is-${r.step.state}`)} title={r.step.detail}>
                    <StepIcon state={r.step.state} />
                    {r.part}
                  </span>
                ))}
              </div>
              {g.rows.filter((r) => r.step.state === 'failed').map((r) => <FailedBox key={r.step.key} step={r.step} />)}
            </div>
          </li>
        )
      )}
    </ul>
  )
}

function FailedBox({ step }: { step: StudioStep }): JSX.Element {
  return (
    <div className="st-failed" role="alert">
      <div><strong>{step.label} failed.</strong> {step.detail ?? 'The AI engine did not return usable content.'}</div>
      <div className="st-failed-meaning">{failedMeaning(step.label)}</div>
    </div>
  )
}

export function JobSummaryBar({ job, elapsed }: { job: StudioJob; elapsed: string }): JSX.Element {
  const running = job.state === 'running' || job.state === 'queued'
  const cur = job.steps.find((s) => s.state === 'running')
  return (
    <div className="st-jobbar">
      <div className="st-jobbar-top">
        <span className="st-jobbar-pct">{Math.round(job.progress * 100)}%</span>
        <span className="st-jobbar-now">{running ? cur?.label ?? 'Starting' : job.state === 'done' ? 'Finished' : job.state === 'cancelled' ? 'Cancelled' : 'Stopped'}</span>
        <span className="u-spacer" />
        <span className="st-jobbar-time">{elapsed}</span>
      </div>
      <Bar value={job.progress} height={7} active={running} />
      {running && cur?.detail && <div className="st-step-detail">{cur.detail}</div>}
    </div>
  )
}

export function JobStateBadge({ state }: { state: StudioJob['state'] }): JSX.Element {
  const tone = state === 'done' ? 'ok' : state === 'failed' ? 'danger' : state === 'cancelled' ? 'neutral' : 'accent'
  const label = state === 'done' ? 'Done' : state === 'failed' ? 'Failed' : state === 'cancelled' ? 'Cancelled' : state === 'queued' ? 'Waiting' : 'Running'
  return <Badge tone={tone} dot={state === 'running'}>{label}</Badge>
}

/** Pack card as the Library draws it, for live previews. */
export function PackCardPreview(props: { title: string; subtitle: string; icon: string; accent: string; lessons: number; items: number; origin?: string }): JSX.Element {
  return (
    <div className="pack-card-link" style={{ ['--pack-accent' as string]: props.accent, pointerEvents: 'none' }} aria-label="Preview of the pack card">
      <Card accent={props.accent} padding="none" className="pack-card">
        <div className="pack-card-body">
          <div className="pack-card-head">
            <span className="pack-card-icon"><PackIcon name={props.icon} size={20} /></span>
            <div className="pack-card-titles">
              <h3 className="pack-card-title">{props.title || 'Untitled pack'}</h3>
              <p className="pack-card-sub">{props.subtitle || 'A one-line description goes here'}</p>
            </div>
            <Ring value={0} size={54} stroke={5}>0%</Ring>
          </div>
          <div className="pack-card-meta">
            <span>{plural(props.lessons, 'lesson')}</span><i /><span>{plural(props.items, 'item')}</span>
            <span className="u-spacer" />
            <Badge>New</Badge>
          </div>
        </div>
        <div className="pack-card-foot">
          <Tag>{props.origin ?? 'AI-generated'}</Tag>
          <span className="u-spacer" />
          <span className="pack-card-open">Open<ArrowRight size={13} /></span>
        </div>
      </Card>
    </div>
  )
}

/** Wrapper that makes the page's sticky action bar. */
export function ActionBar({ children, note }: { children: ReactNode; note?: ReactNode }): JSX.Element {
  return (
    <div className="st-actionbar">
      <div className="st-actionbar-note">{note}</div>
      <div className="u-row">{children}</div>
    </div>
  )
}
