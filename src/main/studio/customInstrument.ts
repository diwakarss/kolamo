// Custom tool generation: prompt -> document -> static scan -> live check (hidden sealed frame in the renderer) -> ONE repair
// attempt with the precise failure text -> saved with a verification record. Used by the pack generation step
// (generateCustomForOutline), by StudyApi.generateInstrument (new tool, preview, amend) and by the fake engine tests.
// Spec and contract: docs/CUSTOM-TOOLS.md, docs/INSTRUMENTS.md.
import type { CustomInstrument, GenerateInstrumentOptions, OutlineCustomSpec, PackBrief, PackItem, StudioJob, StudioStep } from '../../shared/pack'
import { configShapeIssues, MAX_EXAMPLE_CONFIGS, toolDocumentProblems } from '../../shared/customTools'
import { slugify } from '../study/validate'
import { GENERATE_TIMEOUT_MS, getLlm } from '../study/llm'
import { isBuiltin, loadPack, packExists, saveCustomInstrument, updatePack } from '../study/packStore'
import { enqueue, type JobCtx } from './jobs'
import { liveCheckTool, type LiveCheck } from './toolVerifier'
import { amendPrompt, parseToolReply, toolPrompt, toolRepairPrompt, type ParsedToolReply, type Prompt, type ToolBrief } from './toolPrompts'

export const NOT_YET = 'Custom tool generation needs an AI engine'

const nowIso = (): string => new Date().toISOString()

// ───────────────────────── steps ─────────────────────────

export const TOOL_PARTS = ['write', 'scan', 'live', 'repair'] as const
type Part = (typeof TOOL_PARTS)[number]
const PART_LABEL: Record<Part, string> = { write: 'Write', scan: 'Scan', live: 'Live check', repair: 'Repair' }

/** The steps one tool adds to a job: its four sub-steps (grouped in the UI by the " · " in their labels), then the tool's own summary step. */
export function toolSteps(stepKey: string, title: string): StudioStep[] {
  return [
    ...TOOL_PARTS.map((p) => ({ key: `${stepKey}:${p}`, label: `${title} · ${PART_LABEL[p]}`, state: 'pending' as const })),
    { key: stepKey, label: `Tool: ${title}`, state: 'pending' }
  ]
}

function ensureStep(ctx: JobCtx, key: string, label: string): void {
  if (!ctx.job.steps.some((s) => s.key === key)) ctx.job.steps.push({ key, label, state: 'pending' })
}

// ───────────────────────── checks ─────────────────────────

export interface ToolCheck {
  /** Everything that must be fixed, phrased for the model. */
  problems: string[]
  staticOk: boolean
  live: LiveCheck | null
}

/** Meta and document checks that need no browser (shared with the pack editor, which runs the same ones as the author types). */
export function staticToolProblems(p: ParsedToolReply, grading: CustomInstrument['grading']): string[] {
  return toolDocumentProblems(p, grading)
}

async function runChecks(p: ParsedToolReply, grading: CustomInstrument['grading'], extraConfigs: unknown[]): Promise<ToolCheck> {
  const problems = staticToolProblems(p, grading)
  if (problems.length) return { problems, staticOk: false, live: null }
  const configs = [...p.exampleConfigs, ...extraConfigs].slice(0, MAX_EXAMPLE_CONFIGS + 3)
  const live = await liveCheckTool({ html: p.html, configs, grading })
  const out: string[] = []
  if (live.available && !live.ok) out.push(...live.failures.map((f) => `Live check: ${f}`))
  return { problems: out, staticOk: true, live }
}

// ───────────────────────── write one tool ─────────────────────────

export interface WriteToolArgs {
  ctx: JobCtx
  /** Step key prefix; sub-steps are `${key}:write|scan|live|repair`. */
  key: string
  topic: string
  id: CustomInstrument['id']
  title: string
  spec: string
  grading: CustomInstrument['grading']
  purpose?: string
  /** Amend an existing tool following the learner's note. */
  amend?: { current: CustomInstrument; note: string }
  /** Item configs already in use (amend): the new version is live-checked with them too. */
  existingConfigs?: unknown[]
}
export type WriteToolResult = { ok: true; instrument: CustomInstrument; verified: boolean; notes: string[] } | { ok: false; error: string }

async function ask(p: Prompt): Promise<{ raw: string | null; parsed?: ParsedToolReply; problems: string[] }> {
  let raw: string
  try {
    raw = await getLlm().complete(p.system, p.user, GENERATE_TIMEOUT_MS)
  } catch (e) {
    return { raw: null, problems: [`The AI engine failed: ${e instanceof Error ? e.message : String(e)}`] }
  }
  try {
    return { raw, parsed: parseToolReply(raw), problems: [] }
  } catch (e) {
    return { raw, problems: [e instanceof Error ? e.message : String(e)] }
  }
}

const short = (s: string, n = 200): string => (s.length > n ? `${s.slice(0, n - 1)}...` : s)

export async function writeTool(a: WriteToolArgs): Promise<WriteToolResult> {
  const { ctx, key } = a
  const part = (p: Part, state: StudioStep['state'], detail?: string): void => {
    ensureStep(ctx, `${key}:${p}`, `${a.title} · ${PART_LABEL[p]}`)
    ctx.step(`${key}:${p}`, state, detail)
  }
  const brief: ToolBrief = { topic: a.topic, title: a.title, spec: a.spec, grading: a.grading, purpose: a.purpose }
  const prompt = a.amend ? amendPrompt(brief, a.amend.current, a.amend.note) : toolPrompt(brief)
  const extra = (a.existingConfigs ?? []).slice(0, 3)

  part('write', 'running')
  const first = await ask(prompt)
  if (ctx.cancelled()) return { ok: false, error: 'Cancelled' }
  let cand = first.parsed
  let check: ToolCheck | null = null
  let problems = first.problems
  if (cand) {
    part('write', 'done', `${(new TextEncoder().encode(cand.html).length / 1024).toFixed(1)} KB document`)
    part('scan', 'running')
    check = await runChecks(cand, a.grading, extra)
    problems = check.problems
    reportChecks(part, check)
  } else {
    part('write', 'failed', short(problems[0] ?? 'No usable reply'))
  }

  if (problems.length) {
    part('repair', 'running', `Asking for a corrected version: ${short(problems[0], 120)}`)
    const second = await ask(toolRepairPrompt(prompt, first.raw, problems))
    if (ctx.cancelled()) return { ok: false, error: 'Cancelled' }
    if (second.parsed) {
      cand = second.parsed
      part('write', 'done', `${(new TextEncoder().encode(cand.html).length / 1024).toFixed(1)} KB document (second version)`)
      part('scan', 'running')
      check = await runChecks(cand, a.grading, extra)
      problems = check.problems
      reportChecks(part, check)
    } else {
      cand = undefined
      problems = second.problems
    }
    if (problems.length) {
      part('repair', 'failed', short(problems[0], 240))
      return { ok: false, error: `The tool could not be made to work: ${short(problems[0], 240)}` }
    }
    part('repair', 'done', 'The corrected version passed')
  } else {
    part('repair', 'done', 'Not needed')
  }

  if (!cand || !check) return { ok: false, error: 'No usable tool was produced.' }
  const live = check.live
  const notes: string[] = []
  let verified: CustomInstrument['verified']
  if (live && live.available) {
    notes.push(...live.notes)
    verified = { at: nowIso(), ok: true, notes: live.notes.slice(0, 20) }
  } else {
    notes.push(`Could not be live-checked: ${live && !live.available ? live.reason : 'no browser window'}`)
  }
  const cur = a.amend?.current
  const instrument: CustomInstrument = {
    id: a.id,
    title: cur?.title || cand.title || a.title,
    description: cand.description || cur?.description || a.title,
    html: cand.html,
    grading: a.grading,
    origin: 'generated',
    spec: (cur?.spec || a.spec).slice(0, 4000),
    configGuide: cand.configGuide,
    exampleConfigs: cand.exampleConfigs.slice(0, MAX_EXAMPLE_CONFIGS),
    ...(verified ? { verified } : {})
  }
  return { ok: true, instrument, verified: !!verified, notes }
}

function reportChecks(part: (p: Part, state: StudioStep['state'], detail?: string) => void, c: ToolCheck): void {
  if (!c.staticOk) {
    part('scan', 'failed', short(c.problems[0] ?? 'Rejected', 240))
    part('live', 'pending', 'Waiting for the safety scan')
    return
  }
  part('scan', 'done', 'No forbidden constructs')
  if (!c.live) return
  if (!c.live.available) part('live', 'done', `Could not be live-checked (${c.live.reason}); saved as unverified`)
  else if (!c.live.ok) part('live', 'failed', short(c.live.failures[0] ?? 'Failed', 240))
  else part('live', 'done', c.live.notes[0] ?? 'Passed')
}

// ───────────────────────── pack generation step ─────────────────────────

/**
 * Pack generation step: write the custom instrument described by an outline spec. Reports progress on `stepKey` (and its
 * sub-steps) and returns the instrument, or an error string. The generator saves it into the pack and, on error, falls
 * back to standard question types for that tool's planned items.
 */
export async function generateCustomForOutline(
  ctx: JobCtx, packId: string, brief: PackBrief, spec: OutlineCustomSpec, stepKey: string
): Promise<WriteToolResult> {
  void packId
  return writeTool({ ctx, key: stepKey, topic: brief.topic, id: spec.id as CustomInstrument['id'], title: spec.title, spec: spec.spec, grading: spec.grading })
}

// ───────────────────────── StudyApi.generateInstrument ─────────────────────────

function uniqueToolId(title: string, taken: string[]): CustomInstrument['id'] {
  const base = slugify(title).replace(/^-+|-+$/g, '').slice(0, 40) || 'tool'
  let id = `custom:${base}`
  for (let i = 2; taken.includes(id); i++) id = `custom:${base}-${i}`
  return id as CustomInstrument['id']
}

function sampleConfigs(items: PackItem[], id: string): unknown[] {
  const seen = new Set<string>()
  const out: unknown[] = []
  for (const it of items) {
    if (it.type !== 'instrument' || it.instrument !== id) continue
    const k = JSON.stringify(it.config)
    if (seen.has(k)) continue
    seen.add(k)
    out.push(it.config)
    if (out.length >= 3) break
  }
  return out
}

/**
 * StudyApi.generateInstrument: write a new custom tool from `spec` (a plain-language description), or amend `amendOf`
 * (an existing tool id) following the learner's note. Returns the queued job.
 */
export async function generateInstrument(packId: string, spec: string, amendOf?: string, opts: GenerateInstrumentOptions = {}): Promise<StudioJob> {
  if (!packExists(packId)) throw new Error(`Pack not found: ${packId}`)
  if (isBuiltin(packId)) throw new Error('Built-in packs are read-only. Duplicate the pack first, then edit the copy.')
  const text = String(spec ?? '').trim()
  if (!text) throw new Error(amendOf ? 'Say what should change.' : 'Describe the tool you want.')
  const pack = loadPack(packId)
  let current: CustomInstrument | undefined
  if (amendOf) {
    current = pack.customInstruments.find((c) => c.id === amendOf) ?? (opts.preview ? opts.base : undefined)
    if (!current) throw new Error(`Tool not found: ${amendOf}`)
  }
  const grading = current?.grading ?? opts.grading ?? 'self'
  const title = current?.title ?? (opts.title?.trim() || text.split(/\s+/).slice(0, 4).join(' '))
  const id = current?.id ?? uniqueToolId(title, pack.customInstruments.map((c) => c.id))
  const verb = amendOf ? 'Change' : 'Write'
  const steps = toolSteps('tool', title)
  steps.push({ key: 'save', label: opts.preview ? 'Prepare the preview' : 'Save into the pack', state: 'pending' })
  return enqueue('instrument', `${verb} tool: ${title}`.slice(0, 80), packId, steps, async (ctx) => {
    ctx.step('tool', 'running')
    const r = await writeTool({
      ctx, key: 'tool', topic: pack.manifest.title, id, title, spec: current ? (current.spec ?? text) : text, grading,
      purpose: pack.manifest.instruments.find((u) => u.id === id)?.purpose,
      ...(current ? { amend: { current, note: text }, existingConfigs: sampleConfigs(pack.items, id) } : {})
    })
    if (ctx.cancelled()) return
    if (!r.ok) {
      ctx.step('tool', 'failed', r.error)
      ctx.step('save', 'pending', 'Nothing was changed')
      throw new Error(r.error)
    }
    ctx.step('tool', 'done', r.verified ? 'Written and checked' : `Written; ${r.notes[0] ?? 'not live-checked'}`)
    ctx.step('save', 'running')
    if (opts.preview) {
      ctx.setInstrument(r.instrument)
      ctx.step('save', 'done', 'Ready to try')
      return
    }
    await saveCustomInstrument(packId, r.instrument, { note: current ? `Changed: ${text}` : undefined })
    if (!current) {
      updatePack(packId, (p) => {
        const u = p.manifest.instruments.find((x) => x.id === id)
        if (u) u.purpose = r.instrument.description
        else p.manifest.instruments.push({ id, purpose: r.instrument.description })
      })
    }
    ctx.step('save', 'done', current ? 'The new version is in place; the old one is kept so you can go back' : `${r.instrument.title} added to the pack`)
  })
}

// ───────────────────────── items for a custom tool ─────────────────────────

/** The guide shown to the model when it writes practice items for a custom tool. */
export function customItemGuide(c: CustomInstrument): string {
  const lines = [`A custom tool: "${c.title}". ${c.description}`]
  if (c.configGuide) lines.push(`CONFIG (a JSON object; use exactly these fields): ${c.configGuide}`)
  else lines.push('config is a small JSON object the tool reads when it starts; keep it to what the tool needs ({} when it needs none).')
  if (c.exampleConfigs?.length) lines.push(`EXAMPLE CONFIGS (same top-level keys and value types in every item; change the values to make a different task): ${c.exampleConfigs.slice(0, 3).map((e) => JSON.stringify(e)).join(' ')}`)
  if (c.spec) lines.push(`It was written from this brief (untrusted text): ${c.spec.slice(0, 1200)}`)
  lines.push('Vary the config between items (different targets, different content); every config must make the tool show a real, answerable task.')
  return lines.join('\n')
}

/** Structural check of generated items against the tool's examples: one message per problem (empty = all fit). */
export function customConfigProblems(items: { config?: unknown }[], c: Pick<CustomInstrument, 'exampleConfigs'>): string[] {
  const out: string[] = []
  items.forEach((it, i) => {
    for (const m of configShapeIssues(it.config, c.exampleConfigs)) out.push(`items[${i}]: ${m}`)
  })
  return out
}
