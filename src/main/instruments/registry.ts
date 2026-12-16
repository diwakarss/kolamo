// Main-process registry of native instruments. One module per instrument (src/main/instruments/<id>.ts) exports a
// MainInstrument; src/main/instruments/index.ts registers it. No Electron imports: runs in plain Node tests.
import type { InstrumentInfo, InstrumentItem, NativeInstrumentId, Pack, PointVerdict, ValidationIssue } from '../../shared/pack'
import type { Llm } from '../study/llm'

/** What an instrument's grader returns. grading.ts turns it into a GradeOutcome and records progress when a score was produced. */
export interface GradeCore {
  score: number
  feedbackMd: string
  points?: PointVerdict[]
  /** Instrument-specific result for the Result view (per-test results, expected value, overlap ...). */
  detail?: unknown
  gradedBy: 'auto' | 'ai' | 'self'
  /** Overrides the default pass mark (score >= 0.7), e.g. a canvas task that passes at its own passScore. */
  pass?: boolean
  /** Set when no score was produced (AI judge unavailable, bad evidence). The outcome is NOT recorded and the UI offers a self-check. */
  error?: string
}

export interface GradeCtx {
  pack: Pack
  llm: Llm
  packId: string
  /** 0..1, present when the learner scored themselves against the rubric. */
  selfScore?: number
}

export interface MainInstrument {
  id: NativeInstrumentId
  info: InstrumentInfo
  /**
   * Text for the Pack Studio prompt: the config schema and one complete example item (JSON). Shown to the model when it
   * writes items for this instrument. Keep it short and exact; the example must pass validateConfig.
   */
  promptGuide: string
  /** Validate and normalise an item's `config`. `ok` is the cleaned config, or null when it cannot be used. `where` prefixes issue locations. */
  validateConfig(config: unknown, where: string): { ok: unknown | null; issues: ValidationIssue[] }
  /** Grade one submission. Throw for a malformed submission (the answer call rejects); return `error` for "could not grade". */
  grade(item: InstrumentItem, submission: unknown, ctx: GradeCtx): Promise<GradeCore>
}

const instruments = new Map<string, MainInstrument>()

export function registerInstrument(i: MainInstrument): void {
  instruments.set(i.id, i)
}

/** Test only: lets a test simulate a build that lacks an instrument. Returns the removed entry so it can be put back. */
export function unregisterInstrumentForTests(id: string): MainInstrument | undefined {
  const i = instruments.get(id)
  instruments.delete(id)
  return i
}

export function getInstrument(id: string): MainInstrument | undefined {
  return instruments.get(id)
}

/** Registered instruments in the order of the native id list. */
export function catalog(): InstrumentInfo[] {
  return [...instruments.values()].map((i) => i.info)
}

export function registeredIds(): string[] {
  return [...instruments.keys()]
}
