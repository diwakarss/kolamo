// Single source of truth for the main <-> renderer contract. Every module builds against this.
export type Dialect = 'mssql' | 'pglite'
export type Level = 'basic' | 'intermediate' | 'advanced' | 'expert'

export interface QueryResult {
  columns: string[]
  rows: unknown[][]
  rowCount: number
  durationMs: number
  dialect: Dialect
  error?: string // set when the statement failed; columns/rows are then empty
}

export interface MssqlConfig {
  server: string // e.g. "localhost\\SQLEXPRESS" or "(localdb)\\MSSQLLocalDB"
  database: string // default "SqlGuide"
  port?: number
  user?: string
  password?: string
  trusted?: boolean // Windows authentication
  encrypt?: boolean
}

export interface DbStatus {
  active: Dialect
  mssql: { configured: boolean; connected: boolean; server?: string; database?: string; error?: string }
  pglite: { ready: boolean; error?: string }
}

export interface LessonExample { title: string; sql: string; tsql?: string; note?: string }
export interface Lesson {
  id: string // e.g. "joins-inner"
  module: string // e.g. "3. Joins"
  order: number
  level: Level
  title: string
  bodyMd: string // markdown
  examples: LessonExample[] // sql = portable/Postgres form, tsql = SQL Server form when it differs
  diagram?: 'schema' | 'join-inner' | 'join-left' | 'join-full' | 'join-anti' | 'query-order' | 'window'
}

export interface Exercise {
  id: string
  kind: 'exercise' | 'scenario'
  level: Level
  topic: string // e.g. "joins", "aggregation", "window", "support"
  title: string
  promptMd: string
  hint: string
  solution: { pglite: string; mssql: string } // canonical answers per dialect
  orderMatters: boolean
  explainMd: string // shown after pass / reveal
}

export interface GradeResult { pass: boolean; message: string; expected: QueryResult; actual: QueryResult }

export interface CheatRow { topic: string; tsql: string; postgres: string; note?: string }

export interface AiEngineInfo { id: string; label: string; available: boolean; detail?: string }
export interface AiStatus { activeId: string | null; engines: AiEngineInfo[] }
export interface TutorRequest { question: string; sql?: string; error?: string; lessonId?: string; exerciseId?: string }
export interface TutorReply { text: string; error?: string }

export interface SavedQuery { id: string; name: string; sql: string; updatedAt: string }
export interface Progress { completedExercises: string[]; lessonsRead: string[] }

// Exposed on window.ssg by the preload. IPC channel name = "ssg:" + method name.
export interface SsgApi {
  dbStatus(): Promise<DbStatus>
  dbConnectMssql(cfg: MssqlConfig): Promise<DbStatus>
  dbUse(dialect: Dialect): Promise<DbStatus>
  dbReset(): Promise<DbStatus> // drop + recreate + reseed the practice schema on the active engine
  runQuery(sql: string): Promise<QueryResult[]> // one result per statement batch
  lessons(): Promise<Lesson[]>
  exercises(): Promise<Exercise[]>
  cheatSheet(): Promise<CheatRow[]>
  grade(exerciseId: string, sql: string): Promise<GradeResult>
  aiStatus(): Promise<AiStatus>
  aiUse(engineId: string): Promise<AiStatus>
  aiSetApiKey(provider: 'anthropic', key: string): Promise<AiStatus>
  tutorAsk(req: TutorRequest): Promise<TutorReply>
  savedQueries(): Promise<SavedQuery[]>
  saveQuery(q: { id?: string; name: string; sql: string }): Promise<SavedQuery[]>
  deleteQuery(id: string): Promise<SavedQuery[]>
  progress(): Promise<Progress>
  markExercise(id: string): Promise<Progress>
  markLesson(id: string): Promise<Progress>
  resetProgress(): Promise<Progress> // clears completed exercises + lessons read
}
