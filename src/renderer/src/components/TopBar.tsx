import { Bot, MessageSquare, MessageSquareOff } from 'lucide-react'
import type { AiStatus, DbStatus } from '../../../shared/ipc'
import { TAB_TITLES, type TabId } from '../lib/nav'

export function TopBar(props: {
  tab: TabId
  db: DbStatus | null
  ai: AiStatus | null
  tutorOpen: boolean
  onToggleTutor: () => void
  onSettings: () => void
}): JSX.Element {
  const { tab, db, ai, tutorOpen, onToggleTutor, onSettings } = props
  const mssql = db?.active === 'mssql'
  const engineLabel = !db
    ? 'Connecting…'
    : mssql
      ? `SQL Server · ${db.mssql.server ?? 'unknown server'}`
      : 'Practice engine (Postgres)'
  const engineDot = !db ? '' : mssql ? (db.mssql.connected ? 'ok' : 'err') : db.pglite.ready ? 'ok' : 'warn'
  const activeAi = ai?.engines.find((e) => e.id === ai.activeId)
  return (
    <header className="topbar">
      <span className="topbar-title">{TAB_TITLES[tab]}</span>
      <button className="pill" onClick={onSettings} title="Database engine — open Settings to change">
        <span className={'dot ' + engineDot} aria-hidden="true" />
        {engineLabel}
      </button>
      <button className="pill" onClick={onSettings} title="AI tutor engine — open Settings to change">
        <Bot size={13} aria-hidden="true" />
        {!ai ? 'AI: checking…' : activeAi ? `AI: ${activeAi.label}` : 'AI: not connected'}
        <span className={'dot ' + (!ai ? '' : activeAi?.available ? 'ok' : 'warn')} aria-hidden="true" />
      </button>
      <button
        className="btn ghost sm"
        onClick={onToggleTutor}
        aria-pressed={tutorOpen}
        title="Toggle the AI tutor panel"
      >
        {tutorOpen ? <MessageSquareOff size={15} /> : <MessageSquare size={15} />} Tutor
      </button>
    </header>
  )
}
