// Shared by main and renderer: native instrument configs and submissions, the static scan for custom
// instruments, the sealed-frame constants and a few pure helpers. No Electron, no DOM, no Node imports.
// Specification: docs/INSTRUMENTS.md. How to add an instrument: docs/ADDING-AN-INSTRUMENT.md.
//
// OWNERSHIP: each native instrument's config/submission interfaces live in the section named after it.
// A builder edits ONLY their own section (and their own INSTRUMENT_INFO entry).
import type { InstrumentId, InstrumentInfo, NativeInstrumentId, Pack, ValidationIssue } from './pack'

// ───────────────────────── ids ─────────────────────────

export const NATIVE_INSTRUMENT_IDS: readonly NativeInstrumentId[] = ['sql', 'numeric', 'code', 'canvas', 'procedure', 'practice-log']
export const CUSTOM_ID_RE = /^custom:[a-z0-9]+(?:-[a-z0-9]+)*$/

export const isNativeInstrumentId = (id: unknown): id is NativeInstrumentId => typeof id === 'string' && (NATIVE_INSTRUMENT_IDS as readonly string[]).includes(id)
export const isCustomInstrumentId = (id: unknown): id is `custom:${string}` => typeof id === 'string' && CUSTOM_ID_RE.test(id)
export const isInstrumentId = (id: unknown): id is InstrumentId => isNativeInstrumentId(id) || isCustomInstrumentId(id)

/** The instruments a pack uses: manifest.instruments plus the `sql` instrument implied by `capabilities: ['sql']`. */
export function packInstruments(pack: Pick<Pack, 'manifest'>): InstrumentId[] {
  const m = pack.manifest
  const out: InstrumentId[] = []
  for (const u of Array.isArray(m.instruments) ? m.instruments : []) if (u && isInstrumentId(u.id) && !out.includes(u.id)) out.push(u.id)
  if (Array.isArray(m.capabilities) && m.capabilities.includes('sql') && !out.includes('sql')) out.unshift('sql')
  return out
}

// ───────────────────────── catalog metadata ─────────────────────────
// Static descriptions for the six native instruments. Shown in Pack Studio, the editor and the pack overview.
// A native instrument is offered only when its module is registered (main `catalog()`), not merely listed here.

export const INSTRUMENT_INFO: Record<NativeInstrumentId, InstrumentInfo> = {
  sql: {
    id: 'sql',
    title: 'SQL sandbox',
    description: 'Write a query and run it against a sample database. Graded by comparing result sets.',
    grading: 'computed',
    goodFor: ['T-SQL and PostgreSQL practice', 'Data analysis exercises']
  },
  numeric: {
    id: 'numeric',
    title: 'Numeric answer',
    description: 'Work out a number (with a unit) and type it in. Checked within a tolerance, with a worked solution shown afterwards.',
    grading: 'computed',
    goodFor: ['Calculations and unit conversions', 'Baker\'s percentages and scaling', 'Capacity, cost and throughput estimates', 'Exam-style problems']
  },
  code: {
    id: 'code',
    title: 'Code exercise',
    description: 'Write Python or JavaScript in an editor and run it against tests, in the app, offline.',
    grading: 'computed',
    goodFor: ['Learning a programming language', 'Interview coding questions', 'Scripting and automation']
  },
  canvas: {
    id: 'canvas',
    title: 'Drawing on a grid',
    description: 'Draw on a dot grid or a blank canvas. Trace or reproduce a reference pattern (scored by overlap), or draw freely (judged).',
    grading: 'compared',
    goodFor: ['Dot-grid patterns such as Kolam, when the exact reference can be drawn once by someone who knows it', 'Geometry, diagrams and circuit sketches (traced or judged)', 'Letterforms and handwriting strokes']
  },
  procedure: {
    id: 'procedure',
    title: 'Step-by-step procedure',
    description: 'A recipe or any stepwise physical task: scale the quantities, tick off steps, run timers, add notes.',
    grading: 'self',
    goodFor: ['Cooking and baking', 'Lab and workshop procedures', 'Checklists and runbooks']
  },
  'practice-log': {
    id: 'practice-log',
    title: 'Practice log',
    description: 'Record what you made with a photo and a note. Judged against a rubric by the AI engine, or by you.',
    grading: 'judged',
    goodFor: ['Crafts and physical skills', 'Anything where the real result is a thing you made']
  }
}

// ───────────────────────── numeric (computed) ─────────────────────────

export interface NumericConfig { answer: number; tolerance: { abs?: number; rel?: number }; unit?: string; workedSolutionMd?: string }
export interface NumericSubmission { value: number }
// Pure helpers (parsing, tolerance check, validation, feedback) are in ./numeric.ts, shared by main, renderer and mock.

// ───────────────────────── code (computed by tests) ─────────────────────────
// Owner: the code-instrument builder.

export interface CodeConfig {
  language: 'python' | 'javascript'
  starter: string
  solution: string
  /** Each test calls `entry` with args and compares to expected (deep equality), or runs stdin -> stdout. */
  entry?: string
  tests: { name: string; args?: unknown[]; stdin?: string; expected: unknown; hidden?: boolean }[]
  timeLimitMs?: number // default 5000 per test
}
export interface CodeSubmission { source: string; results: { name: string; pass: boolean; got?: string; error?: string }[] }

// ───────────────────────── canvas (compared or judged) ─────────────────────────
// Owner: the canvas-instrument builder. Coordinates are in grid units; (0,0) is the first dot.

export interface CanvasGrid {
  kind: 'none' | 'square' | 'offset' // 'offset' = alternate rows shifted half a unit (idukku pulli)
  /** Dots per row, top to bottom, e.g. [1,3,5,3,1] for a diamond; [5,5,5,5,5] for a square. */
  rows: number[]
}
export interface Stroke { points: [number, number][]; closed?: boolean; curve?: boolean } // curve = smooth through points
export interface CanvasConfig {
  grid: CanvasGrid
  task: 'trace' | 'reproduce' | 'complete' | 'free'
  reference?: Stroke[] // target drawing
  given?: Stroke[] // pre-drawn part for 'complete'
  steps?: Stroke[][] // ordered playback for lessons and hints
  snap: 'dots' | 'between' | 'free' // where the pen snaps
  symmetry?: 'none' | 'mirror-v' | 'mirror-h' | 'rot-2' | 'rot-4'
  passScore?: number // 0.3..1; default by snap: 0.9 dots, 0.8 between, 0.75 free (defaultPassScore in canvas.ts)
  /** Optional addition (canvas builder): show the "mirror my strokes" drawing aid when `symmetry` is set. Off unless true. */
  assist?: boolean
}
export interface CanvasSubmission { strokes: Stroke[]; pngDataUrl?: string }

// ───────────────────────── procedure (completion + self rubric) ─────────────────────────
// Owner: the procedure-instrument builder.

export interface ProcedureConfig {
  title: string
  yield?: { amount: number; unit: string }
  /** `base: true` marks the flour (the 100% of a baker's percentage). Optional additions: `base`, `passive` on steps. */
  ingredients?: { name: string; qty: number; unit: string; bakersPct?: number; base?: boolean; note?: string }[]
  /** `passive: true` = waiting (rising, baking), not hands-on work; used for the active-time estimate. */
  steps: { text: string; timerSeconds?: number; checkpoint?: string; passive?: boolean }[]
  scalable?: boolean
}
export interface ProcedureSubmission { scale: number; completedSteps: number[]; notes: string; durationSeconds: number }

// ───────────────────────── practice-log (judged from a photo and notes) ─────────────────────────
// Owner: the practice-log builder. Photos are private and never exported.

export interface PracticeLogConfig { photo: 'required' | 'optional' | 'none'; guidanceMd?: string }
/** `selfPoints` (optional): the learner's own verdict per rubric point, in rubric order, when they assessed themselves. */
export interface PracticeLogSubmission { photoIds: string[]; notes: string; selfPoints?: ('covered' | 'partial' | 'missed')[] }

// ───────────────────────── custom instruments: limits, sealed frame, static scan ─────────────────────────

export const CUSTOM_INSTRUMENT_MAX_BYTES = 200 * 1024
export const SCRATCH_MAX_BYTES = 50 * 1024
export const CUSTOM_STATE_MAX_BYTES = SCRATCH_MAX_BYTES
export const FRAME_HEIGHT_MIN = 120
export const FRAME_HEIGHT_MAX = 1200
export const FRAME_READY_TIMEOUT_MS = 5000

/** Content-Security-Policy of the sealed frame. The same string is in public/sandbox-frame.html (a test keeps them equal). */
export const SEALED_FRAME_CSP = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; font-src data:"
/** iframe sandbox attribute: scripts only. No same-origin, forms, popups or top navigation. */
export const SEALED_FRAME_SANDBOX = 'allow-scripts'

export type FrameTheme = 'light' | 'dark'

/** frame -> host messages (the host validates every field again with parseFrameMessage). */
export type FrameMessage =
  | { t: 'boot' }
  | { t: 'ready' }
  | { t: 'resize'; height: number }
  | { t: 'state'; state: unknown }
  | { t: 'submit'; submission: unknown; score?: number; summary: string }
  // Sent by the tool SDK (src/shared/toolSdk.ts). 'error' reports an uncaught error; the other two answer the live check.
  | { t: 'error'; message: string }
  | { t: 'probe-result'; height: number; text: number; controls: number; errors: number }
  | { t: 'selftest-result'; ok: boolean; absent: boolean; message: string }

/** host -> frame messages. */
export type HostMessage =
  | { t: 'doc'; html: string }
  | { t: 'init'; config: unknown; theme: FrameTheme; accent: string; saved: unknown | null }
  | { t: 'theme'; theme: FrameTheme; accent: string }
  | { t: 'probe' }
  | { t: 'selftest' }

/** Strictly validates one message coming from a frame. Returns null for anything that is not exactly a known message. */
export function parseFrameMessage(data: unknown): FrameMessage | null {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null
  const d = data as Record<string, unknown>
  const keys = Object.keys(d)
  const only = (allowed: string[]): boolean => keys.every((k) => allowed.includes(k))
  switch (d.t) {
    case 'boot':
      return only(['t']) ? { t: 'boot' } : null
    case 'ready':
      return only(['t']) ? { t: 'ready' } : null
    case 'resize': {
      if (!only(['t', 'height']) || typeof d.height !== 'number' || !Number.isFinite(d.height)) return null
      return { t: 'resize', height: Math.max(FRAME_HEIGHT_MIN, Math.min(FRAME_HEIGHT_MAX, Math.round(d.height))) }
    }
    case 'state': {
      if (!only(['t', 'state'])) return null
      const size = jsonSize(d.state)
      return size !== null && size <= CUSTOM_STATE_MAX_BYTES ? { t: 'state', state: d.state } : null
    }
    case 'submit': {
      if (!only(['t', 'submission', 'score', 'summary'])) return null
      if (typeof d.summary !== 'string' || d.summary.length > 20_000) return null
      if (d.score !== undefined && (typeof d.score !== 'number' || !Number.isFinite(d.score) || d.score < 0 || d.score > 1)) return null
      const size = jsonSize(d.submission)
      if (size === null || size > CUSTOM_STATE_MAX_BYTES * 4) return null
      return { t: 'submit', submission: d.submission, ...(d.score !== undefined ? { score: d.score as number } : {}), summary: d.summary }
    }
    case 'error':
      return only(['t', 'message']) && typeof d.message === 'string' ? { t: 'error', message: d.message.slice(0, 300) } : null
    case 'probe-result': {
      if (!only(['t', 'height', 'text', 'controls', 'errors'])) return null
      const n = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < 1e7
      return n(d.height) && n(d.text) && n(d.controls) && n(d.errors) ? { t: 'probe-result', height: d.height, text: d.text, controls: d.controls, errors: d.errors } : null
    }
    case 'selftest-result':
      return only(['t', 'ok', 'absent', 'message']) && typeof d.ok === 'boolean' && typeof d.absent === 'boolean' && typeof d.message === 'string'
        ? { t: 'selftest-result', ok: d.ok, absent: d.absent, message: d.message.slice(0, 300) }
        : null
    default:
      return null
  }
}

/** Byte length of the JSON form, or null when the value is not JSON-serialisable (functions, cycles, undefined). */
export function jsonSize(v: unknown): number | null {
  try {
    const s = JSON.stringify(v)
    if (s === undefined) return null
    return typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(s).length : s.length
  } catch {
    return null
  }
}

interface ScanRule { id: string; re: RegExp; message: string }

const W3C_NS = /^https?:\/\/www\.w3\.org\/(?:2000\/svg|1999\/xlink|1999\/xhtml|1998\/Math\/MathML)\/?$/i

const SCAN_RULES: ScanRule[] = [
  { id: 'fetch', re: /\bfetch\s*\(/g, message: 'uses fetch(): custom instruments cannot use the network' },
  { id: 'xhr', re: /\bXMLHttpRequest\b/g, message: 'uses XMLHttpRequest: custom instruments cannot use the network' },
  { id: 'websocket', re: /\bWebSocket\b/g, message: 'uses WebSocket: custom instruments cannot use the network' },
  { id: 'eventsource', re: /\bEventSource\b/g, message: 'uses EventSource: custom instruments cannot use the network' },
  { id: 'beacon', re: /\bsendBeacon\b/g, message: 'uses sendBeacon: custom instruments cannot use the network' },
  { id: 'import', re: /\bimport\s*\(/g, message: 'uses dynamic import(): everything must be inline' },
  { id: 'importscripts', re: /\bimportScripts\s*\(/g, message: 'uses importScripts(): everything must be inline' },
  { id: 'script-src', re: /<script\b[^>]*\bsrc\s*=/gi, message: 'has <script src>: scripts must be inline' },
  { id: 'link', re: /<link\b/gi, message: 'has <link>: styles must be inline' },
  { id: 'iframe', re: /<iframe\b/gi, message: 'has <iframe>: nested frames are not allowed' },
  { id: 'object', re: /<object\b/gi, message: 'has <object>: embedded objects are not allowed' },
  { id: 'embed', re: /<embed\b/gi, message: 'has <embed>: embedded objects are not allowed' },
  { id: 'base', re: /<base\b/gi, message: 'has <base>: not allowed' },
  { id: 'refresh', re: /<meta\b[^>]*http-equiv\s*=\s*["']?refresh/gi, message: 'has a meta refresh: navigation is not allowed' },
  { id: 'css-import', re: /@import\b/gi, message: 'uses @import: styles must be inline' },
  { id: 'eval', re: /(?<![\w$])eval\s*\(|\bnew\s+Function\s*\(|\bset(?:Timeout|Interval)\s*\(\s*["'`]/g, message: 'uses eval, new Function or a string timer: the sealed frame forbids running text as code' },
  { id: 'window-top', re: /\bwindow\s*\.\s*top\b|(?<![\w$.])top\s*\.\s*(?:location|document|study|frames|parent)\b/g, message: 'reaches for window.top: the frame is sealed from the app' },
  { id: 'window-open', re: /\bwindow\s*\.\s*open\s*\(/g, message: 'opens a window: popups are not allowed' },
  { id: 'parent', re: /(?<![\w$.])(?:window\s*\.\s*)?parent\s*(?:\.\s*(?!postMessage\b)\w|\[)/g, message: 'uses parent other than parent.postMessage: the frame is sealed from the app' },
  { id: 'resource-url', re: /\b(?:src|href|action|poster|data|srcset|formaction)\s*=\s*["']?\s*(?:https?:)?\/\//gi, message: 'has a resource URL pointing outside the document (http:, https: or //)' },
  { id: 'css-url', re: /url\(\s*["']?\s*(?:https?:)?\/\//gi, message: 'has a CSS url() pointing outside the document' }
]

/**
 * Static scan of a custom instrument document. Returns one error per violated rule (with the first line it occurs on).
 * This is a first line of defence and a courtesy to authors: the sealed frame (sandbox + CSP) is what enforces the limits.
 */
export function scanCustomInstrumentHtml(html: string): ValidationIssue[] {
  const out: ValidationIssue[] = []
  const text = String(html ?? '')
  const lineOf = (index: number): number => text.slice(0, index).split('\n').length
  for (const rule of SCAN_RULES) {
    rule.re.lastIndex = 0
    const m = rule.re.exec(text)
    if (m) out.push({ severity: 'error', where: `html:line ${lineOf(m.index)}`, message: `The tool ${rule.message}.` })
  }
  // any absolute http(s) URL that is not an XML namespace
  for (const m of text.matchAll(/https?:\/\/[^\s"'<>)\\]+/gi)) {
    if (W3C_NS.test(m[0])) continue
    out.push({ severity: 'error', where: `html:line ${lineOf(m.index ?? 0)}`, message: `The tool mentions the web address ${m[0].slice(0, 60)}: custom instruments cannot load anything from the network.` })
    break
  }
  return out
}

/** Size and structure checks plus the static scan; used when a custom instrument is saved or generated. */
export function validateCustomInstrumentHtml(html: unknown): ValidationIssue[] {
  if (typeof html !== 'string' || !html.trim()) return [{ severity: 'error', where: 'html', message: 'The tool has no document.' }]
  const bytes = typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(html).length : html.length
  const out: ValidationIssue[] = []
  if (bytes > CUSTOM_INSTRUMENT_MAX_BYTES) out.push({ severity: 'error', where: 'html', message: `The tool is ${Math.round(bytes / 1024)} KB; the limit is ${CUSTOM_INSTRUMENT_MAX_BYTES / 1024} KB.` })
  if (!/<(?:html|body|script|div|main|canvas|svg)\b/i.test(html)) out.push({ severity: 'error', where: 'html', message: 'The tool does not look like an HTML document.' })
  out.push(...scanCustomInstrumentHtml(html))
  return out
}
