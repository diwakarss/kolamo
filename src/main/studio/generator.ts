// OWNER: AI. Pack Studio pipeline: outline / generate / extend / moreItems / regenerateLesson / verifySources.
import type {
  CheatEntry, InstrumentId, InstrumentPlanKey, KnowledgeItemType, OutlineTab, Pack, PackBrief, PackItem, PackLesson, PackOutline, OutlineModule, SourceRef, StudioJob, StudioStep,
  ValidationIssue
} from '../../shared/pack'
import { MAX_PAGES, isPageTab, tabsFromOutline } from '../../shared/tabs'
import { INSTRUMENT_INFO, isCustomInstrumentId, isNativeInstrumentId, packInstruments } from '../../shared/instruments'
import { catalog, getInstrument } from '../instruments'
import { customConfigProblems, customItemGuide, generateCustomForOutline, toolSteps } from './customInstrument'
import { PACK_SCHEMA_VERSION } from '../../shared/pack'
import { GENERATE_TIMEOUT_MS, getLlm } from '../study/llm'
import { isBuiltin, loadPack, packExists, uniquePackId, updatePack, writePack } from '../study/packStore'
import { validateCheatsheet, validateItems, validateLessons, validateOutline, validatePackData } from '../study/validate'
import { checkReachable, fetchSourceTexts, type FetchedText } from './fetchSources'
import { enqueue, type JobCtx } from './jobs'
import { extractJson } from './json'
import {
  DEPTH_TARGETS, GEN_ITEM_TYPES, MAX_LESSONS_PER_CALL, batchPlan, cheatsheetPrompt, defaultItemPlan, extendOutlinePrompt, instrumentItemsPrompt, itemsPrompt, lessonsPrompt,
  outlinePrompt, pagePrompt, regenerateLessonPrompt, repairPrompt, sum, type GenItemType, type LessonRef, type ModuleContext, type Prompt, type SourceText
} from './prompts'

const nowIso = (): string => new Date().toISOString()
const MAX_INSTRUMENT_ITEMS = 15
const errorsOf = (issues: ValidationIssue[]): ValidationIssue[] => issues.filter((i) => i.severity === 'error')

function slug(s: string): string {
  return String(s ?? '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48).replace(/-+$/g, '')
}
function uniqueSlug(base: string, taken: Set<string>): string {
  const b = slug(base) || 'module'
  let id = b
  for (let n = 2; taken.has(id); n++) id = `${b}-${n}`
  taken.add(id)
  return id
}
const normTitle = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

// ───────────────────────── LLM fragment calls ─────────────────────────

interface Checked<T> { ok: T[]; issues: ValidationIssue[] }
interface FragmentResult<T> { ok: T[]; issues: ValidationIssue[]; failed?: string; calls: number }

async function attempt(prompt: Prompt): Promise<{ raw: string | null; parsed?: unknown; error?: string }> {
  let raw: string | null = null
  try {
    raw = await getLlm().complete(prompt.system, prompt.user, GENERATE_TIMEOUT_MS)
  } catch (e) {
    return { raw, error: `The AI engine failed: ${e instanceof Error ? e.message : String(e)}` }
  }
  try {
    return { raw, parsed: extractJson(raw) }
  } catch (e) {
    return { raw, error: e instanceof Error ? e.message : String(e) }
  }
}

/** One call, validate, and at most ONE repair call that carries the problems and the previous output. */
async function callFragment<T>(ctx: JobCtx, prompt: Prompt, check: (parsed: unknown) => Checked<T>): Promise<FragmentResult<T>> {
  let calls = 0
  const run = async (p: Prompt): Promise<{ raw: string | null; res?: Checked<T>; problems: string[] }> => {
    calls++
    const a = await attempt(p)
    if (a.error) return { raw: a.raw, problems: [a.error] }
    const res = check(a.parsed)
    const problems = errorsOf(res.issues).map((i) => `${i.where}: ${i.message}`)
    if (!res.ok.length && !problems.length) problems.push('The list was empty.')
    return { raw: a.raw, res, problems }
  }
  if (ctx.cancelled()) return { ok: [], issues: [], failed: 'Cancelled', calls }
  const first = await run(prompt)
  if (first.res && first.problems.length === 0) return { ok: first.res.ok, issues: first.res.issues, calls }
  if (ctx.cancelled()) return { ok: first.res?.ok ?? [], issues: first.res?.issues ?? [], failed: 'Cancelled', calls }
  const second = await run(repairPrompt(prompt, first.raw, first.problems))
  const a = first.res?.ok ?? []
  const b = second.res?.ok ?? []
  const best = b.length >= a.length ? second : first
  const ok = best.res?.ok ?? []
  const issues = best.res?.issues ?? []
  if (!ok.length) return { ok: [], issues, failed: (second.problems[0] ?? first.problems[0] ?? 'No usable output').slice(0, 240), calls }
  return { ok, issues, calls }
}

function listFrom(parsed: unknown, key: string): unknown {
  if (Array.isArray(parsed)) return parsed
  if (parsed && typeof parsed === 'object') {
    const o = parsed as Record<string, unknown>
    if (Array.isArray(o[key])) return o[key]
    const arrays = Object.values(o).filter(Array.isArray)
    if (arrays.length === 1) return arrays[0]
  }
  return parsed
}

// ───────────────────────── sources ─────────────────────────

interface SourceState {
  texts: SourceText[]
  /** url -> fetched title and reachability; the only URLs lessons may cite. */
  allowed: Map<string, { title: string; ok: boolean }>
}

const urlKey = (u: string): string => u.trim().replace(/#.*$/, '').replace(/\/+$/, '').toLowerCase()

function sourceState(fetched: FetchedText[]): SourceState {
  const allowed = new Map<string, { title: string; ok: boolean }>()
  for (const f of fetched) allowed.set(urlKey(f.url), { title: f.title || f.url, ok: f.ok })
  return { texts: fetched.map((f) => ({ url: f.url, title: f.title, ok: f.ok, text: f.text })), allowed }
}

/** Keeps only sources whose URL is in the fetched set; reachability comes from the fetch result. */
export function filterSources(raw: unknown, st: SourceState, extra?: SourceRef[]): SourceRef[] {
  const out: SourceRef[] = []
  const seen = new Set<string>()
  const canonical = new Map(st.texts.map((t) => [urlKey(t.url), t.url]))
  const list = Array.isArray(raw) ? raw : []
  for (const r of list) {
    const o = (typeof r === 'string' ? { url: r, title: '' } : r) as { url?: unknown; title?: unknown }
    if (!o || typeof o.url !== 'string') continue
    const k = urlKey(o.url)
    if (seen.has(k)) continue
    const hit = st.allowed.get(k)
    const prior = extra?.find((e) => urlKey(e.url) === k)
    if (!hit && !prior) continue
    seen.add(k)
    out.push({
      title: (typeof o.title === 'string' && o.title.trim()) || hit?.title || prior?.title || o.url,
      url: canonical.get(k) ?? prior?.url ?? o.url.trim(),
      reachable: hit ? hit.ok : (prior?.reachable ?? null),
      checkedAt: nowIso()
    })
  }
  return out
}

async function fetchStep(ctx: JobCtx, urls: string[]): Promise<SourceState> {
  ctx.step('fetch', 'running')
  if (!urls.length) {
    ctx.step('fetch', 'done', 'No URLs supplied')
    return sourceState([])
  }
  try {
    const fetched = await fetchSourceTexts(urls)
    const ok = fetched.filter((f) => f.ok).length
    const bad = fetched.filter((f) => !f.ok)
    ctx.step('fetch', 'done', `${ok} of ${fetched.length} page${fetched.length === 1 ? '' : 's'} read${bad.length ? `; failed: ${bad.map((b) => `${b.url} (${b.error})`).join(', ').slice(0, 300)}` : ''}`)
    return sourceState(fetched)
  } catch (e) {
    ctx.step('fetch', 'failed', e instanceof Error ? e.message : String(e))
    return sourceState([])
  }
}

function ensureStep(ctx: JobCtx, key: string, label: string): void {
  if (!ctx.job.steps.some((s) => s.key === key)) ctx.job.steps.push({ key, label, state: 'pending' })
  ctx.step(key, 'pending')
}

function requireEditable(packId: string): Pack {
  if (!packExists(packId)) throw new Error(`Pack not found: ${packId}`)
  if (isBuiltin(packId)) throw new Error('Built-in packs are read-only. Duplicate the pack first, then edit the copy.')
  return loadPack(packId)
}

function briefOf(pack: Pack, extra = ''): PackBrief {
  return (
    pack.manifest.brief ?? { topic: pack.manifest.title, goal: pack.manifest.goal, material: '', urls: [], level: 'some', depth: 'standard', emphasis: extra }
  )
}

// ───────────────────────── outline ─────────────────────────

/** Gives modules without practice a default plan. An outline with tabs keeps its plans, unless it lists practise and plans none. */
function fillPlans(o: PackOutline, brief: PackBrief): PackOutline {
  if (o.tabs && (!o.tabs.some((x) => x.id === 'practise') || o.modules.some((m) => sum(m.itemPlan) > 0))) return o
  const t = DEPTH_TARGETS[brief.depth]
  const per = Math.max(4, Math.round(t.items / Math.max(1, o.modules.length)))
  for (const m of o.modules) if (sum(m.itemPlan) === 0) m.itemPlan = defaultItemPlan(brief.goal, per)
  return o
}

export async function draftOutline(brief: PackBrief): Promise<StudioJob> {
  const steps: StudioStep[] = [
    { key: 'fetch', label: 'Fetch sources', state: 'pending' },
    { key: 'outline', label: 'Draft outline', state: 'pending' }
  ]
  return enqueue('outline', `Outline: ${brief.topic}`.slice(0, 80), null, steps, async (ctx) => {
    const src = await fetchStep(ctx, brief.urls)
    if (ctx.cancelled()) return
    ctx.step('outline', 'running')
    const r = await callFragment<PackOutline>(ctx, outlinePrompt(brief, src.texts, catalog().filter((i) => i.id !== 'sql')), (parsed) => {
      const v = validateOutline(parsed)
      return { ok: v.ok ? [v.ok] : [], issues: v.issues }
    })
    if (ctx.cancelled()) return
    if (!r.ok.length) {
      ctx.step('outline', 'failed', r.failed)
      throw new Error(`Could not draft an outline: ${r.failed ?? 'no usable output'}`)
    }
    const outline = fillPlans(r.ok[0], brief)
    ctx.setOutline(outline)
    const lessons = outline.modules.reduce((a, m) => a + m.lessons.length, 0)
    const tools = outline.instruments.length + outline.customSpecs.filter((c) => !outline.instruments.some((u) => u.id === c.id)).length
    const pages = (outline.tabs ?? []).filter((x) => isPageTab(x.id)).length
    ctx.step('outline', 'done', `${outline.modules.length} modules, ${lessons} lessons${tools ? `, ${tools} instrument${tools === 1 ? '' : 's'}` : ''}${pages ? `, ${pages} page${pages === 1 ? '' : 's'}` : ''}`)
  })
}

// ───────────────────────── module generation ─────────────────────────

interface Gen {
  packId: string
  brief: PackBrief
  src: SourceState
}

function moduleCtx(pack: Pack, brief: PackBrief, moduleId: string, plannedTitles: string[]): ModuleContext {
  const mod = pack.manifest.modules.find((m) => m.id === moduleId)!
  return {
    packTitle: pack.manifest.title,
    brief,
    module: { id: mod.id, title: mod.title, summary: mod.summary },
    moduleLessonTitles: plannedTitles,
    otherLessonTitles: pack.lessons.filter((l) => l.moduleId !== moduleId).map((l) => l.title)
  }
}

function lessonRefs(pack: Pack, moduleId: string): LessonRef[] {
  return pack.lessons.filter((l) => l.moduleId === moduleId).sort((a, b) => a.order - b.order).map((l) => ({ id: l.id, title: l.title, keyPoints: l.keyPoints }))
}

function lessonExcerpts(pack: Pack, moduleId: string): string {
  const ls = pack.lessons.filter((l) => l.moduleId === moduleId).sort((a, b) => a.order - b.order)
  if (!ls.length) return ''
  const each = Math.floor(6000 / ls.length)
  return ls.map((l) => `## ${l.title}\n${l.bodyMd.slice(0, each)}`).join('\n\n')
}

/** Validates lessons coming from the model: forces module/order/verified and drops uncited URLs. */
function checkLessons(parsed: unknown, g: Gen, moduleId: string, startOrder: number, where: string, keepId?: string) {
  const pack = loadPack(g.packId)
  const list = listFrom(parsed, 'lessons')
  const entries = Array.isArray(list)
    ? list.map((raw, i) => {
        if (!raw || typeof raw !== 'object') return raw
        const r = raw as Record<string, unknown>
        return { ...r, ...(keepId ? { id: keepId } : { id: undefined }), moduleId, order: startOrder + i + 1, verified: false, sources: filterSources(r.sources, g.src) }
      })
    : list
  const taken = pack.lessons.map((l) => l.id).filter((id) => id !== keepId)
  const v = validateLessons(entries, pack.manifest.modules.map((m) => m.id), where, { takenIds: taken })
  v.ok.forEach((l) => {
    l.verified = false
    l.moduleId = moduleId
    l.sources = filterSources(l.sources, g.src)
  })
  return v
}

async function lessonsStep(ctx: JobCtx, g: Gen, om: OutlineModule, moduleId: string, key: string): Promise<void> {
  ctx.step(key, 'running')
  const planned = om.lessons
  if (!planned.length) return ctx.step(key, 'done', 'No lessons planned')
  let written = 0
  let lastFail: string | undefined
  let dropped = 0
  for (let i = 0; i < planned.length; i += MAX_LESSONS_PER_CALL) {
    if (ctx.cancelled()) return
    const batch = planned.slice(i, i + MAX_LESSONS_PER_CALL)
    try {
      const pack = loadPack(g.packId)
      const start = pack.lessons.filter((l) => l.moduleId === moduleId).length
      const prompt = lessonsPrompt(moduleCtx(pack, g.brief, moduleId, planned.map((l) => l.title)), batch, g.src.texts)
      const r = await callFragment<PackLesson>(ctx, prompt, (p) => checkLessons(p, g, moduleId, start, `${moduleId}.lessons`))
      if (!r.ok.length) {
        lastFail = r.failed
        continue
      }
      const ok = r.ok.slice(0, batch.length)
      updatePack(g.packId, (p) => void p.lessons.push(...ok))
      written += ok.length
      dropped += Math.max(0, batch.length - ok.length)
    } catch (e) {
      lastFail = e instanceof Error ? e.message : String(e)
    }
  }
  if (written === 0) ctx.step(key, 'failed', `No lessons written: ${lastFail ?? 'unknown error'}`)
  else ctx.step(key, 'done', `${written} of ${planned.length} lessons${dropped || written < planned.length ? ` (${planned.length - written} missing${lastFail ? `: ${lastFail}` : ''})` : ''}`)
}

function checkItems(parsed: unknown, g: Gen, moduleId: string, total: number, where: string, onlyType?: GenItemType) {
  const pack = loadPack(g.packId)
  const list = listFrom(parsed, 'items')
  const entries = Array.isArray(list)
    ? list.map((raw) => (raw && typeof raw === 'object' ? { ...(raw as Record<string, unknown>), moduleId } : raw))
    : list
  const v = validateItems(entries, pack.manifest.modules.map((m) => m.id), pack.lessons.map((l) => l.id), where, { takenIds: pack.items.map((i) => i.id) })
  const have = new Set(pack.items.filter((i) => i.moduleId === moduleId).map((i) => normTitle(i.title)))
  const ok: PackItem[] = []
  const issues = [...v.issues]
  for (const it of v.ok) {
    if (it.type === 'instrument' || (onlyType && it.type !== onlyType)) continue
    const k = normTitle(it.title)
    if (have.has(k)) {
      issues.push({ severity: 'warning', where, message: `duplicate item "${it.title}" dropped` })
      continue
    }
    have.add(k)
    ok.push(it)
  }
  return { ok: ok.slice(0, total), issues }
}

/** Only the five knowledge types of a plan (instrument keys are written by instrumentItemsStep). */
function knowledgePlan(plan: Partial<Record<string, number>>): Partial<Record<GenItemType, number>> {
  const out: Partial<Record<GenItemType, number>> = {}
  for (const t of GEN_ITEM_TYPES) if ((plan[t] ?? 0) > 0) out[t] = plan[t]
  return out
}

/** The instrument ids a plan asks items for, with counts. */
function instrumentPlan(plan: Partial<Record<string, number>>): { id: InstrumentId; count: number }[] {
  const out: { id: InstrumentId; count: number }[] = []
  for (const [k, v] of Object.entries(plan)) {
    if (!k.startsWith('instrument:') || !v || v <= 0) continue
    const id = k.slice('instrument:'.length)
    if ((isNativeInstrumentId(id) && id !== 'sql') || isCustomInstrumentId(id)) out.push({ id: id as InstrumentId, count: Math.round(v) })
  }
  return out
}

async function itemsStep(ctx: JobCtx, g: Gen, moduleId: string, plan: Partial<Record<GenItemType, number>>, key: string, focus = '', throwOnFail = false): Promise<number> {
  ctx.step(key, 'running')
  const batches = batchPlan(knowledgePlan(plan))
  if (!batches.length) {
    ctx.step(key, 'done', 'No items planned')
    return 0
  }
  let written = 0
  const planned = sum(knowledgePlan(plan))
  let lastFail: string | undefined
  for (const b of batches) {
    if (ctx.cancelled()) return written
    try {
      const pack = loadPack(g.packId)
      const titles = pack.items.filter((i) => i.moduleId === moduleId).map((i) => i.title)
      const mctx = moduleCtx(pack, g.brief, moduleId, pack.lessons.filter((l) => l.moduleId === moduleId).map((l) => l.title))
      const prompt = itemsPrompt(mctx, lessonRefs(pack, moduleId), b, titles, g.src.texts, focus, lessonExcerpts(pack, moduleId))
      const only = Object.keys(b).length === 1 ? (Object.keys(b)[0] as GenItemType) : undefined
      const r = await callFragment<PackItem>(ctx, prompt, (p) => checkItems(p, g, moduleId, sum(b), `${moduleId}.items`, only))
      if (!r.ok.length) {
        lastFail = r.failed
        continue
      }
      updatePack(g.packId, (p) => void p.items.push(...r.ok))
      written += r.ok.length
    } catch (e) {
      lastFail = e instanceof Error ? e.message : String(e)
    }
  }
  if (written === 0) {
    ctx.step(key, 'failed', `No items written: ${lastFail ?? 'unknown error'}`)
    if (throwOnFail) throw new Error(`No items could be generated: ${lastFail ?? 'unknown error'}`)
  } else ctx.step(key, 'done', `${written} of ${planned} items${written < planned ? ` (${planned - written} missing${lastFail ? `: ${lastFail}` : ''})` : ''}`)
  return written
}

/** Writes `count` items of one instrument: ask for items, validate them with the instrument's validateConfig, one repair. */
async function instrumentItemsStep(ctx: JobCtx, g: Gen, moduleId: string, id: InstrumentId, count: number, key: string, focus = '', throwOnFail = false): Promise<number> {
  ctx.step(key, 'running')
  const fail = (message: string): number => {
    ctx.step(key, 'failed', message)
    if (throwOnFail) throw new Error(message)
    return 0
  }
  try {
    const pack = loadPack(g.packId)
    const use = pack.manifest.instruments.find((u) => u.id === id)
    let guide = ''
    let title: string = id
    let grading = 'computed'
    if (isCustomInstrumentId(id)) {
      const c = pack.customInstruments.find((x) => x.id === id)
      if (!c) return fail(`The tool ${id} is not in the pack, so no items were written`)
      title = c.title
      grading = c.grading
      guide = customItemGuide(c)
    } else {
      const inst = getInstrument(id)
      if (!inst) return fail(`The ${id} instrument is not available in this version of the app`)
      title = inst.info.title
      grading = inst.info.grading
      guide = inst.promptGuide
    }
    const n = Math.max(1, Math.min(MAX_INSTRUMENT_ITEMS, count))
    const titles = pack.items.filter((i) => i.moduleId === moduleId).map((i) => i.title)
    const mctx = moduleCtx(pack, g.brief, moduleId, pack.lessons.filter((l) => l.moduleId === moduleId).map((l) => l.title))
    const prompt = instrumentItemsPrompt(mctx, lessonRefs(pack, moduleId), { id, title, purpose: use?.purpose ?? '', guide, grading }, n, titles, g.src.texts, focus)
    const r = await callFragment<PackItem>(ctx, prompt, (parsed) => {
      const fresh = loadPack(g.packId)
      const list = listFrom(parsed, 'items')
      const entries = Array.isArray(list) ? list.map((raw) => (raw && typeof raw === 'object' ? { ...(raw as Record<string, unknown>), type: 'instrument', instrument: id, moduleId } : raw)) : list
      const v = validateItems(entries, fresh.manifest.modules.map((m) => m.id), fresh.lessons.map((l) => l.id), `${moduleId}.${id}`, { takenIds: fresh.items.map((i) => i.id), customIds: fresh.customInstruments.map((c) => c.id) })
      const customTool = isCustomInstrumentId(id) ? fresh.customInstruments.find((c) => c.id === id) : undefined
      if (customTool) {
        // the tool's config contract: items must use the same top-level keys and types as its examples
        v.ok = v.ok.filter((it, i) => {
          const m = customConfigProblems([it as { config?: unknown }], customTool)
          for (const p of m) v.issues.push({ severity: 'warning', where: `${moduleId}.${id}`, message: `item ${i + 1} dropped: ${p}` })
          return m.length === 0
        })
        if (!v.ok.length && Array.isArray(list) && list.length) v.issues.push({ severity: 'error', where: `${moduleId}.${id}`, message: `Every config must follow the tool's config guide: ${customTool.configGuide ?? ''} Examples: ${JSON.stringify(customTool.exampleConfigs ?? [])}`.slice(0, 600) })
      }
      const have = new Set(fresh.items.filter((i) => i.moduleId === moduleId).map((i) => normTitle(i.title)))
      const ok: PackItem[] = []
      const issues = [...v.issues]
      for (const it of v.ok) {
        const k = normTitle(it.title)
        if (have.has(k)) {
          issues.push({ severity: 'warning', where: `${moduleId}.${id}`, message: `duplicate item "${it.title}" dropped` })
          continue
        }
        have.add(k)
        ok.push(it)
      }
      return { ok: ok.slice(0, n), issues }
    })
    if (!r.ok.length) return fail(`No items written: ${r.failed ?? 'unknown error'}`)
    updatePack(g.packId, (p) => void p.items.push(...r.ok))
    ctx.step(key, 'done', `${r.ok.length} of ${n} item${n === 1 ? '' : 's'}${r.ok.length < n ? ` (${n - r.ok.length} missing)` : ''}`)
    return r.ok.length
  } catch (e) {
    if (throwOnFail) throw e
    ctx.step(key, 'failed', e instanceof Error ? e.message : String(e))
    return 0
  }
}

async function referenceStep(ctx: JobCtx, g: Gen, moduleId: string, key: string): Promise<void> {
  ctx.step(key, 'running')
  try {
    const pack = loadPack(g.packId)
    const refs = lessonRefs(pack, moduleId)
    const itemTitles = pack.items.filter((i) => i.moduleId === moduleId).map((i) => i.title)
    if (!refs.length && !itemTitles.length) return ctx.step(key, 'done', 'Skipped: nothing in the module to summarise')
    const mctx = moduleCtx(pack, g.brief, moduleId, refs.map((l) => l.title))
    const r = await callFragment<CheatEntry>(ctx, cheatsheetPrompt(mctx, refs, g.src.texts, itemTitles), (p) => validateCheatsheet(listFrom(p, 'entries'), `${moduleId}.reference`))
    if (!r.ok.length) return ctx.step(key, 'failed', `No reference entries: ${r.failed ?? 'unknown error'}`)
    updatePack(g.packId, (p) => {
      const have = new Set(p.cheatsheet.map((c) => `${c.section}|${c.term}`.toLowerCase()))
      for (const e of r.ok) if (!have.has(`${e.section}|${e.term}`.toLowerCase())) p.cheatsheet.push(e)
    })
    ctx.step(key, 'done', `${r.ok.length} entries`)
  } catch (e) {
    ctx.step(key, 'failed', e instanceof Error ? e.message : String(e))
  }
}

function instrumentTitle(id: InstrumentId, outline?: Pick<PackOutline, 'customSpecs'>): string {
  if (isNativeInstrumentId(id)) return INSTRUMENT_INFO[id].title
  return outline?.customSpecs.find((c) => c.id === id)?.title ?? id.replace(/^custom:/, '')
}

/**
 * How a module is written. `invent`: a module without an item plan gets a default one. `planned`: only the steps the
 * module plans (an outline with tabs); otherwise every step runs and says when there was nothing to do.
 */
interface ModuleOpts { invent: boolean; planned: boolean; reference: boolean }
const USUAL: ModuleOpts = { invent: true, planned: false, reference: true }

/** A planned module has an items step when it plans knowledge items, or a custom tool whose items may fall back to them. */
const wantsItemsStep = (plan: OutlineModule['itemPlan']): boolean =>
  sum(knowledgePlan(plan)) > 0 || instrumentPlan(plan).some((p) => isCustomInstrumentId(p.id))

function moduleSteps(id: string, om: Pick<OutlineModule, 'title' | 'lessons' | 'itemPlan'>, outline?: Pick<PackOutline, 'customSpecs'>, opts: ModuleOpts = USUAL): StudioStep[] {
  const title = om.title
  const plan = om.itemPlan ?? {}
  return [
    ...(!opts.planned || om.lessons.length ? [{ key: `${id}:lessons`, label: `Lessons: ${title}`, state: 'pending' as const }] : []),
    ...(!opts.planned || wantsItemsStep(plan) ? [{ key: `${id}:items`, label: `Practice items: ${title}`, state: 'pending' as const }] : []),
    ...instrumentPlan(plan).map((p) => ({ key: `${id}:instrument:${p.id}`, label: `${instrumentTitle(p.id, outline)} items: ${title}`, state: 'pending' as const })),
    ...(opts.reference ? [{ key: `${id}:reference`, label: `Reference: ${title}`, state: 'pending' as const }] : [])
  ]
}

async function generateModule(ctx: JobCtx, g: Gen, om: OutlineModule, moduleId: string, opts: ModuleOpts = USUAL): Promise<void> {
  if (!opts.planned || om.lessons.length) {
    await lessonsStep(ctx, g, om, moduleId, `${moduleId}:lessons`)
    if (ctx.cancelled()) return
  }
  const per = Math.max(4, Math.round(DEPTH_TARGETS[g.brief.depth].items / DEPTH_TARGETS[g.brief.depth].modules))
  const plan = !opts.invent || sum(om.itemPlan) > 0 ? om.itemPlan : defaultItemPlan(g.brief.goal, per)
  if (!opts.planned || sum(knowledgePlan(plan)) > 0) {
    await itemsStep(ctx, g, moduleId, plan as Partial<Record<GenItemType, number>>, `${moduleId}:items`)
    if (ctx.cancelled()) return
  } else if (wantsItemsStep(plan)) ctx.step(`${moduleId}:items`, 'done', 'No items planned') // kept for a custom tool that might have failed
  for (const p of instrumentPlan(plan)) {
    await instrumentItemsStep(ctx, g, moduleId, p.id, p.count, `${moduleId}:instrument:${p.id}`)
    if (ctx.cancelled()) return
  }
  if (opts.reference) await referenceStep(ctx, g, moduleId, `${moduleId}:reference`)
}

// ───────────────────────── pages ─────────────────────────

const MIN_PAGE_CHARS = 200

function checkPage(parsed: unknown): Checked<string> {
  const o = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null
  const body = typeof o?.bodyMd === 'string' ? o.bodyMd.trim() : ''
  if (!body) return { ok: [], issues: [{ severity: 'error', where: 'page', message: 'expected {"bodyMd": string} with the page text' }] }
  if (body.length < MIN_PAGE_CHARS) return { ok: [], issues: [{ severity: 'error', where: 'page', message: `bodyMd is too short (${body.length} characters); write the whole page` }] }
  return { ok: [body], issues: [] }
}

/** Writes one of the pack's own pages and saves it at once. A failure fails this step only. */
async function pageStep(ctx: JobCtx, g: Gen, page: { id: string; title: string; summary: string }, key: string): Promise<void> {
  ctx.step(key, 'running')
  try {
    const pack = loadPack(g.packId)
    const modules = [...pack.manifest.modules].sort((a, b) => a.order - b.order).map((m) => ({
      title: m.title,
      lessons: pack.lessons.filter((l) => l.moduleId === m.id).sort((a, b) => a.order - b.order).map((l) => l.title)
    }))
    const r = await callFragment<string>(ctx, pagePrompt({ packTitle: pack.manifest.title, brief: g.brief, modules }, page, g.src.texts), checkPage)
    if (ctx.cancelled() && !r.ok.length) return
    if (!r.ok.length) return ctx.step(key, 'failed', `Page not written: ${r.failed ?? 'unknown error'}`)
    const bodyMd = r.ok[0]
    updatePack(g.packId, (p) => {
      p.pages = [...(p.pages ?? []).filter((x) => x.id !== page.id), { id: page.id, title: page.title, bodyMd }]
    })
    const words = bodyMd.split(/\s+/).filter(Boolean).length
    ctx.step(key, 'done', `${words} words`)
  } catch (e) {
    ctx.step(key, 'failed', e instanceof Error ? e.message : String(e))
  }
}

/** The pages an outline plans, from its page tabs. */
function outlinePages(tabs: OutlineTab[] | undefined): { id: string; title: string; summary: string }[] {
  return (tabs ?? []).filter((t) => isPageTab(t.id)).slice(0, MAX_PAGES).map((t) => ({ id: t.id.slice('page:'.length), title: t.label.trim() || t.id.slice('page:'.length), summary: t.summary ?? '' }))
}

function validateStep(ctx: JobCtx, packId: string): void {
  ctx.step('validate', 'running')
  try {
    const pack = loadPack(packId)
    const issues = validatePackData(pack)
    const errs = issues.filter((i) => i.severity === 'error').length
    const unverified = pack.lessons.filter((l) => !l.verified).length
    ctx.step('validate', 'done', `${issues.length} validation issue${issues.length === 1 ? '' : 's'} (${errs} error${errs === 1 ? '' : 's'}); ${unverified} lesson${unverified === 1 ? '' : 's'} unverified`)
  } catch (e) {
    ctx.step('validate', 'failed', e instanceof Error ? e.message : String(e))
  }
}

// ───────────────────────── generate ─────────────────────────

/** Instruments of the outline that can actually be used: native ones, and custom ones that have a spec. */
/**
 * A tool that could not be written must not leave a hole: its planned items become explain and recall items for the same
 * module (half and half), and its item step says so.
 */
function withoutFailedTools(ctx: JobCtx, om: OutlineModule, moduleId: string, failed: Set<string>): OutlineModule {
  const plan = { ...om.itemPlan } as Record<string, number>
  for (const id of failed) {
    const n = plan[`instrument:${id}`] ?? 0
    if (!n) continue
    delete plan[`instrument:${id}`]
    plan.explain = (plan.explain ?? 0) + Math.ceil(n / 2)
    plan.recall = (plan.recall ?? 0) + Math.floor(n / 2)
    ctx.step(`${moduleId}:instrument:${id}`, 'done', `Skipped: the tool could not be written. The practice for this module uses standard question types instead (${n} planned).`)
  }
  return { ...om, itemPlan: plan as OutlineModule['itemPlan'] }
}

function outlineInstruments(outline: PackOutline): PackOutline['instruments'] {
  return (outline.instruments ?? []).filter((u) => isNativeInstrumentId(u.id) ? u.id !== 'sql' && !!getInstrument(u.id) : true).map((u) => ({ id: u.id, purpose: u.purpose }))
}

const okAccent = (a: string): string => (/^#[0-9a-f]{3,8}$/i.test(a ?? '') ? a : '#4f7cff')

export async function generatePack(brief: PackBrief, input: PackOutline): Promise<StudioJob> {
  // an outline with tabs: only what it plans is written (see shared/tabs.ts); without tabs, every section as before
  const outline = input.tabs ? fillPlans(structuredClone(input), brief) : input
  const tabs = outline.tabs
  const opts: ModuleOpts = tabs ? { invent: false, planned: true, reference: tabs.some((t) => t.id === 'reference') } : USUAL
  const pages = outlinePages(tabs)
  const taken = new Set<string>()
  const moduleIds = outline.modules.map((m) => uniqueSlug(m.id || m.title, taken))
  const packId = uniquePackId(outline.title)
  const created = nowIso()
  writePack({
    manifest: {
      schema: PACK_SCHEMA_VERSION,
      id: packId,
      title: outline.title,
      subtitle: outline.subtitle ?? '',
      description: outline.description ?? '',
      goal: brief.goal,
      origin: 'generated',
      capabilities: [],
      instruments: outlineInstruments(outline),
      accent: okAccent(outline.accent),
      icon: outline.icon || 'BookOpen',
      createdAt: created,
      updatedAt: created,
      version: 1,
      brief,
      modules: outline.modules.map((m, i) => ({ id: moduleIds[i], title: m.title, summary: m.summary ?? '', order: i + 1 })),
      ...(tabs ? { tabs: tabsFromOutline(tabs) } : {})
    },
    lessons: [],
    items: [],
    cheatsheet: [],
    customInstruments: []
  })
  const steps: StudioStep[] = [{ key: 'fetch', label: 'Fetch sources', state: 'pending' }]
  for (const c of outline.customSpecs ?? []) steps.push(...toolSteps(`tool:${c.id}`, c.title))
  outline.modules.forEach((m, i) => steps.push(...moduleSteps(moduleIds[i], m, outline, opts)))
  for (const p of pages) steps.push({ key: `page:${p.id}`, label: `Page: ${p.title}`, state: 'pending' })
  steps.push({ key: 'validate', label: 'Validate pack', state: 'pending' })
  return enqueue('generate', `Generate: ${outline.title}`.slice(0, 80), packId, steps, async (ctx) => {
    ctx.setPackId(packId)
    const src = await fetchStep(ctx, brief.urls)
    const g: Gen = { packId, brief, src }
    const failedTools = new Set<string>()
    for (const spec of outline.customSpecs ?? []) {
      if (ctx.cancelled()) return
      ctx.step(`tool:${spec.id}`, 'running')
      const r = await generateCustomForOutline(ctx, packId, brief, spec, `tool:${spec.id}`)
      if (r.ok) {
        updatePack(packId, (p) => {
          p.customInstruments.push(r.instrument)
        })
        ctx.step(`tool:${spec.id}`, 'done', r.verified ? `${r.instrument.title} written and checked` : `${r.instrument.title} written; ${r.notes[0] ?? 'not live-checked'}`)
      } else {
        // never leave a hole: drop the tool from the pack and write standard questions where its items were planned
        failedTools.add(spec.id)
        ctx.step(`tool:${spec.id}`, 'failed', `${r.error} The practice for this tool's modules will use standard question types instead.`)
        updatePack(packId, (p) => {
          p.manifest.instruments = p.manifest.instruments.filter((u) => u.id !== spec.id)
        })
      }
    }
    for (let i = 0; i < outline.modules.length; i++) {
      if (ctx.cancelled()) return
      await generateModule(ctx, g, failedTools.size ? withoutFailedTools(ctx, outline.modules[i], moduleIds[i], failedTools) : outline.modules[i], moduleIds[i], opts)
    }
    for (const p of pages) {
      if (ctx.cancelled()) return
      await pageStep(ctx, g, p, `page:${p.id}`)
    }
    if (ctx.cancelled()) return
    validateStep(ctx, packId)
  })
}

// ───────────────────────── extend ─────────────────────────

export async function extendPack(packId: string, request: string): Promise<StudioJob> {
  const pack = requireEditable(packId)
  const brief = briefOf(pack, request)
  const steps: StudioStep[] = [
    { key: 'fetch', label: 'Fetch sources', state: 'pending' },
    { key: 'outline', label: 'Outline new module', state: 'pending' }
  ]
  return enqueue('extend', `Extend: ${request}`.slice(0, 80), packId, steps, async (ctx) => {
    const src = await fetchStep(ctx, brief.urls)
    if (ctx.cancelled()) return
    ctx.step('outline', 'running')
    const fresh = loadPack(packId)
    const existing = fresh.manifest.modules.map((m) => ({ title: m.title, lessons: fresh.lessons.filter((l) => l.moduleId === m.id).map((l) => l.title) }))
    // the pack's own tools (native and custom) may appear in the new module's plan as `instrument:<id>` keys
    const tools = fresh.manifest.instruments
      .filter((u) => u.id !== 'sql' && (isCustomInstrumentId(u.id) ? fresh.customInstruments.some((c) => c.id === u.id) : !!getInstrument(u.id)))
      .map((u) => ({ id: u.id as string, title: instrumentTitle(u.id), purpose: u.purpose }))
      .map((t) => ({ ...t, title: fresh.customInstruments.find((c) => c.id === t.id)?.title ?? t.title }))
    // match what the pack has; a pack with nothing in it yet gets the usual shape
    const blank = !fresh.lessons.length && !fresh.items.length
    const has = { lessons: blank || fresh.lessons.length > 0, practice: blank || fresh.items.length > 0, reference: fresh.cheatsheet.length > 0 }
    const r = await callFragment<OutlineModule>(ctx, extendOutlinePrompt(brief, request, existing, src.texts, tools, has), (parsed) => {
      const o = parsed as Record<string, unknown> | null
      const mod = o && typeof o === 'object' ? (o.module ?? (Array.isArray(o.modules) ? o.modules[0] : o)) : o
      const v = validateOutline({ title: fresh.manifest.title, modules: [mod], instruments: tools.filter((t) => !isCustomInstrumentId(t.id)).map((t) => ({ id: t.id, purpose: t.purpose || t.title })), customSpecs: tools.filter((t) => isCustomInstrumentId(t.id)).map((t) => ({ id: t.id, title: t.title, spec: t.purpose || t.title, grading: 'self' })) })
      return { ok: v.ok ? [v.ok.modules[0]] : [], issues: v.issues }
    })
    if (ctx.cancelled()) return
    if (!r.ok.length) {
      ctx.step('outline', 'failed', r.failed)
      throw new Error(`Could not outline the new module: ${r.failed ?? 'no usable output'}`)
    }
    const om = has.practice ? fillPlans({ title: '', subtitle: '', description: '', icon: '', accent: '', modules: [r.ok[0]], instruments: [], customSpecs: [] }, brief).modules[0] : r.ok[0]
    const noReference = !!fresh.manifest.tabs?.some((t) => t.id === 'reference' && t.hidden) && !fresh.cheatsheet.length
    const opts: ModuleOpts = { invent: has.practice, planned: false, reference: !noReference }
    let moduleId = ''
    updatePack(packId, (p) => {
      moduleId = uniqueSlug(om.id || om.title, new Set(p.manifest.modules.map((m) => m.id)))
      p.manifest.modules.push({ id: moduleId, title: om.title, summary: om.summary, order: Math.max(0, ...p.manifest.modules.map((m) => m.order)) + 1 })
    })
    ctx.step('outline', 'done', `New module "${om.title}"${om.lessons.length ? ` with ${om.lessons.length} lesson${om.lessons.length === 1 ? '' : 's'}` : ''}`)
    for (const s of moduleSteps(moduleId, om, undefined, opts)) ensureStep(ctx, s.key, s.label)
    ensureStep(ctx, 'validate', 'Validate pack')
    await generateModule(ctx, { packId, brief, src }, om, moduleId, opts)
    if (ctx.cancelled()) return
    validateStep(ctx, packId)
  })
}

// ───────────────────────── more items ─────────────────────────

export async function moreItems(packId: string, moduleId: string, type: KnowledgeItemType | InstrumentPlanKey, count: number, focus: string): Promise<StudioJob> {
  const pack = requireEditable(packId)
  if (!pack.manifest.modules.some((m) => m.id === moduleId)) throw new Error(`Module not found: ${moduleId}`)
  const n = Math.max(1, Math.min(30, Math.round(Number(count)) || 1))
  const brief = briefOf(pack)
  if (typeof type === 'string' && type.startsWith('instrument:')) {
    const id = type.slice('instrument:'.length) as InstrumentId
    if (!packInstruments(pack).includes(id) || id === 'sql') throw new Error(`This pack does not use the instrument "${id}". Add it in the editor first.`)
    const label = isNativeInstrumentId(id) ? INSTRUMENT_INFO[id].title : (pack.customInstruments.find((c) => c.id === id)?.title ?? id)
    const steps: StudioStep[] = [{ key: 'items', label: `More ${label} items`, state: 'pending' }]
    return enqueue('more-items', `More ${label} items`.slice(0, 80), packId, steps, async (ctx) => {
      const added = await instrumentItemsStep(ctx, { packId, brief, src: sourceState([]) }, moduleId, id, n, 'items', focus, true)
      if (ctx.cancelled()) return
      ctx.step('items', 'done', `${added} of ${n} ${label} items added`)
    })
  }
  if (!['recall', 'mcq', 'explain', 'diagnose', 'sequence'].includes(type)) throw new Error('Only recall, mcq, explain, diagnose and sequence items, or instrument items, can be generated')
  const steps: StudioStep[] = [{ key: 'items', label: `More ${type} items`, state: 'pending' }]
  return enqueue('more-items', `More ${type} items`.slice(0, 80), packId, steps, async (ctx) => {
    const added = await itemsStep(ctx, { packId, brief, src: sourceState([]) }, moduleId, { [type]: n }, 'items', focus, true)
    if (ctx.cancelled()) return
    ctx.step('items', 'done', `${added} of ${n} ${type} items added`)
  })
}

// ───────────────────────── regenerate lesson ─────────────────────────

export async function regenerateLesson(packId: string, lessonId: string, instruction: string): Promise<StudioJob> {
  const pack = requireEditable(packId)
  const lesson = pack.lessons.find((l) => l.id === lessonId)
  if (!lesson) throw new Error(`Lesson not found: ${lessonId}`)
  const brief = briefOf(pack)
  const steps: StudioStep[] = [
    { key: 'fetch', label: 'Fetch sources', state: 'pending' },
    { key: 'lesson', label: `Rewrite: ${lesson.title}`, state: 'pending' }
  ]
  return enqueue('regenerate-lesson', `Rewrite: ${lesson.title}`.slice(0, 80), packId, steps, async (ctx) => {
    const urls = [...new Set([...lesson.sources.map((s) => s.url), ...brief.urls])].slice(0, 6)
    const src = await fetchStep(ctx, urls)
    if (ctx.cancelled()) return
    ctx.step('lesson', 'running')
    const g: Gen = { packId, brief, src }
    const fresh = loadPack(packId)
    const mctx = moduleCtx(fresh, brief, lesson.moduleId, fresh.lessons.filter((l) => l.moduleId === lesson.moduleId).map((l) => l.title))
    const r = await callFragment<PackLesson>(ctx, regenerateLessonPrompt(mctx, lesson, instruction, src.texts), (p) => {
      const v = checkLessons(p, g, lesson.moduleId, lesson.order - 1, `${lessonId}`, lesson.id)
      // sources cited before this rewrite stay citable
      v.ok.forEach((l) => (l.sources = l.sources.length ? l.sources : lesson.sources))
      return v
    })
    if (ctx.cancelled()) return
    if (!r.ok.length) {
      ctx.step('lesson', 'failed', r.failed)
      throw new Error(`Could not rewrite the lesson: ${r.failed ?? 'no usable output'}`)
    }
    const next = { ...r.ok[0], id: lesson.id, moduleId: lesson.moduleId, order: lesson.order, verified: false }
    updatePack(packId, (p) => {
      const i = p.lessons.findIndex((l) => l.id === lessonId)
      if (i === -1) throw new Error('The lesson was deleted while it was being rewritten')
      p.lessons[i] = next
    })
    ctx.step('lesson', 'done', 'Lesson rewritten; marked unverified')
  })
}

// ───────────────────────── verify sources ─────────────────────────

export async function verifySources(packId: string): Promise<StudioJob> {
  if (!packExists(packId)) throw new Error(`Pack not found: ${packId}`)
  const builtin = isBuiltin(packId)
  const steps: StudioStep[] = [{ key: 'verify', label: 'Check source links', state: 'pending' }]
  return enqueue('verify-sources', 'Check source links', packId, steps, async (ctx) => {
    ctx.step('verify', 'running')
    const pack = loadPack(packId)
    const urls = [...new Set(pack.lessons.flatMap((l) => l.sources.map((s) => s.url)))]
    if (!urls.length) return ctx.step('verify', 'done', 'No source links to check')
    const status = new Map<string, boolean>()
    let next = 0
    const worker = async (): Promise<void> => {
      while (next < urls.length && !ctx.cancelled()) {
        const u = urls[next++]
        status.set(u, await checkReachable(u))
        ctx.progress(status.size / urls.length)
      }
    }
    await Promise.all(Array.from({ length: Math.min(4, urls.length) }, worker))
    if (ctx.cancelled()) return
    const good = [...status.values()].filter(Boolean).length
    const summary = `${good} of ${urls.length} links reachable${good < urls.length ? `; broken: ${[...status].filter(([, v]) => !v).map(([u]) => u).join(', ').slice(0, 300)}` : ''}`
    if (builtin) return ctx.step('verify', 'done', `${summary} (built-in pack: results not stored)`)
    const checkedAt = nowIso()
    try {
      updatePack(packId, (p) => {
        for (const l of p.lessons) for (const s of l.sources) if (status.has(s.url)) Object.assign(s, { reachable: status.get(s.url), checkedAt })
      })
      ctx.step('verify', 'done', summary)
    } catch (e) {
      ctx.step('verify', 'failed', `${summary}; could not save: ${e instanceof Error ? e.message : String(e)}`)
    }
  })
}
