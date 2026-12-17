import { ArrowRight, CheckCircle2, Globe, Link2, Plus, ShieldCheck, Trash2, XCircle } from 'lucide-react'
import { useState } from 'react'
import type { FetchedSource, PackBrief, PackGoal } from '../../../../shared/pack'
import { errMsg } from '../../lib/format'
import { Badge, Button, Field, IconButton, Input, SegmentedControl, Textarea, cx } from '../../ui'
import { ActionBar, Callout, DEPTHS, GOALS, depthEstimate, isHttpUrl } from './common'

const EXAMPLES = [
  'Prepare for a technical support interview at <company>',
  'Learn Kubernetes basics for support work',
  'GST for a small business',
  'Read financial statements'
]

const LEVELS: { value: PackBrief['level']; label: string; hint: string }[] = [
  { value: 'new', label: 'New to it', hint: 'Start from the vocabulary and the big picture.' },
  { value: 'some', label: 'Know some', hint: 'Skip the basics, fill gaps and go deeper.' },
  { value: 'experienced', label: 'Experienced', hint: 'Assume the fundamentals; focus on edge cases and what is asked in practice.' }
]

function kb(chars: number): string {
  return chars >= 1000 ? `${Math.round(chars / 1000)}k characters` : `${chars} characters`
}

export function Brief(props: { brief: PackBrief; onChange: (p: Partial<PackBrief>) => void; onNext: () => void; nextLabel: string; nextNote?: string }): JSX.Element {
  const { brief, onChange } = props
  const [urlText, setUrlText] = useState('')
  const [urlErr, setUrlErr] = useState<string | null>(null)
  const [checks, setChecks] = useState<Record<string, FetchedSource>>({})
  const [checking, setChecking] = useState(false)
  const [checkErr, setCheckErr] = useState<string | null>(null)
  const [tried, setTried] = useState(false)

  const topicOk = brief.topic.trim().length >= 3
  const depth = DEPTHS.find((d) => d.value === brief.depth) ?? DEPTHS[1]

  const addUrl = (): void => {
    const u = urlText.trim()
    if (!u) return
    if (!isHttpUrl(u)) return setUrlErr('Use a full address that starts with http:// or https://')
    if (brief.urls.includes(u)) return setUrlErr('That address is already in the list.')
    onChange({ urls: [...brief.urls, u] })
    setUrlText('')
    setUrlErr(null)
  }
  const removeUrl = (u: string): void => {
    onChange({ urls: brief.urls.filter((x) => x !== u) })
    setChecks((c) => {
      const n = { ...c }
      delete n[u]
      return n
    })
  }
  const check = async (): Promise<void> => {
    setChecking(true)
    setCheckErr(null)
    try {
      const r = await window.study.fetchSources(brief.urls)
      setChecks(Object.fromEntries(r.map((x) => [x.url, x])))
    } catch (e) {
      setCheckErr(errMsg(e))
    } finally {
      setChecking(false)
    }
  }
  const failed = Object.values(checks).filter((c) => !c.ok).length

  return (
    <div className="st-form">
      <section className="st-section">
        <header className="st-section-head">
          <h2 className="t-h2">What do you want to learn?</h2>
          <p className="t-muted">One sentence is enough. You can add detail below.</p>
        </header>
        <Field label="Topic" error={tried && !topicOk ? 'Say what you want to learn (at least a few words).' : undefined}>
          {(id) => (
            <Input id={id} size="md" autoFocus invalid={tried && !topicOk} value={brief.topic} placeholder="e.g. Supporting AI and developer tools at Intel" onChange={(e) => onChange({ topic: e.target.value })} maxLength={200} />
          )}
        </Field>
        <div className="st-chips" aria-label="Examples">
          <span className="t-xs t-muted">Try:</span>
          {EXAMPLES.map((ex) => (
            <button key={ex} type="button" className="st-chip" onClick={() => onChange({ topic: ex })}>{ex}</button>
          ))}
        </div>

        <div className="st-label">What is it for?</div>
        <div className="st-choices st-choices-4" role="radiogroup" aria-label="Goal">
          {GOALS.map((g) => (
            <button key={g.value} type="button" role="radio" aria-checked={brief.goal === g.value} className={cx('st-choice', brief.goal === g.value && 'is-on')} onClick={() => onChange({ goal: g.value as PackGoal })}>
              <span className="st-choice-title">{g.label}</span>
              <span className="st-choice-blurb">{g.blurb}</span>
              <span className="st-choice-effect">{g.effect}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="st-section">
        <header className="st-section-head">
          <h2 className="t-h2">Give it something to work from <span className="st-opt">optional, strongly recommended</span></h2>
          <p className="t-muted">The more real material you give, the less the AI has to guess. Paste a job posting, a syllabus, your own notes, or list the topics you want covered.</p>
        </header>
        <Field label="Paste anything that describes what you need" optional>
          {(id) => <Textarea id={id} rows={7} value={brief.material} placeholder="Job description, course outline, exam syllabus, notes, a list of questions you expect..." onChange={(e) => onChange({ material: e.target.value })} />}
        </Field>
        <div className="st-count">{brief.material.length.toLocaleString()} characters{brief.material.length === 0 ? '' : brief.material.length < 300 ? ' (a little more detail will help)' : ''}</div>

        <div className="st-label">Pages to ground the lessons in <span className="st-opt">optional</span></div>
        <div className="st-urlrow">
          <Input icon={<Link2 size={14} />} aria-label="Source page address" value={urlText} invalid={!!urlErr} placeholder="https://docs.example.com/getting-started" onChange={(e) => { setUrlText(e.target.value); setUrlErr(null) }} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addUrl() } }} />
          <Button icon={<Plus size={15} />} onClick={addUrl} disabled={!urlText.trim()}>Add</Button>
        </div>
        {urlErr && <div className="ui-field-error" role="alert">{urlErr}</div>}
        {brief.urls.length > 0 && (
          <ul className="st-urls">
            {brief.urls.map((u) => {
              const c = checks[u]
              return (
                <li key={u} className="st-url">
                  <span className="st-url-ico">{c ? c.ok ? <CheckCircle2 size={16} className="st-ico-ok" /> : <XCircle size={16} className="st-ico-bad" /> : <Globe size={16} className="st-ico-wait" />}</span>
                  <div className="st-url-main">
                    <span className="st-url-addr" title={u}>{u}</span>
                    {c && (c.ok ? <span className="st-url-meta">{c.title || 'Untitled page'} · {kb(c.chars)} read</span> : <span className="st-url-meta is-bad">Could not load{c.error ? `: ${c.error}` : ''}. This page will be ignored.</span>)}
                  </div>
                  {c && <Badge tone={c.ok ? 'ok' : 'danger'}>{c.ok ? 'Loads' : 'Failed'}</Badge>}
                  <IconButton icon={<Trash2 size={14} />} label="Remove address" size="sm" onClick={() => removeUrl(u)} />
                </li>
              )
            })}
          </ul>
        )}
        <div className="st-urlfoot">
          <Callout tone="info" icon={<ShieldCheck size={16} />}>
            Lessons can only cite pages that load. The app reads each page once while drafting; pages it cannot open are left out rather than guessed at.
          </Callout>
          {brief.urls.length > 0 && <Button loading={checking} onClick={() => void check()}>Check {brief.urls.length === 1 ? 'page' : `${brief.urls.length} pages`}</Button>}
        </div>
        {checkErr && <div className="ui-field-error">{checkErr}</div>}
        {Object.keys(checks).length > 0 && failed > 0 && <div className="t-small" style={{ color: 'var(--warn)' }}>{failed} of {Object.keys(checks).length} could not be loaded. Replace them or carry on without.</div>}
      </section>

      <section className="st-section">
        <header className="st-section-head">
          <h2 className="t-h2">How much, and how soon?</h2>
        </header>
        <div className="st-label">What do you already know?</div>
        <SegmentedControl ariaLabel="Current level" value={brief.level} onChange={(v) => onChange({ level: v })} options={LEVELS.map((l) => ({ value: l.value, label: l.label }))} />
        <div className="t-small t-muted" style={{ marginTop: 6 }}>{LEVELS.find((l) => l.value === brief.level)?.hint}</div>

        <div className="st-label" style={{ marginTop: 'var(--s-5)' }}>How deep?</div>
        <div className="st-choices st-choices-3" role="radiogroup" aria-label="Depth">
          {DEPTHS.map((d) => (
            <button key={d.value} type="button" role="radio" aria-checked={brief.depth === d.value} className={cx('st-choice', brief.depth === d.value && 'is-on')} onClick={() => onChange({ depth: d.value })}>
              <span className="st-choice-title">{d.label}</span>
              <span className="st-depth-nums"><b>{d.lessons}</b> lessons<span>·</span><b>{d.items}</b> practice items</span>
              <span className="st-choice-blurb">About {d.study} of study</span>
              <span className="st-choice-effect">Writing takes about {depthEstimate(d.value).label} ({depthEstimate(d.value).calls} AI calls, 40 to 90 s each).</span>
            </button>
          ))}
        </div>
        <div className="t-small t-muted" style={{ marginTop: 6 }}>Numbers are a guide. The plan may use fewer lessons or items, or add pages of its own, when the subject needs it.</div>

        <div className="st-grid2" style={{ marginTop: 'var(--s-5)' }}>
          <Field label="Deadline" optional hint="An interview or exam date. It does not change the pack; it is kept with the brief.">
            {(id) => <Input id={id} type="date" value={brief.deadline ?? ''} onChange={(e) => onChange({ deadline: e.target.value || undefined })} />}
          </Field>
          <Field label="Emphasis" optional hint='For example "more practice than theory" or "focus on troubleshooting".'>
            {(id) => <Input id={id} value={brief.emphasis} placeholder="Anything you want it to lean towards" onChange={(e) => onChange({ emphasis: e.target.value })} />}
          </Field>
        </div>
      </section>

      <ActionBar note={<><b>{depth.label}</b>: about {depth.lessons} lessons and {depth.items} items, {depth.study} of study.{props.nextNote ? ` ${props.nextNote}` : ''}</>}>
        <Button
          variant="primary"
          size="lg"
          icon={<ArrowRight size={16} />}
          onClick={() => {
            setTried(true)
            if (topicOk) props.onNext()
          }}
        >
          {props.nextLabel}
        </Button>
      </ActionBar>
    </div>
  )
}
