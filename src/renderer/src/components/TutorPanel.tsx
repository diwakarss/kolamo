import { Bot, KeyRound, Loader2, SendHorizontal, Sparkles, Trash2, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { errMsg } from '../lib/format'
import { navigate, paths } from '../lib/router'
import { hasAiEngine, useAiStatus } from '../lib/study'
import { useTutorValue } from '../lib/tutorContext'
import { Button, EmptyState, IconButton, Kbd, MarkdownView } from '../ui'

interface Msg { role: 'user' | 'assistant'; text: string; error?: boolean }
const history = new Map<string, Msg[]>() // per pack, kept while the app runs

const DEFAULT_SUGGESTIONS = ['Explain this in simpler terms', 'Quiz me on this', 'What should I focus on next?']

export function TutorPanel(props: { open: boolean; onClose: () => void; packId: string | null; prefill?: { text: string; n: number } | null }): JSX.Element {
  const { open, onClose, packId, prefill } = props
  const ctx = useTutorValue()
  const ai = useAiStatus()
  const [msgs, setMsgs] = useState<Msg[]>([])
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const log = useRef<HTMLDivElement>(null)
  const connected = hasAiEngine(ai.data)

  useEffect(() => {
    if (prefill) setText(prefill.text)
  }, [prefill?.n]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => setMsgs(packId ? history.get(packId) ?? [] : []), [packId])
  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight })
  }, [msgs, busy, open])

  const push = (next: Msg[]): void => {
    setMsgs(next)
    if (packId) history.set(packId, next)
  }

  const send = async (q: string): Promise<void> => {
    const question = q.trim()
    if (!question || busy || !packId) return
    const withQ: Msg[] = [...msgs, { role: 'user', text: question }]
    push(withQ)
    setText('')
    setBusy(true)
    try {
      const r = await window.study.tutor({ packId, question, lessonId: ctx.lessonId, itemId: ctx.itemId, context: ctx.context })
      push([...withQ, r.error ? { role: 'assistant', text: r.error, error: true } : { role: 'assistant', text: r.text }])
    } catch (e) {
      push([...withQ, { role: 'assistant', text: errMsg(e), error: true }])
    } finally {
      setBusy(false)
    }
  }

  return (
    <aside className={'tutor-panel' + (open ? ' is-open' : '')} aria-label="Tutor" aria-hidden={!open}>
      <div className="tutor-inner">
        <header className="tutor-head">
          <Bot size={17} className="tutor-head-icon" />
          <span className="tutor-head-title">Tutor</span>
          <span className="u-spacer" />
          {msgs.length > 0 && <IconButton size="sm" icon={<Trash2 size={14} />} label="Clear conversation" onClick={() => push([])} />}
          <IconButton size="sm" icon={<X size={15} />} label="Close tutor" onClick={onClose} />
        </header>

        {!connected && !ai.loading ? (
          <div className="tutor-connect">
            <EmptyState
              compact
              icon={<KeyRound size={20} />}
              title="Connect an AI engine"
              description="The tutor answers questions about the lesson or exercise you have open. It needs an AI engine: a Claude subscription, an API key or a local model."
              action={<Button variant="primary" onClick={() => navigate(paths.settings())}>Open settings</Button>}
            />
          </div>
        ) : (
          <>
            <div className="tutor-log" ref={log}>
              {msgs.length === 0 && (
                <div className="tutor-hello">
                  <Sparkles size={18} />
                  <p>Ask about what is on your screen. I know which lesson or item you have open and I will not hand you graded answers.</p>
                </div>
              )}
              {msgs.map((m, i) =>
                m.role === 'user' ? (
                  <div key={i} className="tmsg user">{m.text}</div>
                ) : (
                  <div key={i} className={'tmsg assistant' + (m.error ? ' is-error' : '')}>
                    {m.error ? m.text : <MarkdownView source={m.text} />}
                  </div>
                )
              )}
              {busy && (
                <div className="tmsg assistant is-busy">
                  <Loader2 size={14} className="ui-spin" /> Thinking…
                </div>
              )}
            </div>
            <div className="tutor-suggest">
              {(ctx.suggestions?.length ? ctx.suggestions : DEFAULT_SUGGESTIONS).map((s) => (
                <button key={s} className="tutor-chip" disabled={busy || !connected} onClick={() => void send(s)}>{s}</button>
              ))}
            </div>
            {ctx.label && <div className="tutor-ctx">Context: {ctx.label}</div>}
            <form className="tutor-input" onSubmit={(e) => { e.preventDefault(); void send(text) }}>
              <textarea
                className="ui-textarea"
                rows={2}
                value={text}
                placeholder="Ask the tutor…"
                disabled={!connected}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault()
                    void send(text)
                  }
                }}
              />
              <Button variant="primary" icon={<SendHorizontal size={15} />} disabled={!text.trim() || busy || !connected} type="submit" aria-label="Send" />
            </form>
            <div className="tutor-foot"><Kbd keys="Enter" /> send <Kbd keys="Shift Enter" /> new line</div>
          </>
        )}
      </div>
    </aside>
  )
}
