// OWNER: CORE. Pack validation: strict whole-pack checks plus lenient fragment validators for model output.
import { PACK_ICON_NAMES } from '../../shared/icons'
import type {
  CheatEntry, CustomInstrument, CustomInstrumentVersion, Difficulty, InstrumentId, InstrumentUse, ItemType, OutlineCustomSpec, OutlineModule, Pack, PackItem,
  OutlineTab, PackLesson, PackOutline, PackPage, RubricPoint, SourceRef, ValidationIssue
} from '../../shared/pack'
import { MAX_EXAMPLE_CONFIGS, capHistory, configShapeIssues } from '../../shared/customTools'
import { INSTRUMENT_INFO, isCustomInstrumentId, isInstrumentId, isNativeInstrumentId, jsonSize, packInstruments, validateCustomInstrumentHtml, SCRATCH_MAX_BYTES } from '../../shared/instruments'
import { MAX_PAGES, MAX_TAB_LABEL, OUTLINE_SECTIONS, SECTION_LABEL, isTabId, pageTab } from '../../shared/tabs'
import { getInstrument } from '../instruments'

const DIFFICULTIES: Difficulty[] = ['basic', 'intermediate', 'advanced', 'expert']
const GOALS = ['interview', 'skill', 'exam', 'general']
const ORIGINS = ['builtin', 'generated', 'imported', 'manual']
const ITEM_TYPES: ItemType[] = ['recall', 'mcq', 'explain', 'diagnose', 'sequence', 'sql', 'instrument']
const ARTIFACT_KINDS = ['log', 'error', 'ticket', 'code', 'config', 'output']
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const OUTLINE_TYPES = ['recall', 'mcq', 'explain', 'diagnose', 'sequence']

export interface FragmentOpts {
  /** Ids already present in the pack, so new ids are de-duplicated against them. */
  takenIds?: Iterable<string>
  /** Allow `sql` items (imports of packs with the sql capability). Model fragments never allow them. */
  allowSql?: boolean
  /** Ids of the pack's custom instruments. When given, `custom:*` items must refer to one of them. */
  customIds?: Iterable<string>
}

// ───────────────────────── helpers ─────────────────────────

export function slugify(s: string): string {
  return String(s ?? '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/g, '')
}

/** Returns `base`, or `base-2`, `base-3` ... the first not in `taken`. Adds the result to `taken`. */
export function dedupeId(base: string, taken: Set<string>): string {
  const b = base || 'item'
  let id = b
  for (let n = 2; taken.has(id); n++) id = `${b}-${n}`
  taken.add(id)
  return id
}

const isRec = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '')
const rawStr = (v: unknown): string => (typeof v === 'string' ? v : '')
const nonEmpty = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0
const words = (s: string): number => (s.match(/\S+/g) ?? []).length
const num = (v: unknown): number | null => {
  if (typeof v === 'number' && Number.isFinite(v)) return v
  if (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v))) return Number(v)
  return null
}
const isHttp = (u: unknown): boolean => {
  if (typeof u !== 'string') return false
  try {
    const p = new URL(u.trim())
    return p.protocol === 'http:' || p.protocol === 'https:'
  } catch {
    return false
  }
}
const diff = (v: unknown): Difficulty | null => (DIFFICULTIES.includes(v as Difficulty) ? (v as Difficulty) : null)
const strArray = (v: unknown): string[] => (Array.isArray(v) ? v.map((x) => str(x)).filter(Boolean) : [])
const err = (where: string, message: string): ValidationIssue => ({ severity: 'error', where, message })
const warn = (where: string, message: string): ValidationIssue => ({ severity: 'warning', where, message })

// ───────────────────────── instruments ─────────────────────────

const CUSTOM_GRADINGS = ['computed', 'judged', 'self']
const CUSTOM_ORIGINS = ['generated', 'manual']

/** Validate one custom instrument (a saved or generated document). `ok` is the cleaned value, or null when unusable. */
export function validateCustomInstrument(raw: unknown, where: string): { ok: CustomInstrument | null; issues: ValidationIssue[] } {
  const issues: ValidationIssue[] = []
  if (!isRec(raw)) return { ok: null, issues: [err(where, 'custom instrument is not an object')] }
  const id = str(raw.id)
  if (!isCustomInstrumentId(id)) issues.push(err(where, 'id must look like custom:my-tool (lowercase letters, digits, hyphens)'))
  if (!str(raw.title)) issues.push(err(where, 'title is empty'))
  if (typeof raw.description !== 'string') issues.push(err(where, 'description is missing'))
  if (!CUSTOM_GRADINGS.includes(raw.grading as string)) issues.push(err(where, `grading must be one of ${CUSTOM_GRADINGS.join(', ')}`))
  if (!CUSTOM_ORIGINS.includes(raw.origin as string)) issues.push(err(where, `origin must be one of ${CUSTOM_ORIGINS.join(', ')}`))
  if (raw.spec !== undefined && typeof raw.spec !== 'string') issues.push(err(where, 'spec must be text'))
  for (const i of validateCustomInstrumentHtml(raw.html)) issues.push({ ...i, where: `${where}.${i.where}` })
  if (issues.some((i) => i.severity === 'error')) return { ok: null, issues }
  const ok: CustomInstrument = {
    id: id as CustomInstrument['id'],
    title: str(raw.title),
    description: rawStr(raw.description).trim(),
    html: raw.html as string,
    grading: raw.grading as CustomInstrument['grading'],
    origin: raw.origin as CustomInstrument['origin']
  }
  if (nonEmpty(raw.spec)) ok.spec = raw.spec.trim()
  // optional fields written by the custom-tool builder (docs/CUSTOM-TOOLS.md); malformed values are dropped with a warning
  if (raw.configGuide !== undefined) {
    if (typeof raw.configGuide === 'string' && raw.configGuide.trim()) ok.configGuide = raw.configGuide.trim().slice(0, 4000)
    else issues.push(warn(where, 'configGuide must be text; it was dropped'))
  }
  if (raw.exampleConfigs !== undefined) {
    const ex = Array.isArray(raw.exampleConfigs) ? raw.exampleConfigs.filter((e) => jsonSize(e) !== null && (jsonSize(e) as number) <= SCRATCH_MAX_BYTES) : null
    if (ex) ok.exampleConfigs = ex.slice(0, MAX_EXAMPLE_CONFIGS)
    else issues.push(warn(where, 'exampleConfigs must be a list of JSON values; it was dropped'))
  }
  if (raw.verified !== undefined) {
    const v = raw.verified
    if (isRec(v) && typeof v.at === 'string' && typeof v.ok === 'boolean' && Array.isArray(v.notes)) ok.verified = { at: v.at, ok: v.ok, notes: v.notes.filter((n): n is string => typeof n === 'string').slice(0, 20).map((n) => n.slice(0, 400)) }
    else issues.push(warn(where, 'verified is malformed; it was dropped'))
  }
  if (raw.history !== undefined) {
    if (Array.isArray(raw.history)) {
      const hist: CustomInstrumentVersion[] = []
      for (const [i, h] of raw.history.entries()) {
        if (!isRec(h) || typeof h.html !== 'string' || !str(h.title) || !CUSTOM_GRADINGS.includes(h.grading as string)) {
          issues.push(warn(where, `history[${i}] is malformed; it was dropped`))
          continue
        }
        if (validateCustomInstrumentHtml(h.html).some((x) => x.severity === 'error')) {
          issues.push(warn(where, `history[${i}] does not pass the safety scan; it was dropped`))
          continue
        }
        hist.push({
          at: typeof h.at === 'string' ? h.at : '', ...(typeof h.note === 'string' && h.note ? { note: h.note.slice(0, 300) } : {}),
          title: str(h.title), description: typeof h.description === 'string' ? h.description : '', html: h.html, grading: h.grading as CustomInstrument['grading'],
          ...(typeof h.configGuide === 'string' && h.configGuide ? { configGuide: h.configGuide } : {}),
          ...(Array.isArray(h.exampleConfigs) ? { exampleConfigs: h.exampleConfigs.slice(0, MAX_EXAMPLE_CONFIGS) } : {}),
          ...(isRec(h.verified) && typeof h.verified.at === 'string' && typeof h.verified.ok === 'boolean' && Array.isArray(h.verified.notes) ? { verified: { at: h.verified.at, ok: h.verified.ok, notes: h.verified.notes.filter((n): n is string => typeof n === 'string') } } : {})
        })
      }
      const capped = capHistory(hist)
      if (capped.length) ok.history = capped
    } else issues.push(warn(where, 'history must be a list; it was dropped'))
  }
  return { ok, issues }
}

/** instrument id -> how many items of the pack use it */
export function instrumentUsage(pack: Pick<Pack, 'items'>): Map<string, number> {
  const m = new Map<string, number>()
  for (const it of pack.items ?? []) if (it?.type === 'instrument') m.set(it.instrument, (m.get(it.instrument) ?? 0) + 1)
  return m
}

/**
 * Item-level instrument checks shared by the whole-pack and fragment validators.
 * Returns the cleaned config (or null) and the issues. Custom instruments: config is free JSON up to the scratch cap.
 */
function checkInstrumentItem(id: string, config: unknown, hasRubric: boolean, where: string, customIds: Set<string> | null): { config: unknown; ok: boolean; issues: ValidationIssue[] } {
  const issues: ValidationIssue[] = []
  if (!isInstrumentId(id)) return { config: null, ok: false, issues: [err(where, `unknown instrument "${id}"`)] }
  if (isCustomInstrumentId(id)) {
    if (customIds && !customIds.has(id)) return { config: null, ok: false, issues: [err(where, `custom instrument "${id}" does not exist in this pack`)] }
    const size = jsonSize(config ?? {})
    if (size === null) return { config: null, ok: false, issues: [err(where, 'config must be plain JSON')] }
    if (size > SCRATCH_MAX_BYTES) return { config: null, ok: false, issues: [err(where, `config is ${Math.round(size / 1024)} KB; the limit is ${SCRATCH_MAX_BYTES / 1024} KB`)] }
    return { config: config ?? {}, ok: true, issues }
  }
  if (id === 'sql') return { config: null, ok: false, issues: [err(where, 'SQL exercises are items of type "sql", not instrument items')] }
  const inst = getInstrument(id)
  if (!inst) return { config: null, ok: false, issues: [err(where, `the "${id}" instrument is not available in this version of the app`)] }
  const r = inst.validateConfig(config, where)
  issues.push(...r.issues)
  if (r.ok === null || issues.some((i) => i.severity === 'error')) return { config: null, ok: false, issues }
  if ((inst.info.grading === 'judged') && !hasRubric) issues.push(err(where, `${inst.info.title} items are judged against a rubric, so a rubric is required`))
  return { config: r.ok, ok: !issues.some((i) => i.severity === 'error'), issues }
}

function checkManifestInstruments(m: Pack['manifest'], customIds: Set<string>, out: ValidationIssue[]): void {
  const raw = (m as { instruments?: unknown }).instruments
  if (raw === undefined) return // packs written before instruments existed
  if (!Array.isArray(raw)) return void out.push(err('manifest', 'instruments must be a list'))
  const seen = new Set<string>()
  raw.forEach((u, i) => {
    const w = `manifest.instruments[${i}]`
    if (!isRec(u) || !isInstrumentId(u.id)) return void out.push(err(w, `unknown instrument "${isRec(u) ? str(u.id) : ''}"`))
    if (seen.has(u.id)) out.push(err(w, `instrument "${u.id}" is listed twice`))
    seen.add(u.id)
    if (typeof u.purpose !== 'string') out.push(err(w, 'purpose must be text'))
    else if (!u.purpose.trim()) out.push(warn(w, `instrument "${u.id}" has no purpose`))
    if (isCustomInstrumentId(u.id) && !customIds.has(u.id)) out.push(err(w, `custom instrument "${u.id}" does not exist in this pack`))
    if (isNativeInstrumentId(u.id) && u.id !== 'sql' && !getInstrument(u.id)) out.push(warn(w, `the "${u.id}" instrument is not available in this version of the app`))
  })
}

// ───────────────────────── whole-pack validation (strict) ─────────────────────────

function checkRubric(rubric: unknown, label: string, where: string, out: ValidationIssue[]): void {
  if (!Array.isArray(rubric) || rubric.length === 0) {
    out.push(err(where, `${label} must be a non-empty list`))
    return
  }
  rubric.forEach((r, i) => {
    if (!isRec(r) || !nonEmpty(r.point)) out.push(err(where, `${label}[${i}] needs a point`))
    else if (typeof r.weight !== 'number' || !(r.weight > 0)) out.push(err(where, `${label}[${i}] weight must be a positive number`))
  })
}

function checkSources(sources: unknown, where: string, out: ValidationIssue[]): void {
  if (!Array.isArray(sources)) {
    out.push(err(where, 'sources must be a list'))
    return
  }
  sources.forEach((s, i) => {
    if (!isRec(s) || !nonEmpty(s.title)) out.push(err(where, `sources[${i}] needs a title`))
    if (!isRec(s) || !isHttp(s.url)) out.push(err(where, `sources[${i}] url must be an http(s) link`))
  })
}

/** Pure structural + referential validation of a pack. Returns [] for a clean pack. Never throws. */
export function validatePackData(pack: Pack): ValidationIssue[] {
  const out: ValidationIssue[] = []
  const m = pack?.manifest
  if (!isRec(m)) return [err('manifest', 'Pack has no manifest')]
  if (typeof m.schema !== 'number') out.push(err('manifest', 'schema version missing'))
  else if (m.schema > 1) out.push(err('manifest', `schema ${m.schema} is newer than this app understands`))
  if (!nonEmpty(m.id) || !SLUG.test(m.id)) out.push(err('manifest', 'id must be a lowercase slug (letters, digits, hyphens)'))
  for (const k of ['title', 'subtitle', 'description', 'accent', 'icon'] as const) {
    if (typeof m[k] !== 'string') out.push(err('manifest', `${k} is missing`))
    else if (!m[k].trim()) out.push(k === 'title' ? err('manifest', 'title is empty') : warn('manifest', `${k} is empty`))
  }
  if (!GOALS.includes(m.goal)) out.push(err('manifest', `goal must be one of ${GOALS.join(', ')}`))
  if (!ORIGINS.includes(m.origin)) out.push(err('manifest', `origin must be one of ${ORIGINS.join(', ')}`))
  if (!Array.isArray(m.capabilities) || m.capabilities.some((c) => c !== 'sql')) out.push(err('manifest', 'capabilities may only contain "sql"'))
  if (typeof m.version !== 'number') out.push(err('manifest', 'version must be a number'))
  if (!nonEmpty(m.createdAt) || !nonEmpty(m.updatedAt)) out.push(err('manifest', 'createdAt and updatedAt are required'))
  const hasSql = Array.isArray(m.capabilities) && m.capabilities.includes('sql')

  // custom instruments and the manifest's instrument list
  const customs = Array.isArray(pack.customInstruments) ? pack.customInstruments : []
  if (pack.customInstruments !== undefined && !Array.isArray(pack.customInstruments)) out.push(err('customInstruments', 'customInstruments must be a list'))
  const customIds = new Set<string>()
  customs.forEach((c, i) => {
    const w = `customInstrument:${isRec(c) && c.id ? String(c.id) : i}`
    const v = validateCustomInstrument(c, w)
    out.push(...v.issues)
    if (isRec(c) && typeof c.id === 'string') {
      if (customIds.has(c.id)) out.push(err(w, 'duplicate custom instrument id'))
      customIds.add(c.id)
    }
  })
  checkManifestInstruments(m, customIds, out)
  const listed = new Set<string>(packInstruments({ manifest: m }))

  // modules
  const moduleIds = new Set<string>()
  const modules = Array.isArray(m.modules) ? m.modules : []
  if (!Array.isArray(m.modules)) out.push(err('manifest', 'modules must be a list'))
  let prevOrder = -Infinity
  modules.forEach((mod, i) => {
    const w = `module:${mod?.id ?? i}`
    if (!nonEmpty(mod?.id) || !SLUG.test(mod.id)) out.push(err(w, 'module id must be a slug'))
    else if (moduleIds.has(mod.id)) out.push(err(w, 'duplicate module id'))
    else moduleIds.add(mod.id)
    if (!nonEmpty(mod?.title)) out.push(err(w, 'module title is empty'))
    if (typeof mod?.summary !== 'string') out.push(err(w, 'module summary is missing'))
    if (typeof mod?.order !== 'number') out.push(err(w, 'module order must be a number'))
    else {
      if (mod.order <= prevOrder) out.push(err(w, 'modules must be in ascending, distinct order'))
      prevOrder = mod.order
    }
  })

  // lessons
  const lessons = Array.isArray(pack.lessons) ? pack.lessons : []
  if (!Array.isArray(pack.lessons)) out.push(err('lessons', 'lessons must be a list'))
  const lessonIds = new Set<string>()
  const lessonsPerModule = new Map<string, number>()
  for (const [i, l] of lessons.entries()) {
    const w = `lesson:${l?.id ?? i}`
    if (!nonEmpty(l?.id) || !SLUG.test(l.id)) out.push(err(w, 'lesson id must be a slug'))
    else if (lessonIds.has(l.id)) out.push(err(w, 'duplicate lesson id'))
    else lessonIds.add(l.id)
    if (!moduleIds.has(l?.moduleId)) out.push(err(w, `moduleId "${l?.moduleId}" does not exist`))
    else lessonsPerModule.set(l.moduleId, (lessonsPerModule.get(l.moduleId) ?? 0) + 1)
    if (!nonEmpty(l?.title)) out.push(err(w, 'title is empty'))
    if (typeof l?.order !== 'number') out.push(err(w, 'order must be a number'))
    if (typeof l?.minutes !== 'number' || !(l.minutes > 0)) out.push(err(w, 'minutes must be a positive number'))
    if (!diff(l?.difficulty)) out.push(err(w, 'difficulty is invalid'))
    if (!nonEmpty(l?.bodyMd)) out.push(err(w, 'lesson body is empty'))
    else if (words(l.bodyMd) < 120) out.push(warn(w, `lesson body is very short (${words(l.bodyMd)} words)`))
    if (!Array.isArray(l?.keyPoints)) out.push(err(w, 'keyPoints must be a list'))
    if (typeof l?.verified !== 'boolean') out.push(err(w, 'verified must be true or false'))
    checkSources(l?.sources, w, out)
    // Verified built-in lessons (the legacy SQL pack) intentionally carry no external sources.
    if (Array.isArray(l?.sources) && l.sources.length === 0 && !(m.origin === 'builtin' && l.verified)) out.push(warn(w, 'lesson has no sources'))
  }

  // items
  const items = Array.isArray(pack.items) ? pack.items : []
  if (!Array.isArray(pack.items)) out.push(err('items', 'items must be a list'))
  const itemIds = new Set<string>()
  const itemsPerModule = new Map<string, number>()
  const prompts = new Map<string, string>()
  for (const [i, it] of items.entries()) {
    const w = `item:${it?.id ?? i}`
    if (!nonEmpty(it?.id) || !/^[a-z0-9][a-z0-9_-]*$/i.test(it.id)) out.push(err(w, 'item id must be a slug'))
    else if (itemIds.has(it.id)) out.push(err(w, 'duplicate item id'))
    else itemIds.add(it.id)
    if (!moduleIds.has(it?.moduleId)) out.push(err(w, `moduleId "${it?.moduleId}" does not exist`))
    else itemsPerModule.set(it.moduleId, (itemsPerModule.get(it.moduleId) ?? 0) + 1)
    if (it?.lessonId !== undefined && !lessonIds.has(it.lessonId)) out.push(err(w, `lessonId "${it.lessonId}" does not exist`))
    if (!diff(it?.difficulty)) out.push(err(w, 'difficulty is invalid'))
    if (!Array.isArray(it?.tags)) out.push(err(w, 'tags must be a list'))
    if (!nonEmpty(it?.title)) out.push(err(w, 'title is empty'))
    if (!ITEM_TYPES.includes(it?.type)) {
      out.push(err(w, `unknown item type "${it?.type}"`))
      continue
    }
    let promptText = ''
    switch (it.type) {
      case 'recall':
        if (!nonEmpty(it.promptMd)) out.push(err(w, 'promptMd is empty'))
        if (!nonEmpty(it.answerMd)) out.push(err(w, 'answerMd is empty'))
        promptText = it.promptMd
        break
      case 'mcq': {
        if (!nonEmpty(it.promptMd)) out.push(err(w, 'promptMd is empty'))
        if (!Array.isArray(it.choices) || it.choices.length < 2 || it.choices.some((c) => !nonEmpty(c))) out.push(err(w, 'mcq needs at least 2 non-empty choices'))
        const n = Array.isArray(it.choices) ? it.choices.length : 0
        if (!Array.isArray(it.correct) || it.correct.length === 0) out.push(err(w, 'mcq.correct must not be empty'))
        else if (it.correct.some((c) => !Number.isInteger(c) || c < 0 || c >= n)) out.push(err(w, 'mcq.correct has an index outside the choices'))
        else if (new Set(it.correct).size !== it.correct.length) out.push(err(w, 'mcq.correct has duplicate indexes'))
        if (typeof it.explainMd !== 'string') out.push(err(w, 'explainMd is missing'))
        promptText = it.promptMd
        break
      }
      case 'explain':
        if (!nonEmpty(it.promptMd)) out.push(err(w, 'promptMd is empty'))
        checkRubric(it.rubric, 'rubric', w, out)
        if (!nonEmpty(it.modelAnswerMd)) out.push(err(w, 'modelAnswerMd is empty'))
        if (!Array.isArray(it.followUps)) out.push(err(w, 'followUps must be a list'))
        if (typeof it.personal !== 'boolean') out.push(err(w, 'personal must be true or false'))
        promptText = it.promptMd
        break
      case 'diagnose':
        if (!isRec(it.artifact) || !nonEmpty(it.artifact.text)) out.push(err(w, 'artifact.text is empty'))
        else if (!ARTIFACT_KINDS.includes(it.artifact.kind)) out.push(err(w, 'artifact.kind is invalid'))
        if (!nonEmpty(it.questionMd)) out.push(err(w, 'questionMd is empty'))
        checkRubric(it.expectedFindings, 'expectedFindings', w, out)
        if (!Array.isArray(it.askFor)) out.push(err(w, 'askFor must be a list'))
        if (!nonEmpty(it.modelAnswerMd)) out.push(err(w, 'modelAnswerMd is empty'))
        promptText = `${it.questionMd}\n${it.artifact?.text ?? ''}`
        break
      case 'sequence':
        if (!nonEmpty(it.promptMd)) out.push(err(w, 'promptMd is empty'))
        if (!Array.isArray(it.steps) || it.steps.length < 3 || it.steps.some((s) => !nonEmpty(s))) out.push(err(w, 'sequence needs at least 3 non-empty steps'))
        promptText = it.promptMd
        break
      case 'sql':
        if (!hasSql) out.push(err(w, 'sql items need the "sql" capability'))
        if (!nonEmpty(it.promptMd)) out.push(err(w, 'promptMd is empty'))
        if (!isRec(it.solution) || !nonEmpty(it.solution.pglite) || !nonEmpty(it.solution.mssql)) out.push(err(w, 'solution needs pglite and mssql queries'))
        promptText = it.promptMd
        break
      case 'instrument': {
        if (!nonEmpty(it.promptMd)) out.push(err(w, 'promptMd is empty'))
        const hasRubric = Array.isArray(it.rubric) && it.rubric.length > 0
        if (it.rubric !== undefined) checkRubric(it.rubric, 'rubric', w, out)
        const c = checkInstrumentItem(String(it.instrument ?? ''), it.config, hasRubric, w, customIds)
        out.push(...c.issues)
        if (c.ok && isCustomInstrumentId(it.instrument)) for (const m2 of configShapeIssues(it.config, customs.find((x) => x?.id === it.instrument)?.exampleConfigs)) out.push(warn(w, m2))
        if (c.ok && isInstrumentId(it.instrument) && !listed.has(it.instrument)) out.push(warn(w, `uses the "${it.instrument}" instrument, which the pack does not list in manifest.instruments`))
        promptText = it.promptMd
        break
      }
    }
    const key = String(promptText ?? '').trim().toLowerCase().replace(/\s+/g, ' ')
    if (key) {
      const first = prompts.get(key)
      if (first) out.push(warn(w, `same prompt as item ${first}`))
      else prompts.set(key, it.id)
    }
  }

  // cheat sheet
  const cheats = Array.isArray(pack.cheatsheet) ? pack.cheatsheet : []
  if (!Array.isArray(pack.cheatsheet)) out.push(err('cheatsheet', 'cheatsheet must be a list'))
  cheats.forEach((c, i) => {
    const w = `cheatsheet[${i}]`
    if (!nonEmpty(c?.section)) out.push(err(w, 'section is empty'))
    if (!nonEmpty(c?.term)) out.push(err(w, 'term is empty'))
    if (!nonEmpty(c?.meaningMd)) out.push(err(w, 'meaningMd is empty'))
    if (c?.example !== undefined && typeof c.example !== 'string') out.push(err(w, 'example must be text'))
  })

  // pages and tabs
  const pages = Array.isArray(pack.pages) ? pack.pages : []
  if (pack.pages !== undefined && !Array.isArray(pack.pages)) out.push(err('pages', 'pages must be a list'))
  const pageIds = new Set<string>()
  pages.forEach((p, i) => {
    const w = `page:${p?.id ?? i}`
    if (!nonEmpty(p?.id) || !SLUG.test(p.id)) out.push(err(w, 'page id must be a slug'))
    else if (pageIds.has(p.id)) out.push(err(w, 'duplicate page id'))
    else pageIds.add(p.id)
    if (!nonEmpty(p?.title)) out.push(err(w, 'page title is empty'))
    if (!nonEmpty(p?.bodyMd)) out.push(warn(w, 'page is empty'))
  })
  if (m.tabs !== undefined && !Array.isArray(m.tabs)) out.push(err('tabs', 'tabs must be a list'))
  else for (const t of m.tabs ?? []) if (!isTabId(t?.id) || (t.id.startsWith('page:') && !pageIds.has(t.id.slice(5)))) out.push(warn('tabs', `tab "${t?.id}" is ignored: there is nothing with that id`))

  // structure warnings. A pack without any lessons (or any practice) is a choice, not a gap.
  const bare = !lessons.length && !items.length && !pages.length
  for (const mod of modules) {
    if (!mod?.id) continue
    if ((lessons.length || bare) && !lessonsPerModule.get(mod.id)) out.push(warn(`module:${mod.id}`, 'module has no lessons'))
    if ((items.length || bare) && !itemsPerModule.get(mod.id)) out.push(warn(`module:${mod.id}`, 'module has no practice items'))
  }
  return out
}

// ───────────────────────── fragment validators (lenient) ─────────────────────────

function takenSet(opts?: FragmentOpts): Set<string> {
  return new Set(opts?.takenIds ?? [])
}

function coerceSources(raw: unknown, where: string, issues: ValidationIssue[]): SourceRef[] {
  if (!Array.isArray(raw)) return []
  const out: SourceRef[] = []
  raw.forEach((s, i) => {
    const url = isRec(s) ? str(s.url) : ''
    if (!isHttp(url)) {
      issues.push(warn(where, `source ${i + 1} dropped: url is not an http(s) link`))
      return
    }
    const ref: SourceRef = {
      title: (isRec(s) ? str(s.title) : '') || new URL(url).hostname,
      url,
      reachable: isRec(s) && typeof s.reachable === 'boolean' ? s.reachable : null
    }
    if (isRec(s) && nonEmpty(s.checkedAt)) ref.checkedAt = s.checkedAt
    out.push(ref)
  })
  return out
}

/** Coerce and validate lessons returned by the model (or imported). Unrepairable entries are dropped and reported. */
export function validateLessons(lessons: unknown, moduleIds: string[], where: string, opts?: FragmentOpts): { ok: PackLesson[]; issues: ValidationIssue[] } {
  const issues: ValidationIssue[] = []
  const ok: PackLesson[] = []
  if (!Array.isArray(lessons)) return { ok, issues: [err(where, 'expected a list of lessons')] }
  const taken = takenSet(opts)
  const mods = new Set(moduleIds)
  lessons.forEach((raw, i) => {
    const w = `${where}[${i}]`
    if (!isRec(raw)) return void issues.push(err(w, 'lesson is not an object'))
    const title = str(raw.title)
    if (!title) return void issues.push(err(w, 'lesson dropped: title is empty'))
    const bodyMd = rawStr(raw.bodyMd).trim()
    if (!bodyMd) return void issues.push(err(w, `lesson "${title}" dropped: body is empty`))
    const moduleId = str(raw.moduleId)
    if (!mods.has(moduleId)) return void issues.push(err(w, `lesson "${title}" dropped: moduleId "${moduleId}" does not exist`))
    const given = nonEmpty(raw.id)
    const id = dedupeId(slugify(str(raw.id)) || slugify(title) || 'lesson', taken)
    if (given && id !== str(raw.id)) issues.push(warn(w, `lesson id "${str(raw.id)}" changed to "${id}"`))
    const bodyWords = words(bodyMd)
    const sources = coerceSources(raw.sources, w, issues)
    if (bodyWords < 120) issues.push(warn(w, `lesson "${title}" is very short (${bodyWords} words)`))
    if (sources.length === 0) issues.push(warn(w, `lesson "${title}" has no sources`))
    const lesson: PackLesson = {
      id,
      moduleId,
      order: num(raw.order) ?? i + 1,
      title,
      minutes: Math.max(1, Math.round(num(raw.minutes) ?? Math.ceil(bodyWords / 200))),
      difficulty: diff(raw.difficulty) ?? 'intermediate',
      bodyMd,
      keyPoints: strArray(raw.keyPoints),
      sources,
      verified: raw.verified === true
    }
    if (Array.isArray(raw.sqlExamples)) lesson.sqlExamples = raw.sqlExamples as PackLesson['sqlExamples']
    if (nonEmpty(raw.legacyDiagram)) lesson.legacyDiagram = raw.legacyDiagram
    ok.push(lesson)
  })
  return { ok, issues }
}

function coerceRubric(raw: unknown, w: string, label: string, issues: ValidationIssue[]): RubricPoint[] {
  if (!Array.isArray(raw)) return []
  const out: RubricPoint[] = []
  raw.forEach((r, i) => {
    const point = typeof r === 'string' ? r.trim() : isRec(r) ? str(r.point) : ''
    if (!point) return void issues.push(warn(w, `${label}[${i}] dropped: no point text`))
    const weight = isRec(r) && r.weight !== undefined ? num(r.weight) : 1
    if (weight === null || weight <= 0) return void issues.push(warn(w, `${label}[${i}] dropped: weight must be positive`))
    out.push({ point, weight })
  })
  return out
}

function coerceIndexes(raw: unknown): number[] {
  const arr = Array.isArray(raw) ? raw : raw === undefined || raw === null ? [] : [raw]
  const out: number[] = []
  for (const v of arr) {
    const n = num(v)
    if (n !== null && Number.isInteger(n) && !out.includes(n)) out.push(n)
  }
  return out
}

/** Coerce and validate practice items. `sql` items are rejected unless `opts.allowSql`. */
export function validateItems(
  items: unknown, moduleIds: string[], lessonIds: string[], where: string, opts?: FragmentOpts
): { ok: PackItem[]; issues: ValidationIssue[] } {
  const issues: ValidationIssue[] = []
  const ok: PackItem[] = []
  if (!Array.isArray(items)) return { ok, issues: [err(where, 'expected a list of items')] }
  const taken = takenSet(opts)
  const mods = new Set(moduleIds)
  const lessons = new Set(lessonIds)
  items.forEach((raw, i) => {
    const w = `${where}[${i}]`
    if (!isRec(raw)) return void issues.push(err(w, 'item is not an object'))
    const type = str(raw.type) as ItemType
    if (!ITEM_TYPES.includes(type)) return void issues.push(err(w, `item dropped: unknown type "${str(raw.type)}"`))
    if (type === 'sql' && !opts?.allowSql) return void issues.push(err(w, 'item dropped: sql items are not allowed here'))
    const moduleId = str(raw.moduleId)
    if (!mods.has(moduleId)) return void issues.push(err(w, `item dropped: moduleId "${moduleId}" does not exist`))
    let lessonId: string | undefined
    if (nonEmpty(raw.lessonId)) {
      if (lessons.has(str(raw.lessonId))) lessonId = str(raw.lessonId)
      else issues.push(warn(w, `lessonId "${str(raw.lessonId)}" does not exist and was removed`))
    }
    const promptMd = rawStr(raw.promptMd).trim()
    const modelAnswerMd = rawStr(raw.modelAnswerMd).trim()
    const drop = (why: string): void => void issues.push(err(w, `${type} item dropped: ${why}`))

    // type-specific body (built first so an unusable item does not consume an id)
    let body: Record<string, unknown>
    let titleSource = promptMd
    switch (type) {
      case 'recall': {
        const answerMd = rawStr(raw.answerMd).trim()
        if (!promptMd || !answerMd) return drop('promptMd and answerMd are required')
        body = { promptMd, answerMd }
        break
      }
      case 'mcq': {
        const choices = Array.isArray(raw.choices) ? raw.choices.map((c) => str(c)) : []
        if (!promptMd) return drop('promptMd is required')
        if (choices.length < 2 || choices.some((c) => !c)) return drop('needs at least 2 non-empty choices')
        const correct = coerceIndexes(raw.correct).sort((a, b) => a - b)
        if (correct.length === 0) return drop('correct must list at least one choice')
        if (correct.some((c) => c < 0 || c >= choices.length)) return drop('correct has an index outside the choices')
        body = { promptMd, choices, correct, explainMd: rawStr(raw.explainMd).trim() }
        break
      }
      case 'explain': {
        const rubric = coerceRubric(raw.rubric, w, 'rubric', issues)
        if (!promptMd) return drop('promptMd is required')
        if (rubric.length === 0) return drop('rubric needs at least one weighted point')
        if (!modelAnswerMd) return drop('modelAnswerMd is required')
        body = { promptMd, rubric, modelAnswerMd, followUps: strArray(raw.followUps), personal: raw.personal === true }
        break
      }
      case 'diagnose': {
        const a = isRec(raw.artifact) ? raw.artifact : {}
        const text = rawStr(a.text).trim()
        const questionMd = rawStr(raw.questionMd).trim()
        const expectedFindings = coerceRubric(raw.expectedFindings, w, 'expectedFindings', issues)
        if (!text) return drop('artifact.text is required')
        if (!questionMd) return drop('questionMd is required')
        if (expectedFindings.length === 0) return drop('expectedFindings needs at least one weighted point')
        if (!modelAnswerMd) return drop('modelAnswerMd is required')
        let kind = str(a.kind)
        if (!ARTIFACT_KINDS.includes(kind)) {
          issues.push(warn(w, `artifact.kind "${kind}" replaced by "output"`))
          kind = 'output'
        }
        const artifact: { kind: string; language?: string; text: string } = { kind, text }
        if (nonEmpty(a.language)) artifact.language = str(a.language)
        body = { artifact, questionMd, expectedFindings, askFor: strArray(raw.askFor), modelAnswerMd }
        titleSource = questionMd
        break
      }
      case 'sequence': {
        const steps = Array.isArray(raw.steps) ? raw.steps.map((s) => str(s)) : []
        if (!promptMd) return drop('promptMd is required')
        if (steps.length < 3 || steps.some((s) => !s)) return drop('needs at least 3 non-empty steps')
        body = { promptMd, steps, explainMd: rawStr(raw.explainMd).trim() }
        break
      }
      case 'instrument': {
        const instrument = str(raw.instrument)
        if (!promptMd) return drop('promptMd is required')
        const rubric = raw.rubric === undefined ? [] : coerceRubric(raw.rubric, w, 'rubric', issues)
        const c = checkInstrumentItem(instrument, raw.config, rubric.length > 0, w, opts?.customIds ? new Set(opts.customIds) : null)
        issues.push(...c.issues.map((i) => (i.severity === 'error' ? { ...i, message: `instrument item dropped: ${i.message}` } : i)))
        if (!c.ok) return
        body = {
          instrument,
          promptMd,
          config: c.config,
          ...(rubric.length ? { rubric } : {}),
          ...(modelAnswerMd ? { modelAnswerMd } : {}),
          ...(nonEmpty(raw.explainMd) ? { explainMd: raw.explainMd.trim() } : {})
        }
        break
      }
      case 'sql': {
        const sol = isRec(raw.solution) ? raw.solution : {}
        if (!promptMd || !nonEmpty(sol.pglite) || !nonEmpty(sol.mssql)) return drop('promptMd and both solutions are required')
        body = {
          kind: raw.kind === 'scenario' ? 'scenario' : 'exercise',
          promptMd,
          hint: rawStr(raw.hint),
          solution: { pglite: str(sol.pglite), mssql: str(sol.mssql) },
          orderMatters: raw.orderMatters === true,
          explainMd: rawStr(raw.explainMd).trim()
        }
        break
      }
    }
    const given = nonEmpty(raw.id)
    const title = str(raw.title) || titleSource.replace(/\s+/g, ' ').slice(0, 70)
    const id = dedupeId(slugify(str(raw.id)) || slugify(title).slice(0, 40) || type, taken)
    if (given && id !== str(raw.id)) issues.push(warn(w, `item id "${str(raw.id)}" changed to "${id}"`))
    const item = {
      id,
      moduleId,
      ...(lessonId ? { lessonId } : {}),
      difficulty: diff(raw.difficulty) ?? 'intermediate',
      tags: strArray(raw.tags),
      title,
      type,
      ...body
    } as unknown as PackItem
    ok.push(item)
  })
  return { ok, issues }
}

export function validateCheatsheet(entries: unknown, where: string): { ok: CheatEntry[]; issues: ValidationIssue[] } {
  const issues: ValidationIssue[] = []
  const ok: CheatEntry[] = []
  if (!Array.isArray(entries)) return { ok, issues: [err(where, 'expected a list of cheat-sheet entries')] }
  entries.forEach((raw, i) => {
    const w = `${where}[${i}]`
    if (!isRec(raw)) return void issues.push(err(w, 'entry is not an object'))
    const section = str(raw.section)
    const term = str(raw.term)
    const meaningMd = rawStr(raw.meaningMd).trim()
    if (!term || !meaningMd) return void issues.push(err(w, 'entry dropped: term and meaningMd are required'))
    const e: CheatEntry = { section: section || 'General', term, meaningMd }
    if (!section) issues.push(warn(w, 'section missing; "General" used'))
    if (nonEmpty(raw.example)) e.example = raw.example.trim()
    ok.push(e)
  })
  return { ok, issues }
}

export function validatePages(raw: unknown, where: string): { ok: PackPage[]; issues: ValidationIssue[] } {
  const issues: ValidationIssue[] = []
  const ok: PackPage[] = []
  if (!Array.isArray(raw)) return { ok, issues: [err(where, 'expected a list of pages')] }
  const taken = new Set<string>()
  raw.forEach((r, i) => {
    const w = `${where}[${i}]`
    const title = isRec(r) ? str(r.title).replace(/\s+/g, ' ').slice(0, MAX_TAB_LABEL) : ''
    if (!isRec(r) || !title) return void issues.push(err(w, 'page dropped: a title is required'))
    ok.push({ id: dedupeId(slugify(str(r.id)) || slugify(title) || `page-${i + 1}`, taken), title, bodyMd: rawStr(r.bodyMd).trim() })
  })
  return { ok, issues }
}

/**
 * The tabs of an outline. Undefined when the model gave none. A section the modules clearly have (lessons, practice)
 * is added when it was forgotten, so planned content is never thrown away.
 */
function coerceOutlineTabs(raw: unknown, modules: OutlineModule[], issues: ValidationIssue[]): OutlineTab[] | undefined {
  if (!Array.isArray(raw)) return undefined
  const out: OutlineTab[] = []
  const taken = new Set<string>()
  for (const r of raw as unknown[]) {
    const id = (isRec(r) ? str(r.id) : str(r)).toLowerCase()
    const label = (isRec(r) ? str(r.label) || str(r.title) : '').replace(/\s+/g, ' ').slice(0, MAX_TAB_LABEL)
    if ((OUTLINE_SECTIONS as string[]).includes(id)) {
      const sec = id as (typeof OUTLINE_SECTIONS)[number]
      if (!out.some((t) => t.id === sec)) out.push({ id: sec, label: label || SECTION_LABEL[sec] })
    } else if (id === 'page' || id.startsWith('page:')) {
      if (!label) issues.push(warn('outline.tabs', 'page dropped: a label is required'))
      else if (taken.size >= MAX_PAGES) issues.push(warn('outline.tabs', `page "${label}" dropped: a pack can have at most ${MAX_PAGES} pages`))
      else out.push({ id: pageTab(dedupeId(slugify(id.slice(5)) || slugify(label) || 'page', taken)), label, summary: isRec(r) ? str(r.summary) : '' })
    } else if (id && id !== 'overview' && id !== 'review' && id !== 'notes') issues.push(warn('outline.tabs', `tab "${id}" ignored`))
  }
  if (!out.some((t) => t.id === 'learn') && modules.some((m) => m.lessons.length)) out.unshift({ id: 'learn', label: SECTION_LABEL.learn })
  if (!out.some((t) => t.id === 'practise') && modules.some((m) => Object.values(m.itemPlan).some((n) => (n ?? 0) > 0))) {
    out.splice(out.findIndex((t) => t.id === 'learn') + 1, 0, { id: 'practise', label: SECTION_LABEL.practise })
  }
  return out.length ? out : undefined
}

/** Cleans the `instruments` and `customSpecs` of an outline. Native instruments must be registered and not sql. */
function coerceOutlineInstruments(rawInst: unknown, rawSpecs: unknown, issues: ValidationIssue[]): { instruments: InstrumentUse[]; customSpecs: OutlineCustomSpec[] } {
  const customSpecs: OutlineCustomSpec[] = []
  const takenSpec = new Set<string>()
  if (Array.isArray(rawSpecs)) {
    rawSpecs.forEach((r, i) => {
      const w = `outline.customSpecs[${i}]`
      if (!isRec(r)) return void issues.push(warn(w, 'custom instrument spec dropped: not an object'))
      const title = str(r.title)
      const spec = rawStr(r.spec).trim()
      if (!title || !spec) return void issues.push(warn(w, 'custom instrument spec dropped: title and spec are required'))
      const base = slugify(str(r.id).replace(/^custom:/, '')) || slugify(title) || `tool-${i + 1}`
      let n = base
      for (let k = 2; takenSpec.has(n); k++) n = `${base}-${k}`
      takenSpec.add(n)
      const grading = CUSTOM_GRADINGS.includes(r.grading as string) ? (r.grading as OutlineCustomSpec['grading']) : 'self'
      if (r.grading !== grading) issues.push(warn(w, `grading "${str(r.grading)}" replaced by "self"`))
      customSpecs.push({ id: `custom:${n}`, title, spec, grading })
    })
  }
  const instruments: InstrumentUse[] = []
  const seen = new Set<string>()
  if (Array.isArray(rawInst)) {
    rawInst.forEach((r, i) => {
      const w = `outline.instruments[${i}]`
      const id = isRec(r) ? str(r.id) : typeof r === 'string' ? r.trim() : ''
      if (!isNativeInstrumentId(id) || id === 'sql') return void issues.push(warn(w, `instrument "${id}" ignored (only native instruments other than sql can be chosen here)`))
      if (!getInstrument(id)) return void issues.push(warn(w, `instrument "${id}" ignored: not available in this version of the app`))
      if (seen.has(id)) return
      seen.add(id)
      let purpose = isRec(r) ? str(r.purpose) : ''
      if (!purpose) {
        issues.push(warn(w, `instrument "${id}" has no purpose; its description is used`))
        purpose = INSTRUMENT_INFO[id].description
      }
      instruments.push({ id, purpose })
    })
  }
  for (const c of customSpecs) if (!seen.has(c.id)) instruments.push({ id: c.id as InstrumentId, purpose: c.title })
  return { instruments, customSpecs }
}

/** Validate the AI-drafted outline. `ok` is null when nothing usable remains. */
export function validateOutline(outline: unknown): { ok: PackOutline | null; issues: ValidationIssue[] } {
  const issues: ValidationIssue[] = []
  if (!isRec(outline)) return { ok: null, issues: [err('outline', 'outline is not an object')] }
  const title = str(outline.title)
  if (!title) issues.push(err('outline', 'title is required'))
  if (!Array.isArray(outline.modules) || outline.modules.length === 0) issues.push(err('outline', 'at least one module is required'))
  if (issues.length) return { ok: null, issues }
  const taken = new Set<string>()
  const modules: OutlineModule[] = []
  const { instruments, customSpecs } = coerceOutlineInstruments(outline.instruments, outline.customSpecs, issues)
  const planKeys = new Set<string>(instruments.map((u) => `instrument:${u.id}`))
  ;(outline.modules as unknown[]).forEach((raw, i) => {
    const w = `outline.modules[${i}]`
    if (!isRec(raw)) return void issues.push(err(w, 'module is not an object'))
    const mt = str(raw.title)
    if (!mt) return void issues.push(err(w, 'module dropped: title is required'))
    const lessons: OutlineModule['lessons'] = []
    if (Array.isArray(raw.lessons)) {
      raw.lessons.forEach((l, j) => {
        const lt = isRec(l) ? str(l.title) : typeof l === 'string' ? l.trim() : ''
        if (!lt) return void issues.push(warn(`${w}.lessons[${j}]`, 'lesson dropped: title is required'))
        const mins = isRec(l) ? num(l.minutes) : null
        lessons.push({ title: lt, summary: isRec(l) ? str(l.summary) : '', minutes: mins && mins > 0 ? Math.round(mins) : 8 })
      })
    }
    if (lessons.length === 0) issues.push(warn(w, `module "${mt}" has no lessons`))
    const itemPlan: OutlineModule['itemPlan'] = {}
    if (isRec(raw.itemPlan)) {
      for (const [k, v] of Object.entries(raw.itemPlan)) {
        const isInstrumentKey = k.startsWith('instrument:')
        if (isInstrumentKey ? !planKeys.has(k) : !OUTLINE_TYPES.includes(k)) {
          issues.push(warn(w, isInstrumentKey ? `itemPlan "${k}" ignored: that instrument is not part of this outline` : `itemPlan type "${k}" ignored`))
          continue
        }
        const n = num(v)
        if (n !== null && n >= 0) (itemPlan as Record<string, number>)[k] = Math.round(n)
      }
    }
    modules.push({ id: dedupeId(slugify(str(raw.id)) || slugify(mt) || `module-${i + 1}`, taken), title: mt, summary: str(raw.summary), lessons, itemPlan })
  })
  if (modules.length === 0) return { ok: null, issues: [...issues, err('outline', 'no usable modules remain')] }
  const tabs = coerceOutlineTabs(outline.tabs, modules, issues)
  return {
    ok: {
      title,
      subtitle: str(outline.subtitle),
      description: str(outline.description),
      icon: (PACK_ICON_NAMES as readonly string[]).includes(str(outline.icon)) ? str(outline.icon) : 'BookOpen',
      accent: str(outline.accent) || '#4f7cff',
      modules,
      instruments,
      customSpecs,
      ...(tabs ? { tabs } : {})
    },
    issues
  }
}
