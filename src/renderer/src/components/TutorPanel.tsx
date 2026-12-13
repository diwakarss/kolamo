import { useEffect, useRef, useState } from 'react'
import { Loader2, Send, Sparkles, Trash2, X } from 'lucide-react'
import type { AiStatus } from '../../../shared/ipc'
import type { TutorCtx } from '../lib/nav'
import { errMsg } from '../lib/format'
import { Markdown } from './Markdown'

interface Msg {
  role: 'user' | 'assistant'
  text: string
  error?: string
}

const QUICK: { label: string; question: string }[] = [
  { label: 'Explain this error', question: 'Explain this error in plain language and tell me how to fix it.' },
  { label: 'Give me a hint', question: 'Give me a hint for what I am working on, without giving away the full answer.' },
  { label: 'Review my query', question: 'Review my query: correctness, readability and performance. Suggest improvements.' },
  { label: 'Show the T-SQL version', question: 'Show the SQL Server T-SQL version of my query and point out any syntax differences from PostgreSQL.' }
]

// Collapsible right-hand AI tutor. Stays mounted while collapsed so the chat survives.
export function TutorPanel(props: {
  open: boolean
  onClose: () => void
  ctx: TutorCtx
  ai: AiStatus | null
  onSettings: () => void
}): JSX.Element {
  const { open, onClose, ctx, ai, onSettings } = props
  const [msgs, setMsgs] = useState<Msg[]>([])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const logRef = useRef<HTMLDivElement>(null)
  const hasAi = !!ai?.activeId

  useEffect(() => {
    const el = logRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [msgs, busy, open])

  const ask = async (question: string): Promise<void> => {
    const q = question.trim()
    if (!q || busy) return
    setInput('')
    setMsgs((m) => [...m, { role: 'user', text: q }])
    setBusy(true)
    try {
      const r = await window.ssg.tutorAsk({
        question: q,
        sql: ctx.sql || undefined,
        error: ctx.error,
        lessonId: ctx.lessonId,
        exerciseId: ctx.exerciseId
      })
      setMsgs((m) => [...m, { role: 'assistant', text: r.text, error: r.error }])
    } catch (e) {
      setMsgs((m) => [...m, { role: 'assistant', text: '', error: errMsg(e) }])
    } finally {
      setBusy(false)
    }
  }

  const ctxBits = [
    ctx.sql?.trim() ? 'your SQL' : null,
    ctx.error ? 'last error' : null,
    ctx.lessonId ? `lesson ${ctx.lessonId}` : null,
    ctx.exerciseId ? `exercise ${ctx.exerciseId}` : null
  ].filter(Boolean)

  return (
    <aside className={'tutor' + (open ? '' : ' closed')} aria-label="AI tutor">
      <div className="tutor-head">
        <Sparkles size={16} /> <span className="grow">AI tutor</span>
        {msgs.length > 0 && (
          <button className="icon-btn" onClick={() => setMsgs([])} aria-label="Clear conversation" title="Clear conversation">
            <Trash2 size={15} />
          </button>
        )}
        <button className="icon-btn" onClick={onClose} aria-label="Close tutor panel" title="Close">
          <X size={16} />
        </button>
      </div>
      <div className="tutor-log" ref={logRef}>
        {msgs.length === 0 && (
          <div className="muted small">
            Ask anything about SQL. The tutor sees the query in your editor, your last error and the lesson or exercise
            you have open.
          </div>
        )}
        {!hasAi && ai && (
          <div className="banner warn">
            No AI engine is connected.{' '}
            <button className="link-btn" onClick={onSettings}>
              Open Settings
            </button>
          </div>
        )}
        {msgs.map((m, i) => (
          <div key={i} className={'msg ' + m.role}>
            {m.role === 'assistant' ? m.text && <Markdown>{m.text}</Markdown> : m.text}
            {m.error && (
              <pre className="error-panel" role="alert">
                {m.error}
              </pre>
            )}
          </div>
        ))}
        {busy && (
          <div className="state-row">
            <Loader2 size={15} className="spin" /> Thinking…
          </div>
        )}
      </div>
      <div className="tutor-quick">
        {QUICK.map((q) => (
          <button key={q.label} className="chip" disabled={busy || !hasAi} onClick={() => void ask(q.question)}>
            {q.label}
          </button>
        ))}
      </div>
      <div className="tutor-ctx">{ctxBits.length ? `Sending: ${ctxBits.join(' · ')}` : 'No query context yet'}</div>
      <form
        className="tutor-input"
        onSubmit={(e) => {
          e.preventDefault()
          void ask(input)
        }}
      >
        <textarea
          className="textarea"
          rows={2}
          value={input}
          placeholder={hasAi ? 'Ask the tutor… (Enter to send)' : 'Connect an AI engine in Settings'}
          aria-label="Question for the tutor"
          disabled={!hasAi}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              void ask(input)
            }
          }}
        />
        <button className="btn primary" type="submit" disabled={busy || !hasAi || !input.trim()} aria-label="Send">
          <Send size={15} />
        </button>
      </form>
    </aside>
  )
}
