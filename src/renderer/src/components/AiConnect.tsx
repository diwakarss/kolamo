import { useState, type FormEvent } from 'react'
import { Bot, KeyRound, Loader2 } from 'lucide-react'
import type { AiStatus } from '../../../shared/ipc'
import { errMsg } from '../lib/format'

export function AiConnect(props: { ai: AiStatus | null; onAi: (s: AiStatus) => void }): JSX.Element {
  const { ai, onAi } = props
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)

  const run = async (tag: string, fn: () => Promise<AiStatus>): Promise<boolean> => {
    setBusy(tag)
    setError(null)
    setSaved(false)
    try {
      onAi(await fn())
      return true
    } catch (e) {
      setError(errMsg(e))
      return false
    } finally {
      setBusy(null)
    }
  }

  const saveKey = async (e: FormEvent): Promise<void> => {
    e.preventDefault()
    if (!key.trim()) return
    if (await run('key', () => window.ssg.aiSetApiKey('anthropic', key.trim()))) {
      setKey('')
      setSaved(true)
    }
  }

  return (
    <div className="card">
      <h2>
        <Bot size={18} /> AI engine
      </h2>
      {!ai && (
        <div className="state-row">
          <Loader2 size={15} className="spin" /> Checking available engines…
        </div>
      )}
      {ai && ai.engines.length === 0 && <div className="muted">No AI engines were detected.</div>}
      {ai?.engines.map((e) => {
        const isActive = ai.activeId === e.id
        return (
          <div className="status-row" key={e.id}>
            <div>
              <div>
                {e.label} {isActive && <span className="pill ok">Active</span>}
              </div>
              <div className="small muted">
                <span className={'pill ' + (e.available ? 'ok' : 'warn')} style={{ marginRight: 6 }}>
                  {e.available ? 'Available' : 'Unavailable'}
                </span>
                {e.detail}
              </div>
            </div>
            <button
              className="btn sm"
              disabled={!e.available || isActive || !!busy}
              onClick={() => void run(e.id, () => window.ssg.aiUse(e.id))}
            >
              {busy === e.id && <Loader2 size={13} className="spin" />} {isActive ? 'In use' : 'Use this'}
            </button>
          </div>
        )
      })}
      <form onSubmit={(e) => void saveKey(e)} style={{ marginTop: 14 }}>
        <label className="field">
          <span>
            <KeyRound size={13} style={{ verticalAlign: '-2px' }} /> Anthropic API key
          </span>
          <div className="row">
            <input
              className="input grow"
              type="password"
              value={key}
              onChange={(e) => setKey(e.target.value)}
              placeholder="sk-ant-…"
              autoComplete="off"
              spellCheck={false}
            />
            <button className="btn" type="submit" disabled={!key.trim() || !!busy}>
              {busy === 'key' && <Loader2 size={13} className="spin" />} Save key
            </button>
          </div>
        </label>
        <div className="hint-text">Used for grading, the tutor, mock interviews and Pack Studio when the Anthropic engine is selected.</div>
      </form>
      {saved && <div className="banner ok">API key saved.</div>}
      {error && (
        <div className="banner err" role="alert">
          {error}
        </div>
      )}
    </div>
  )
}
