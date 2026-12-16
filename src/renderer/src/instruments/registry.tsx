// Renderer registry of native instruments. One folder per instrument (src/renderer/src/instruments/<id>/) exports a
// RendererInstrument from its index.ts; src/renderer/src/instruments/index.ts registers it. Heavy instruments lazy-load
// their components with React.lazy so they never reach the main chunk.
import type { ComponentType } from 'react'
import type { GradeOutcome, InstrumentItem, ItemState, NativeInstrumentId, Pack, PointVerdict, ValidationIssue } from '../../../shared/pack'

export interface RunnerProps<C = unknown> {
  pack: Pack
  item: InstrumentItem
  config: C
  /** True while grading, and after the answer is graded (until the learner tries again). */
  disabled: boolean
  /** Hand the learner's work to the grader. `selfScore` (0..1) is for runners that collect a self-rating themselves. */
  onSubmit(submission: unknown, opts?: { selfScore?: number }): void
  /** The learner's scheduling state for this item before this attempt. */
  previous?: ItemState
}

/** A read-only or exploratory view inside a lesson (```instrument blocks). */
export interface EmbedProps<C = unknown> { pack: Pack; config: C; caption?: string }

/** The instrument's part of the item form in the pack editor. */
export interface EditorProps<C = unknown> { pack: Pack; config: C; onChange(config: C): void; issues: ValidationIssue[] }

/** Shown under the runner after grading, instead of the generic result view. */
export interface ResultProps { item: InstrumentItem; outcome: GradeOutcome }

/** What the browser preview (mock) grading returns; the real app uses the main-process grader. */
export interface MockGrade { score: number; /** Overrides the 0.7 pass mark (as GradeCore.pass does in the app). */ pass?: boolean; feedbackMd: string; points?: PointVerdict[]; detail?: unknown; gradedBy: 'auto' | 'ai' | 'self' }

export interface RendererInstrument {
  id: NativeInstrumentId
  title: string
  /** lucide-react icon name (see lib/icons.tsx PackIcon). */
  icon: string
  Runner: ComponentType<RunnerProps<any>> // eslint-disable-line @typescript-eslint/no-explicit-any
  Result?: ComponentType<ResultProps>
  Embed?: ComponentType<EmbedProps<any>> // eslint-disable-line @typescript-eslint/no-explicit-any
  Editor?: ComponentType<EditorProps<any>> // eslint-disable-line @typescript-eslint/no-explicit-any
  /** A valid starting config for a new item (the editor and the "new item" flow). */
  defaultConfig(): unknown
  /** Live check of an item's config in the editor (pure; the same rules the main-process validator applies). Errors block saving. */
  checkConfig?(config: unknown): ValidationIssue[]
  /**
   * Authoring self-test run when the author saves an item: does the item pass its own check (a code solution against
   * its tests, a drawn reference against itself)? Returns the problems found, empty when it is sound. The editor asks
   * "Save anyway?" when there are any; it never blocks silently. May be slow (runs code), so it is only called on save.
   */
  authoringCheck?(config: unknown): Promise<string[]>
  /** "10 quick questions" includes this instrument's items. Only for instruments that are computed and fast. Default false. */
  quick?: boolean
  /** Browser-preview grading (src/renderer/src/mock). Pure and synchronous. Without it the mock grades by completion. */
  mockGrade?(item: InstrumentItem, submission: unknown, selfScore?: number): MockGrade
  /** Browser-preview sample submission, used by the screenshot script and contract tests to answer an item. Optional. */
  sampleSubmission?(item: InstrumentItem): unknown
}

const instruments = new Map<string, RendererInstrument>()

export function registerInstrument(i: RendererInstrument): void {
  instruments.set(i.id, i)
}

export function getInstrument(id: string): RendererInstrument | undefined {
  return instruments.get(id)
}

export function listInstruments(): RendererInstrument[] {
  return [...instruments.values()]
}
