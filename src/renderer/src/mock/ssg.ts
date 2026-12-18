// Mock of the legacy window.ssg bridge (SQL sandbox, AI engine status). In-memory, no real database.
import type { AiStatus, DbStatus, Progress, QueryResult, SavedQuery, SsgApi } from '../../../shared/ipc'

const delay = <T,>(v: T, ms = 120): Promise<T> => new Promise((r) => setTimeout(() => r(v), ms))
const params = new URLSearchParams(typeof location !== 'undefined' ? location.search : '')

let ai: AiStatus = params.has('noai')
  ? { activeId: null, engines: [{ id: 'agent-cli:claude', label: 'Claude (CLI subscription)', available: false, detail: 'claude binary not found' }, { id: 'agent-cli:codex', label: 'ChatGPT (your subscription, via Codex CLI)', available: false, detail: 'Codex CLI is not installed. Install it with `npm install -g @openai/codex`, then run `codex login` and choose "Sign in with ChatGPT"' }, { id: 'api:anthropic', label: 'Anthropic API', available: false, detail: 'No API key saved' }, { id: 'local:ollama', label: 'Local model (Ollama)', available: false, detail: 'Ollama is not running' }] }
  : { activeId: 'agent-cli:claude', engines: [{ id: 'agent-cli:claude', label: 'Claude (CLI subscription)', available: true, detail: 'claude 2.1 at /usr/local/bin/claude' }, { id: 'agent-cli:codex', label: 'ChatGPT (your subscription, via Codex CLI)', available: false, detail: 'Codex CLI is not installed. Install it with `npm install -g @openai/codex`, then run `codex login` and choose "Sign in with ChatGPT"' }, { id: 'api:anthropic', label: 'Anthropic API', available: false, detail: 'No API key saved' }, { id: 'local:ollama', label: 'Local model (Ollama)', available: true, detail: 'llama3.1:8b' }] }

let db: DbStatus = { active: 'pglite', mssql: { configured: false, connected: false }, pglite: { ready: true } }
let saved: SavedQuery[] = [{ id: 'q1', name: 'Customers by country', sql: 'SELECT Country, COUNT(*) AS n\nFROM Customers\nGROUP BY Country\nORDER BY n DESC', updatedAt: '2026-12-10T10:00:00Z' }]

function fakeResult(sql: string): QueryResult {
  if (/error|oops/i.test(sql)) return { columns: [], rows: [], rowCount: 0, durationMs: 3, dialect: db.active, error: 'relation "oops" does not exist' }
  const rows = [['Sweden', 7], ['Germany', 5], ['Norway', 5], ['Denmark', 4], ['Finland', 4]]
  return { columns: ['Country', 'n'], rows, rowCount: rows.length, durationMs: 12, dialect: db.active }
}

export const ssgMock: SsgApi = {
  dbStatus: () => delay(db),
  dbConnectMssql: async (cfg) => { db = { ...db, mssql: { configured: true, connected: false, server: cfg.server, database: cfg.database, error: 'Preview mode: no SQL Server available' } }; return delay(db) },
  dbUse: async (d) => { db = { ...db, active: d }; return delay(db) },
  dbReset: () => delay(db),
  runQuery: (sql) => delay([fakeResult(sql)], 180),
  lessons: () => delay([]),
  exercises: () => delay([]),
  cheatSheet: () => delay([]),
  grade: () => Promise.reject(new Error('Preview mode: grading is not available')),
  aiStatus: () => delay(ai),
  aiUse: async (id) => { ai = { ...ai, activeId: id }; return delay(ai) },
  aiSetApiKey: async () => { ai = { ...ai, engines: ai.engines.map((e) => (e.id === 'api:anthropic' ? { ...e, available: true, detail: 'Key saved' } : e)) }; return delay(ai) },
  tutorAsk: () => delay({ text: 'Preview mode tutor.' }),
  savedQueries: () => delay(saved),
  saveQuery: async (q) => { saved = q.id ? saved.map((s) => (s.id === q.id ? { ...s, ...q, id: s.id, updatedAt: new Date().toISOString() } : s)) : [...saved, { id: 'q' + Date.now(), name: q.name, sql: q.sql, updatedAt: new Date().toISOString() }]; return delay(saved) },
  deleteQuery: async (id) => { saved = saved.filter((s) => s.id !== id); return delay(saved) },
  progress: () => delay<Progress>({ completedExercises: [], lessonsRead: [] }),
  markExercise: () => delay<Progress>({ completedExercises: [], lessonsRead: [] }),
  markLesson: () => delay<Progress>({ completedExercises: [], lessonsRead: [] }),
  resetProgress: () => delay<Progress>({ completedExercises: [], lessonsRead: [] })
}
