import { AlertTriangle, Briefcase, Code2, MessageCircle, Mic, Play } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import type { InterviewConfig, InterviewSession, Pack } from '../../../../../shared/pack'
import { OPEN_TYPES, pct, scoreTone } from '../../../components/items/itemMeta'
import { Notice, ScoreRing, useAiReady } from '../../../components/items/shared'
import { errMsg } from '../../../lib/format'
import { link, navigate, paths } from '../../../lib/router'
import { Button, Card, Checkbox, EmptyState, SegmentedControl, Skeleton } from '../../../ui'
import { PERSONAS, personaTitle, remember } from './interviewStore'

const PERSONA_ICON = { recruiter: <MessageCircle size={18} />, technical: <Code2 size={18} />, 'hiring-manager': <Briefcase size={18} /> }

export function InterviewSetup({ pack, initial }: { pack: Pack; initial?: InterviewConfig }): JSX.Element {
  const packId = pack.manifest.id
  const ai = useAiReady()
  const [cfg, setCfg] = useState<InterviewConfig>(
    () => initial ?? { packId, moduleIds: [], questionCount: 5, minutesPerQuestion: 3, includeFollowUps: true, focusWeak: true, persona: 'technical' }
  )
  const [history, setHistory] = useState<InterviewSession[] | null>(null)
  const [histErr, setHistErr] = useState<string | null>(null)
  const [starting, setStarting] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const loadHistory = (): void => {
    setHistErr(null)
    window.study.listInterviews(packId).then(setHistory, (e) => setHistErr(errMsg(e)))
  }
  useEffect(loadHistory, [packId]) // eslint-disable-line react-hooks/exhaustive-deps

  const open = useMemo(() => pack.items.filter((i) => OPEN_TYPES.includes(i.type)), [pack.items])
  const byModule = useMemo(() => {
    const m = new Map<string, number>()
    open.forEach((i) => m.set(i.moduleId, (m.get(i.moduleId) ?? 0) + 1))
    return m
  }, [open])
  const pool = cfg.moduleIds.length ? open.filter((i) => cfg.moduleIds.includes(i.moduleId)).length : open.length
  const max = Math.min(15, pool)
  const set = (p: Partial<InterviewConfig>): void => setCfg((c) => ({ ...c, ...p }))
  const toggleModule = (id: string): void => set({ moduleIds: cfg.moduleIds.includes(id) ? cfg.moduleIds.filter((x) => x !== id) : [...cfg.moduleIds, id] })

  const start = async (): Promise<void> => {
    setStarting(true)
    setErr(null)
    try {
      const s = await window.study.startInterview({ ...cfg, packId, questionCount: Math.max(1, Math.min(cfg.questionCount, max || cfg.questionCount)) })
      remember(s)
      navigate(paths.pack(packId, 'interview', s.id))
    } catch (e) {
      setErr(errMsg(e))
      setStarting(false)
    }
  }

  if (open.length === 0) {
    return (
      <div className="page">
        <EmptyState
          icon={<Mic size={22} />}
          title="No interview questions in this pack"
          description="Mock interviews are built from explain and diagnose items. Ask the AI for open questions, or write some in the editor."
          action={pack.manifest.origin !== 'builtin' ? <Button variant="primary" onClick={() => navigate(paths.studio(packId))}>Generate practice with AI</Button> : undefined}
        />
      </div>
    )
  }

  const counts = [3, 5, 8, 10, 15].filter((n) => n <= Math.max(3, max))
  return (
    <div className="page pr-interview">
      <header className="pr-review-head">
        <h1 className="pr-h1">Mock interview</h1>
        <span className="t-small t-muted">One question at a time, with a soft timer. Nothing here blocks you.</span>
      </header>

      <section aria-label="Interviewer">
        <h2 className="pr-h2">Who is interviewing you?</h2>
        <div className="iv-personas" role="radiogroup" aria-label="Interviewer persona">
          {PERSONAS.map((p) => (
            <button key={p.id} type="button" role="radio" aria-checked={cfg.persona === p.id} className={'iv-persona' + (cfg.persona === p.id ? ' is-on' : '')} onClick={() => set({ persona: p.id })}>
              <span className="iv-persona-icon">{PERSONA_ICON[p.id]}</span>
              <span className="iv-persona-title">{p.title}</span>
              <span className="iv-persona-blurb">{p.blurb}</span>
              <span className="iv-persona-focus">Looks for: {p.focus}</span>
            </button>
          ))}
        </div>
      </section>

      <section aria-label="Topics">
        <div className="pr-h2-row"><h2 className="pr-h2">Topics</h2><span className="t-small t-muted">{cfg.moduleIds.length ? `${pool} questions in ${cfg.moduleIds.length} module${cfg.moduleIds.length === 1 ? '' : 's'}` : `All modules · ${pool} questions`}</span></div>
        <div className="iv-modules">
          <button type="button" className={'iv-chip' + (cfg.moduleIds.length === 0 ? ' is-on' : '')} aria-pressed={cfg.moduleIds.length === 0} onClick={() => set({ moduleIds: [] })}>All modules</button>
          {pack.manifest.modules.map((m) => {
            const n = byModule.get(m.id) ?? 0
            return (
              <button key={m.id} type="button" className={'iv-chip' + (cfg.moduleIds.includes(m.id) ? ' is-on' : '')} aria-pressed={cfg.moduleIds.includes(m.id)} disabled={n === 0} onClick={() => toggleModule(m.id)} title={n === 0 ? 'No open questions in this module' : undefined}>
                {m.title}<span className="iv-chip-n">{n}</span>
              </button>
            )
          })}
        </div>
      </section>

      <Card padding="lg" className="iv-options">
        <div className="iv-opt">
          <div className="iv-opt-label">Questions</div>
          <SegmentedControl ariaLabel="Number of questions" value={String(Math.min(cfg.questionCount, Math.max(3, max)))} onChange={(v) => set({ questionCount: Number(v) })} options={counts.map((n) => ({ value: String(n), label: String(n) }))} />
          {max < cfg.questionCount && <span className="t-xs t-muted">Only {max} available</span>}
        </div>
        <div className="iv-opt">
          <div className="iv-opt-label">Minutes per question</div>
          <SegmentedControl ariaLabel="Minutes per question" value={String(cfg.minutesPerQuestion)} onChange={(v) => set({ minutesPerQuestion: Number(v) })} options={[1, 2, 3, 5].map((n) => ({ value: String(n), label: String(n) }))} />
          <span className="t-xs t-muted">A soft countdown. It turns amber, then red, and never stops you.</span>
        </div>
        <div className="iv-opt iv-opt-checks">
          <Checkbox checked={cfg.includeFollowUps} onChange={(v) => set({ includeFollowUps: v })} label="Ask follow-ups" hint="If an answer leaves a point uncovered, the interviewer probes once." />
          <Checkbox checked={cfg.focusWeak} onChange={(v) => set({ focusWeak: v })} label="Focus on my weak areas" hint="Weight the questions toward items you have scored lowest on." />
        </div>
      </Card>

      {!ai.loading && !ai.ready && (
        <Notice>
          <strong>No AI engine connected.</strong> The interview still runs. You will score each answer against the rubric yourself at the end, and the report is built from your scores. <a className="ir-link" href={link('/settings')}>Connect an engine</a> for graded answers and follow-ups.
        </Notice>
      )}
      {err && <div className="ir-error" role="alert">{err}</div>}
      <div className="iv-start">
        <Button variant="primary" size="lg" icon={<Play size={16} />} loading={starting} disabled={pool === 0} onClick={() => void start()}>Start interview</Button>
        <span className="t-small t-muted">{personaTitle(cfg.persona)} · {Math.min(cfg.questionCount, Math.max(1, max))} questions · about {Math.min(cfg.questionCount, Math.max(1, max)) * cfg.minutesPerQuestion} min</span>
      </div>

      <section aria-label="Past interviews" className="iv-history">
        <h2 className="pr-h2">Past interviews</h2>
        {histErr ? (
          <EmptyState compact tone="error" icon={<AlertTriangle size={18} />} title="Could not load your history" description={histErr} action={<Button size="sm" onClick={loadHistory}>Try again</Button>} />
        ) : !history ? (
          <div className="u-stack"><Skeleton height={52} radius={10} /><Skeleton height={52} radius={10} /></div>
        ) : history.length === 0 ? (
          <p className="t-small t-muted">Finished interviews appear here with their reports.</p>
        ) : (
          <ul className="iv-hist-list">
            {history.map((h) => {
              const sc = h.report?.overall ?? 0
              return (
                <li key={h.id}>
                  <a className="iv-hist" href={link(paths.pack(packId, 'interview', h.id))}>
                    <ScoreRing score={sc} size={40} stroke={4} />
                    <span className="u-grow">
                      <span className="iv-hist-title">{personaTitle(h.config.persona)}</span>
                      <span className="t-xs t-muted">{new Date(h.startedAt).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })} · {h.turns.filter((t) => t.answer).length} answered of {h.turns.length}</span>
                    </span>
                    <span className={`pr-score is-${scoreTone(sc)}`}>{pct(sc)}</span>
                  </a>
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </div>
  )
}
