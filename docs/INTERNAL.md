# Internal contract between main-process modules (phase 2)

Two builders work in the main process at the same time. CORE owns storage and scheduling; AI owns grading, interviews, tutor and Pack Studio. They meet only through the functions below. Signatures are fixed; implement exactly these names in the named files.

All paths under `src/main/`. Every module must be testable without Electron: take the data directory from `study/paths.ts`.

## study/paths.ts (CORE)
```ts
export function configureStudyPaths(opts: { dataDir?: string; builtinDir?: string }): void // tests call this
export function dataDir(): string        // userData (lazy electron import), or override
export function builtinPacksDir(): string // <resources>/packs in production, <repo>/resources/packs in dev/tests, or override
```

## study/packStore.ts (CORE) — in addition to the StudyApi functions already stubbed
```ts
export function loadPack(packId: string): Pack                 // throws Error('Pack not found: <id>')
export function isBuiltin(packId: string): boolean
export function packExists(packId: string): boolean
export function uniquePackId(title: string): string            // slug + numeric suffix if taken
/** Create or replace a non-builtin pack on disk atomically. Bumps manifest.updatedAt and version. */
export function writePack(pack: Pack): Pack
/** Mutate a non-builtin pack under a per-pack lock and write it. Rejects for builtin packs. */
export function updatePack(packId: string, fn: (pack: Pack) => void): Pack
export function summarizePack(pack: Pack): PackSummary
```
`updatePack` is what Pack Studio uses to add modules, lessons, items and cheat-sheet entries as they are generated.

## study/validate.ts (CORE)
```ts
export function validatePackData(pack: Pack): ValidationIssue[]
/** Validate fragments coming back from the model before they are merged. `where` prefixes issue locations. */
export function validateLessons(lessons: unknown, moduleIds: string[], where: string): { ok: PackLesson[]; issues: ValidationIssue[] }
export function validateItems(items: unknown, moduleIds: string[], lessonIds: string[], where: string): { ok: PackItem[]; issues: ValidationIssue[] }
export function validateCheatsheet(entries: unknown, where: string): { ok: CheatEntry[]; issues: ValidationIssue[] }
export function validateOutline(outline: unknown): { ok: PackOutline | null; issues: ValidationIssue[] }
```
Validators coerce harmless problems (missing tags -> [], missing difficulty -> 'intermediate', numeric strings) and drop entries that cannot be repaired, reporting each as an issue. `sql` items are rejected in fragments from the model.

## study/progress.ts (CORE)
```ts
export function loadProgress(packId: string): PackProgress
/** Record one graded answer: updates attempts, scores, SM-2 schedule, lastStudiedAt and today's itemsAnswered. Returns the new state. */
export function recordOutcome(packId: string, itemId: string, score: number, opts?: { grade?: ReviewGrade; now?: Date }): ItemState
export function summarize(pack: Pack, progress: PackProgress, now?: Date): PackProgressSummary
/** Pure scheduling function, exported for tests. */
export function schedule(prev: ItemState | undefined, itemId: string, score: number, grade: ReviewGrade | undefined, now: Date): ItemState
```
Scheduling rule: map score to a grade when none is given (>=0.9 easy, >=0.7 good, >=0.5 hard, else again). again: lapses+1, ease-0.2 (floor 1.3), interval 0, due now+10 minutes. hard: ease-0.15, interval max(1, prev*1.2). good: interval 1 if prev 0, 3 if prev 1, else prev*ease. easy: ease+0.15, interval 3 if prev 0, else prev*ease*1.3. dueAt = now + interval days.

## study/settings.ts (CORE)
```ts
export function loadAppSettings(): AppSettings
```

## services/grader.ts (existing, unchanged)
`grade(exerciseId, sql)` grades a legacy SQL exercise. The `sql-server` builtin pack keeps the legacy exercise and scenario ids as item ids, so AI's `answer()` for a `sql` item calls it with the item id and maps `pass` to score 1 or 0.

## engine/registry.ts (existing)
`complete(system, user, timeoutMs?)` runs the active AI engine and throws when none is available. `aiStatus()` reports availability. AI wraps these behind `study/llm.ts`:
```ts
export interface Llm { available(): Promise<boolean>; complete(system: string, user: string, timeoutMs?: number): Promise<string> }
export const GRADE_TIMEOUT_MS = 180_000     // grading, interview, tutor (the default)
export const GENERATE_TIMEOUT_MS = 600_000  // Pack Studio generation calls
export function getLlm(): Llm
export function setLlmForTests(llm: Llm | null): void
```
Every AI feature goes through `getLlm()` so tests inject a fake.

## study/grading.ts (AI)
```ts
export async function answer(packId: string, itemId: string, payload: AnswerPayload): Promise<GradeOutcome> // StudyApi
/** Grade an open answer without recording progress (used by the interview). */
export async function gradeOpenAnswer(item: ExplainItem | DiagnoseItem, text: string, persona?: InterviewConfig['persona']): Promise<Pick<GradeOutcome, 'score' | 'feedbackMd' | 'points' | 'followUp' | 'gradedBy' | 'error'>>
```

## studio/jobs.ts (AI)
```ts
export function enqueue(kind: JobKind, title: string, packId: string | null, steps: StudioStep[], run: (ctx: JobCtx) => Promise<void>): StudioJob
export interface JobCtx { job: StudioJob; step(key: string, state: StudioStep['state'], detail?: string): void; progress(p: number): void; cancelled(): boolean; setPackId(id: string): void; setOutline(o: PackOutline): void }
```
Jobs run one at a time, emit via `study/events.ts` `emitJob`, and are kept in memory for the session.

## Storage layout
As in docs/PRODUCT.md "Storage". Files are written with temp-file + rename. Corrupt or missing files fall back to empty defaults and never throw to the renderer.

## instruments (phase 4a)
`src/main/instruments/registry.ts` (`registerInstrument`, `getInstrument`, `catalog`, `MainInstrument`, `GradeCore`, `GradeCtx`), `index.ts` (the one place instruments are registered), `judge.ts` (`judgeWithRubric`), `custom.ts` (`gradeCustom`). `study/rubric.ts` (`gradeRubric`) is the shared rubric grader; `study/practice.ts` stores photos, the practice log (`appendPracticeEntry`) and scratch state. `grading.ts` dispatches `instrument` items; `validate.ts` validates them (`validateCustomInstrument`, `instrumentUsage`); `packStore.ts` reads and writes `widgets.json` and keeps `manifest.instruments` complete (`ensureInstrumentsListed`). Details: `docs/ADDING-AN-INSTRUMENT.md`.

