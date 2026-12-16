// Pure helpers for custom tools, shared by main, renderer and tests: structural config checks, the version history cap,
// and the plain-language trust texts. No Electron, no DOM.
import type { CustomInstrument, CustomInstrumentVersion } from './pack'
import { CUSTOM_INSTRUMENT_MAX_BYTES, SCRATCH_MAX_BYTES, jsonSize, validateCustomInstrumentHtml } from './instruments'

/** A tool keeps at most this many previous versions. */
export const CUSTOM_HISTORY_MAX = 3
/** Total size cap of the history, so a pack never balloons (3 x 200 KB would be allowed per version, this caps the sum). */
export const CUSTOM_HISTORY_MAX_BYTES = 450 * 1024
/** At most this many example configs are stored and live-checked. */
export const MAX_EXAMPLE_CONFIGS = 5

type Kind = 'string' | 'number' | 'boolean' | 'array' | 'object' | 'null'
const kindOf = (v: unknown): Kind => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v === 'object' ? 'object' : typeof v === 'string' ? 'string' : typeof v === 'number' ? 'number' : 'boolean')

/**
 * Structural check of an item's config against the tool's example configs: it must be a plain object, use only top-level keys
 * that appear in some example, include every key that appears in ALL examples, and give each key a value of a type that some
 * example gives it (null in an example means "any"). Values are not compared. Returns messages (empty = fits).
 */
export function configShapeIssues(config: unknown, examples: unknown[] | undefined): string[] {
  const ex = (examples ?? []).filter((e) => e !== null && typeof e === 'object' && !Array.isArray(e)) as Record<string, unknown>[]
  if (!ex.length) return [] // nothing to compare with
  if (config === null || typeof config !== 'object' || Array.isArray(config)) return ['config must be a JSON object like the tool\'s examples']
  const c = config as Record<string, unknown>
  const out: string[] = []
  const allKeys = new Set(ex.flatMap((e) => Object.keys(e)))
  const common = [...allKeys].filter((k) => ex.every((e) => k in e))
  for (const k of common) if (!(k in c)) out.push(`config is missing "${k}" (every example has it)`)
  for (const [k, v] of Object.entries(c)) {
    if (!allKeys.has(k)) {
      out.push(`config has "${k}", which the tool's examples do not use (known fields: ${[...allKeys].join(', ')})`)
      continue
    }
    const kinds = new Set(ex.filter((e) => k in e).map((e) => kindOf(e[k])))
    if (kinds.has('null')) continue
    if (!kinds.has(kindOf(v))) out.push(`config.${k} should be ${[...kinds].join(' or ')}, not ${kindOf(v)}`)
  }
  return out
}

/** The size of a stored version in bytes (html plus the small fields). */
const versionBytes = (v: CustomInstrumentVersion): number => v.html.length + (jsonSize({ ...v, html: '' }) ?? 0)

/** Snapshot of the current state of a tool, to push onto its history before it is replaced. */
export function versionOf(inst: CustomInstrument, note: string | undefined, at: string = new Date().toISOString()): CustomInstrumentVersion {
  return {
    at, ...(note ? { note: note.slice(0, 300) } : {}),
    title: inst.title, description: inst.description, html: inst.html, grading: inst.grading,
    ...(inst.configGuide ? { configGuide: inst.configGuide } : {}),
    ...(inst.exampleConfigs ? { exampleConfigs: inst.exampleConfigs } : {}),
    ...(inst.verified ? { verified: inst.verified } : {})
  }
}

/** Newest first; keeps at most CUSTOM_HISTORY_MAX versions and at most CUSTOM_HISTORY_MAX_BYTES in total (oldest dropped first). */
export function capHistory(history: CustomInstrumentVersion[] | undefined): CustomInstrumentVersion[] {
  const out = (history ?? []).slice(0, CUSTOM_HISTORY_MAX)
  let total = out.reduce((n, v) => n + versionBytes(v), 0)
  while (out.length > 1 && total > CUSTOM_HISTORY_MAX_BYTES) total -= versionBytes(out.pop()!)
  if (out.length === 1 && total > CUSTOM_HISTORY_MAX_BYTES) return []
  return out
}

export type VerifiedState = 'verified' | 'failed' | 'unverified'
export const verifiedState = (inst: Pick<CustomInstrument, 'verified'>): VerifiedState => (!inst.verified ? 'unverified' : inst.verified.ok ? 'verified' : 'failed')

export const GRADING_PLAIN: Record<CustomInstrument['grading'], string> = {
  computed: 'The tool works out your score itself, by a fixed rule.',
  judged: 'The tool writes down what you did, and an AI engine (or you, if none is connected) judges it against a rubric.',
  self: 'You rate your own result when you finish.'
}

export const SEALED_PLAIN = 'Runs sealed: no internet, no files, no access to your notes or the rest of the app. It can only show you things and report your result.'

export interface ToolDraft { html: string; configGuide?: string; exampleConfigs?: unknown[] }

/**
 * Everything about a tool that can be checked without a browser, phrased as instructions to whoever writes it (the model in
 * a repair prompt, or the author in the editor): the document scan and size, the SDK calls, the config contract.
 */
export function toolDocumentProblems(p: ToolDraft, grading: CustomInstrument['grading']): string[] {
  const out: string[] = []
  const examples = p.exampleConfigs ?? []
  if (!p.configGuide?.trim()) out.push('configGuide is empty: describe every config field with its type and give an example.')
  if (!examples.length) out.push('exampleConfigs is empty: give 3 example configs.')
  else {
    examples.forEach((e, i) => {
      if (e === null || typeof e !== 'object' || Array.isArray(e)) out.push(`exampleConfigs[${i}] must be a JSON object.`)
      else if (jsonSize(e) === null || (jsonSize(e) as number) > SCRATCH_MAX_BYTES) out.push(`exampleConfigs[${i}] is not plain JSON or is too large.`)
    })
    const first = examples[0]
    if (first && typeof first === 'object' && !Array.isArray(first)) {
      examples.slice(1).forEach((e, i) => {
        for (const m of configShapeIssues(e, [first])) out.push(`exampleConfigs[${i + 1}] differs from exampleConfigs[0]: ${m}. All examples must use the same top-level keys and value types.`)
      })
    }
  }
  const bytes = new TextEncoder().encode(p.html).length
  if (bytes > CUSTOM_INSTRUMENT_MAX_BYTES) out.push(`The document is ${Math.round(bytes / 1024)} KB; the limit is ${CUSTOM_INSTRUMENT_MAX_BYTES / 1024} KB. Make it much smaller.`)
  for (const i of validateCustomInstrumentHtml(p.html)) if (i.severity === 'error') out.push(`${i.where}: ${i.message}`)
  if (!/\btool\.submit\s*\(/.test(p.html)) out.push('The document never calls tool.submit(...), so the learner can never finish.')
  if (!/\btool\.onInit\s*\(/.test(p.html)) out.push('The document never calls tool.onInit(...), so it cannot read its config.')
  if (grading === 'computed') {
    if (!/\bscore\s*:/.test(p.html)) out.push("grading is 'computed' but tool.submit is never given a score.")
    if (!/\btool\.selfTest\s*=/.test(p.html)) out.push("grading is 'computed' so the tool must define tool.selfTest (known-right answer scores 1, known-wrong scores 0).")
  }
  return out
}
