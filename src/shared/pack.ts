// FROZEN CONTRACT for the pack system. Every module builds against this file.
// Do not change shapes without updating docs/PRODUCT.md and every consumer.
// The legacy SQL sandbox contract stays in ./ipc.ts (window.ssg) and is used only by packs
// that declare the "sql" capability.

export const APP_NAME = 'Kolamo' // product name (from kolam, the dot-and-line pattern in the logo). Single place to rename.
export const PACK_SCHEMA_VERSION = 1

// ───────────────────────── Pack content ─────────────────────────

export type PackGoal = 'interview' | 'skill' | 'exam' | 'general'
export type PackOrigin = 'builtin' | 'generated' | 'imported' | 'manual'
export type Capability = 'sql' // packs listing "sql" get the query sandbox and sql items
export type Difficulty = 'basic' | 'intermediate' | 'advanced' | 'expert'

export interface SourceRef {
  title: string
  url: string
  /** null = never checked; true = fetched OK at checkedAt; false = fetch failed. */
  reachable: boolean | null
  checkedAt?: string // ISO
}

export interface PackModule {
  id: string // slug, unique in pack
  title: string
  summary: string
  order: number
}

export interface PackLesson {
  id: string // slug, unique in pack
  moduleId: string
  order: number
  title: string
  minutes: number // estimated reading time
  difficulty: Difficulty
  bodyMd: string // GitHub-flavoured markdown; fenced ```mermaid blocks render as diagrams
  keyPoints: string[] // 3-6 one-line takeaways, shown as a summary box and used for review
  sources: SourceRef[] // where the facts come from; empty = "unsourced" badge
  /** true once the learner (or a source check) has confirmed the lesson. AI-generated lessons start false. */
  verified: boolean
  /** Legacy SQL lessons only. */
  sqlExamples?: { title: string; sql: string; tsql?: string; note?: string }[]
  legacyDiagram?: string
}

export type ItemType = 'recall' | 'mcq' | 'explain' | 'diagnose' | 'sequence' | 'sql' | 'instrument'
/** The five knowledge item types Pack Studio can write directly. */
export type KnowledgeItemType = Exclude<ItemType, 'sql' | 'instrument'>

// ───────────────────────── Instruments (phase 4; see docs/INSTRUMENTS.md) ─────────────────────────

export type NativeInstrumentId = 'sql' | 'numeric' | 'code' | 'canvas' | 'procedure' | 'practice-log'
export type InstrumentId = NativeInstrumentId | `custom:${string}`

export interface InstrumentUse {
  id: InstrumentId
  /** Why the pack uses it; shown on the pack overview and in the Studio outline. */
  purpose: string
}

export interface CustomInstrument {
  id: `custom:${string}`
  title: string
  description: string
  /** Complete HTML document (inline CSS and JS only). Max 200 KB. */
  html: string
  grading: 'computed' | 'judged' | 'self'
  /** How it was made, for the trust badge. */
  origin: 'generated' | 'manual'
  /** The instruction it was generated from, so it can be regenerated or amended. */
  spec?: string
  /** Plain-language field list of the `config` the tool accepts, with types and one example (written by the generator or the author). */
  configGuide?: string
  /** Example configs (same top-level keys and types as every item's config). The live check runs the tool with each. */
  exampleConfigs?: unknown[]
  /** Result of the live check in a hidden sealed frame; absent when it was never checked (shown as "unverified"). */
  verified?: CustomToolCheck
  /** Up to 3 previous versions, newest first, so a change can be reverted. Maintained by the pack store. */
  history?: CustomInstrumentVersion[]
}

export interface CustomToolCheck { at: string; ok: boolean; notes: string[] }

/** A previous version of a custom instrument (everything a revert restores). */
export interface CustomInstrumentVersion {
  at: string
  /** Why it was replaced (the learner's note) or how this version was made. */
  note?: string
  title: string
  description: string
  html: string
  grading: CustomInstrument['grading']
  configGuide?: string
  exampleConfigs?: unknown[]
  verified?: CustomToolCheck
}

/** Options of generateInstrument for a NEW tool (and for the preview flow of Studio's "Add a tool"). */
export interface GenerateInstrumentOptions {
  title?: string
  grading?: CustomInstrument['grading']
  /** Do not save: the finished job carries the tool in `job.instrument` so the learner can try it before accepting. */
  preview?: boolean
  /** With preview: amend this not-yet-saved tool instead of a saved one. */
  base?: CustomInstrument
}

/** Main asks the renderer to live-check a tool document in a hidden sealed frame (channel `study:verify-tool`). */
export interface ToolVerifyRequest {
  id: string
  html: string
  configs: unknown[]
  grading: CustomInstrument['grading']
  /** Frame widths to try (default [360, 900]). */
  widths?: number[]
}
export interface ToolVerifyResult { ok: boolean; notes: string[]; failures: string[] }
/** The renderer's answers: first an ack (so main knows a window is listening), then the result. */
export interface ToolVerifyResponse { id: string; ack?: boolean; result?: ToolVerifyResult }

/** Item-plan key for instrument items in an outline module: `instrument:<id>`. */
export type InstrumentPlanKey = `instrument:${InstrumentId}`

interface ItemBase {
  id: string // unique in pack
  moduleId: string
  lessonId?: string
  difficulty: Difficulty
  tags: string[]
  title: string // short label for lists
}

/** Flash card. Self-graded (again / hard / good / easy). */
export interface RecallItem extends ItemBase { type: 'recall'; promptMd: string; answerMd: string }

/** Multiple choice; one or more correct. Auto-graded. */
export interface McqItem extends ItemBase {
  type: 'mcq'
  promptMd: string
  choices: string[]
  correct: number[] // indexes into choices
  explainMd: string
}

export interface RubricPoint { point: string; weight: number } // weights are relative, any positive number

/** Open answer to an interview-style or conceptual question. AI-graded against the rubric; self-graded when no AI. */
export interface ExplainItem extends ItemBase {
  type: 'explain'
  promptMd: string
  rubric: RubricPoint[] // 3-7 points a strong answer covers
  modelAnswerMd: string
  followUps: string[] // probing questions an interviewer would ask next
  /** true = the answer depends on the learner's own experience; grade structure and specificity, not facts. */
  personal: boolean
}

/** Read an artifact (log, error, ticket, code, config) and say what is wrong / what to do. */
export interface DiagnoseItem extends ItemBase {
  type: 'diagnose'
  artifact: { kind: 'log' | 'error' | 'ticket' | 'code' | 'config' | 'output'; language?: string; text: string }
  questionMd: string
  expectedFindings: RubricPoint[] // what a correct diagnosis identifies
  askFor: string[] // further information a good engineer would request
  modelAnswerMd: string
}

/** Put steps in the right order. Auto-graded. */
export interface SequenceItem extends ItemBase { type: 'sequence'; promptMd: string; steps: string[]; explainMd: string } // steps stored in CORRECT order

/** SQL exercise, graded by running against the sandbox. Requires the "sql" capability. */
export interface SqlItem extends ItemBase {
  type: 'sql'
  kind: 'exercise' | 'scenario'
  promptMd: string
  hint: string
  solution: { pglite: string; mssql: string }
  orderMatters: boolean
  explainMd: string
}

/** One generic item type carries every instrument except the knowledge types and legacy sql. */
export interface InstrumentItem extends ItemBase {
  type: 'instrument'
  instrument: InstrumentId
  promptMd: string
  /** Instrument-specific task definition; validated by the instrument. */
  config: unknown
  /** For judged / self grading and for the feedback view. */
  rubric?: RubricPoint[]
  modelAnswerMd?: string
  explainMd?: string
}

export type PackItem = RecallItem | McqItem | ExplainItem | DiagnoseItem | SequenceItem | SqlItem | InstrumentItem

// ───────────────────────── Tabs ─────────────────────────
// A pack shows a tab only when it has something for it (src/shared/tabs.ts). It can also carry pages of its own.

export type PackSectionId = 'learn' | 'practise' | 'review' | 'interview' | 'reference' | 'notes' | 'sandbox'
export type PackTabId = PackSectionId | `page:${string}`
/** One entry of manifest.tabs. `label` renames a section (a page is named by its title); `hidden` switches a tab off. */
export interface PackTabDef { id: PackTabId; label?: string; hidden?: boolean }
/** A page that belongs to this pack alone and gets its own tab, e.g. "Recipes" or "Timeline". */
export interface PackPage {
  id: string // slug, unique in pack
  title: string // the tab's name
  bodyMd: string
}

export interface CheatEntry { section: string; term: string; meaningMd: string; example?: string }

export interface PackManifest {
  schema: number // PACK_SCHEMA_VERSION
  id: string // slug; folder name
  title: string
  subtitle: string
  description: string
  goal: PackGoal
  origin: PackOrigin
  capabilities: Capability[]
  /** Tools the pack uses and why. Default []. `capabilities: ['sql']` implies the sql instrument (see packInstruments). */
  instruments: InstrumentUse[]
  accent: string // CSS colour used for the pack card and progress ring, e.g. "#4f7cff"
  icon: string // lucide-react icon name, e.g. "Database", "Cpu", "BookOpen"
  createdAt: string
  updatedAt: string
  version: number // bumped on every content edit
  /** The brief the pack was generated from (Pack Studio). Absent for builtin packs. */
  brief?: PackBrief
  modules: PackModule[]
  /** Order, names and visibility of the pack's tabs. Absent = the usual order, showing what the pack has. */
  tabs?: PackTabDef[]
}

/** A whole pack as held in memory / exported to a single .studypack.json file. */
export interface Pack {
  manifest: PackManifest
  lessons: PackLesson[]
  items: PackItem[]
  cheatsheet: CheatEntry[]
  /** Pack-owned custom instruments (stored as widgets.json, included in exports). Default []. */
  customInstruments: CustomInstrument[]
  /** The pack's own pages (stored as pages.json, included in exports). Absent when it has none. */
  pages?: PackPage[]
}

/** Lightweight row for the library screen. */
export interface PackSummary {
  manifest: PackManifest
  counts: { lessons: number; items: number; byType: Record<ItemType, number> }
  progress: PackProgressSummary
}

// ───────────────────────── Progress & spaced review ─────────────────────────

export type ReviewGrade = 'again' | 'hard' | 'good' | 'easy'

export interface ItemState {
  itemId: string
  attempts: number
  lastScore: number | null // 0..1
  bestScore: number | null
  lastAttemptAt: string | null
  // SM-2 style scheduling
  ease: number // starts 2.5, floor 1.3
  intervalDays: number // 0 = learning
  dueAt: string | null // ISO date; null = never seen
  lapses: number
}

export interface PackProgress {
  packId: string
  lessonsRead: string[]
  items: Record<string, ItemState>
  lastStudiedAt: string | null
}

export interface ModuleReadiness { moduleId: string; lessonsRead: number; lessonsTotal: number; itemsSeen: number; itemsTotal: number; mastery: number /* 0..1, mean bestScore over all items, unseen = 0 */ }

export interface PackProgressSummary {
  lessonsRead: number
  lessonsTotal: number
  itemsSeen: number
  itemsTotal: number
  dueNow: number // items with dueAt <= now
  mastery: number // 0..1
  readiness: number // 0..1 = 0.3 * lessons fraction + 0.7 * mastery; with only lessons or only items, that part alone
  modules: ModuleReadiness[]
  lastStudiedAt: string | null
}

export interface DailyStats { date: string /* YYYY-MM-DD local */; minutes: number; itemsAnswered: number; lessonsRead: number }
export interface StudyStats { streakDays: number; today: DailyStats; last30: DailyStats[]; dailyGoalMinutes: number }

// ───────────────────────── Answering & grading ─────────────────────────

export type AnswerPayload =
  | { type: 'recall'; grade: ReviewGrade }
  | { type: 'mcq'; selected: number[] }
  | { type: 'explain'; text: string; selfScore?: number /* 0..1, used when no AI engine */ }
  | { type: 'diagnose'; text: string; selfScore?: number }
  /**
   * order[k]    = ORIGINAL index (into item.steps, which are stored in the correct order) of the step the learner
   *               placed at position k in their final arrangement. A perfect answer is [0, 1, 2, ...]. Must be a
   *               permutation of 0..steps.length-1 or the call rejects.
   * shownOrder[k] = original index of the step that was SHOWN at position k before the learner moved anything
   *               (the shuffle). Informational only; grading never reads it.
   * Score = longest run of steps already in correct relative order / steps.length (src/shared/sequence.ts).
   */
  | { type: 'sequence'; order: number[]; shownOrder: number[] }
  | { type: 'sql'; sql: string }
  /** Instrument-specific submission (validated by the instrument); selfScore is used when the grader asked for a self-check. */
  | { type: 'instrument'; instrument: InstrumentId; submission: unknown; selfScore?: number }

export interface PointVerdict { point: string; verdict: 'covered' | 'partial' | 'missed'; note: string }

export interface GradeOutcome {
  itemId: string
  score: number // 0..1
  pass: boolean // score >= 0.7 (recall: grade != 'again')
  gradedBy: 'auto' | 'ai' | 'self'
  feedbackMd: string
  points?: PointVerdict[] // explain / diagnose / instrument rubrics
  /** Instrument-specific result (per-test results, expected value, geometric overlap ...). */
  detail?: unknown
  followUp?: string // one probing follow-up question the tutor suggests
  state: ItemState // updated scheduling state
  error?: string // AI grading failed; outcome fell back to self/ungraded
}

// ───────────────────────── Mock interview ─────────────────────────

export interface InterviewConfig {
  packId: string
  moduleIds: string[] // empty = all
  questionCount: number // 3..15
  minutesPerQuestion: number // soft timer shown to the learner
  includeFollowUps: boolean
  focusWeak: boolean // weight selection toward low mastery
  persona: 'recruiter' | 'technical' | 'hiring-manager'
}

export interface InterviewTurn {
  index: number
  itemId: string | null // null for an AI-generated follow-up
  questionMd: string
  isFollowUp: boolean
  answer: string | null
  outcome: Pick<GradeOutcome, 'score' | 'feedbackMd' | 'points' | 'gradedBy'> | null
  secondsTaken: number | null
}

export interface InterviewSession {
  id: string
  config: InterviewConfig
  startedAt: string
  endedAt: string | null
  turns: InterviewTurn[]
  current: number // index into turns of the question awaiting an answer; == turns.length when finished
  report: InterviewReport | null
}

export interface InterviewReport {
  overall: number // 0..1
  byModule: { moduleId: string; score: number; questions: number }[]
  strengths: string[]
  gaps: string[]
  drillItemIds: string[] // items to practise next
  summaryMd: string
}

// ───────────────────────── Pack Studio (in-app authoring) ─────────────────────────

export type Depth = 'quick' | 'standard' | 'deep' // ~2h / ~8h / ~20h of study

export interface PackBrief {
  topic: string // "Supporting AI and developer tools at Intel"
  goal: PackGoal
  /** Free text the learner pastes: a job posting, syllabus, notes, a list of things to cover. */
  material: string
  /** Pages to ground the content in. The app fetches them in the main process. */
  urls: string[]
  level: 'new' | 'some' | 'experienced' // what the learner already knows
  depth: Depth
  deadline?: string // ISO date, optional ("interview on ...")
  emphasis: string // optional steer: "more practice than theory", "focus on troubleshooting"
}

export interface OutlineLesson { title: string; summary: string; minutes: number }
export interface OutlineModule {
  id: string
  title: string
  summary: string
  lessons: OutlineLesson[]
  /** How many items to write: a knowledge type, or `instrument:<id>` for instrument items. */
  itemPlan: Partial<Record<KnowledgeItemType | InstrumentPlanKey, number>>
}
export interface OutlineCustomSpec { id: string; title: string; spec: string; grading: CustomInstrument['grading'] }
export interface PackOutline {
  title: string
  subtitle: string
  description: string
  icon: string
  accent: string
  modules: OutlineModule[]
  /** Instruments the pack should use, each with a one-line purpose. */
  instruments: InstrumentUse[]
  /** Custom instruments to generate when no native instrument fits. */
  customSpecs: OutlineCustomSpec[]
  /**
   * The tabs this pack should have, in order. Sections left out are not written. Absent (older outlines) = every section.
   * Review and Notes are never listed: they follow from the pack.
   */
  tabs?: OutlineTab[]
}
/** A section ('learn', 'practise', 'interview', 'reference') or a page to write; `summary` says what the page holds. */
export interface OutlineTab { id: PackTabId; label: string; summary?: string }

export type JobKind = 'outline' | 'generate' | 'extend' | 'more-items' | 'regenerate-lesson' | 'verify-sources' | 'instrument'
export type JobState = 'queued' | 'running' | 'done' | 'failed' | 'cancelled'

export interface StudioStep { key: string; label: string; state: 'pending' | 'running' | 'done' | 'failed'; detail?: string }

export interface StudioJob {
  id: string
  kind: JobKind
  packId: string | null // null until a draft pack exists
  title: string
  state: JobState
  steps: StudioStep[]
  progress: number // 0..1
  startedAt: string
  endedAt: string | null
  error?: string
  /** Set when kind === 'outline' and the job is done. */
  outline?: PackOutline
  /** Set when kind === 'instrument' was started in preview mode and finished: the tool, not yet saved into the pack. */
  instrument?: CustomInstrument
}

export interface FetchedSource { url: string; ok: boolean; title: string; chars: number; error?: string }

export interface ValidationIssue { severity: 'error' | 'warning'; where: string; message: string }

// ───────────────────────── Instrument support types ─────────────────────────

export interface PracticeEntry { id: string; itemId: string; at: string; photoIds: string[]; notes: string; score: number | null; feedbackMd: string }

export interface InstrumentInfo {
  id: NativeInstrumentId
  title: string
  description: string
  grading: 'computed' | 'compared' | 'judged' | 'self'
  goodFor: string[]
}

// ───────────────────────── Private notes ─────────────────────────

/** Learner's own material. Stored outside the pack folder and NEVER included in exports. */
export interface Story { id: string; title: string; situation: string; action: string; result: string; tags: string[]; updatedAt: string }
export interface PrivateNotes { packId: string; notesMd: string; stories: Story[] }

// ───────────────────────── Tutor ─────────────────────────

export interface StudyTutorRequest {
  packId: string
  question: string
  lessonId?: string
  itemId?: string
  /** Learner's draft answer or pasted text to discuss. */
  context?: string
}

// ───────────────────────── Settings ─────────────────────────

export interface AppSettings {
  theme: 'system' | 'light' | 'dark'
  dailyGoalMinutes: number
  onboarded: boolean
  lastPackId: string | null
  /** Model hints for Pack Studio; engines ignore what they do not support. */
  generationModel: string | null
}

// ───────────────────────── Bridge ─────────────────────────
// Exposed on window.study by the preload. IPC channel = "study:" + method name.
// Long-running work reports progress on the "study:job" event channel (payload: StudioJob).

export interface StudyApi {
  // Library
  listPacks(): Promise<PackSummary[]>
  getPack(packId: string): Promise<Pack>
  deletePack(packId: string): Promise<PackSummary[]> // builtin packs cannot be deleted (rejects)
  duplicatePack(packId: string, newTitle: string): Promise<PackSummary> // editable copy (origin 'manual')
  exportPack(packId: string): Promise<{ path: string } | { cancelled: true }> // save dialog, .studypack.json
  importPack(): Promise<PackSummary | { cancelled: true }> // open dialog; validates; id collision -> suffix
  validatePack(packId: string): Promise<ValidationIssue[]>

  // Manual editing (rejects for builtin packs; duplicate first)
  saveManifest(packId: string, patch: Partial<Pick<PackManifest, 'title' | 'subtitle' | 'description' | 'accent' | 'icon' | 'goal' | 'modules' | 'instruments'>>): Promise<Pack>
  saveLesson(packId: string, lesson: PackLesson): Promise<Pack> // upsert by id
  deleteLesson(packId: string, lessonId: string): Promise<Pack>
  saveItem(packId: string, item: PackItem): Promise<Pack> // upsert by id
  deleteItem(packId: string, itemId: string): Promise<Pack>
  saveCheatsheet(packId: string, entries: CheatEntry[]): Promise<Pack>
  /** Saves the tab list and the pack's own pages together. */
  saveTabs(packId: string, tabs: PackTabDef[], pages: PackPage[]): Promise<Pack>
  createEmptyPack(title: string, goal: PackGoal): Promise<PackSummary>

  // Instruments (see docs/INSTRUMENTS.md)
  /** Stores a practice photo under private/<packId>/media (png/jpeg/webp, max 8 MB). Never exported. */
  savePracticePhoto(packId: string, dataUrl: string): Promise<{ id: string }>
  getPracticePhoto(packId: string, id: string): Promise<string | null> // data URL
  listPracticeLog(packId: string): Promise<PracticeEntry[]> // newest first
  /** Deletes one practice log entry and the photos only it used. */
  deletePracticeEntry(packId: string, entryId: string): Promise<{ removedPhotos: number }>
  saveCustomInstrument(packId: string, inst: CustomInstrument): Promise<Pack>
  /** Rejects while items use the tool, unless `deleteItems` is true (then those items are deleted with it). */
  deleteCustomInstrument(packId: string, id: string, deleteItems?: boolean): Promise<Pack>
  /** Restores the newest previous version of a custom instrument (from its `history`). */
  revertCustomInstrument(packId: string, id: string): Promise<Pack>
  /** Renderer side of the live check: answer a `study:verify-tool` request (ack first, then the result). */
  verifyToolResult(res: ToolVerifyResponse): Promise<void>
  /** Pack Studio writes (or amends) a custom instrument. */
  generateInstrument(packId: string, spec: string, amendOf?: string, opts?: GenerateInstrumentOptions): Promise<StudioJob>
  /** Native instruments with descriptions, for Studio and the editor. */
  instrumentCatalog(): Promise<InstrumentInfo[]>
  /** Working state of an item (an unfinished drawing, a custom widget's state). JSON, max 50 KB. Stored in progress/<packId>-scratch.json. */
  saveItemScratch(packId: string, itemId: string, state: unknown): Promise<void>
  getItemScratch(packId: string, itemId: string): Promise<unknown | null>

  // Progress
  getProgress(packId: string): Promise<PackProgress>
  markLessonRead(packId: string, lessonId: string, read: boolean): Promise<PackProgressSummary>
  setLessonVerified(packId: string, lessonId: string, verified: boolean): Promise<Pack>
  answer(packId: string, itemId: string, payload: AnswerPayload): Promise<GradeOutcome>
  dueItems(packId: string, limit: number): Promise<string[]> // item ids, most overdue first, then unseen
  resetProgress(packId: string): Promise<PackProgressSummary>
  stats(): Promise<StudyStats>
  logStudyTime(packId: string, seconds: number): Promise<StudyStats>

  // Mock interview
  startInterview(config: InterviewConfig): Promise<InterviewSession>
  answerInterview(sessionId: string, answer: string, secondsTaken: number): Promise<InterviewSession> // grades, may insert a follow-up, advances
  skipInterviewQuestion(sessionId: string): Promise<InterviewSession>
  finishInterview(sessionId: string): Promise<InterviewSession> // builds the report
  listInterviews(packId: string): Promise<InterviewSession[]> // newest first, finished only
  getInterview(sessionId: string): Promise<InterviewSession | null> // any session, finished or not; null when unknown (resume)

  // Tutor
  tutor(req: StudyTutorRequest): Promise<{ text: string; error?: string }>

  // Pack Studio
  fetchSources(urls: string[]): Promise<FetchedSource[]>
  draftOutline(brief: PackBrief): Promise<StudioJob> // returns queued job; outline arrives on the job
  generatePack(brief: PackBrief, outline: PackOutline): Promise<StudioJob> // creates the pack, fills module by module
  extendPack(packId: string, request: string): Promise<StudioJob> // add a module on a new sub-topic
  /** type: a knowledge item type, or `instrument:<id>` for items of an instrument the pack uses. */
  moreItems(packId: string, moduleId: string, type: KnowledgeItemType | InstrumentPlanKey, count: number, focus: string): Promise<StudioJob>
  regenerateLesson(packId: string, lessonId: string, instruction: string): Promise<StudioJob>
  verifySources(packId: string): Promise<StudioJob> // re-fetch every source url, update reachable flags
  listJobs(): Promise<StudioJob[]>
  cancelJob(jobId: string): Promise<StudioJob[]>
  onJob(listener: (job: StudioJob) => void): () => void // subscribe; returns unsubscribe
  /** Main asks this window to live-check a custom tool; the listener must answer with verifyToolResult. Returns unsubscribe. */
  onVerifyTool(listener: (req: ToolVerifyRequest) => void): () => void

  // Private notes
  getNotes(packId: string): Promise<PrivateNotes>
  saveNotes(notes: PrivateNotes): Promise<PrivateNotes>

  // Settings
  getSettings(): Promise<AppSettings>
  saveSettings(patch: Partial<AppSettings>): Promise<AppSettings>
  openExternal(url: string): Promise<void>
  revealDataFolder(): Promise<void>
}
