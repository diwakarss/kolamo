// Browser-preview versions of the custom-tool services: the pack store rules (history, revert, removal) and a scripted
// "AI engine" that writes tools from the three hand-written reference tools. The live check is REAL (the same hidden
// sealed frame the Electron app uses), so the preview shows genuine verification results.
import { capHistory, versionOf } from '../../../shared/customTools'
import type { CustomInstrument, Pack } from '../../../shared/pack'
import { REFERENCE_TOOLS } from '../../../shared/referenceTools'
import { verifyToolDocument } from '../instruments/custom/verifyTool'

const nowIso = (): string => new Date().toISOString()
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T

/** Same rules as packStore.saveCustomInstrument: the store owns history; a change of document pushes the old version. */
export function saveCustomInto(p: Pack, inst: CustomInstrument, note?: string): void {
  const next = clone(inst)
  const i = p.customInstruments.findIndex((c) => c.id === next.id)
  if (i >= 0) {
    const prev = p.customInstruments[i]
    const changed = prev.html !== next.html || prev.configGuide !== next.configGuide || JSON.stringify(prev.exampleConfigs) !== JSON.stringify(next.exampleConfigs) || prev.grading !== next.grading
    const hist = changed ? capHistory([versionOf(prev, note), ...(prev.history ?? [])]) : (prev.history ?? [])
    delete next.history
    if (hist.length) next.history = hist
    p.customInstruments[i] = next
  } else {
    delete next.history
    p.customInstruments.push(next)
  }
}

export function revertCustomIn(p: Pack, id: string): void {
  const i = p.customInstruments.findIndex((c) => c.id === id)
  if (i < 0) throw new Error(`Custom instrument not found: ${id}`)
  const cur = p.customInstruments[i]
  const [prev, ...rest] = cur.history ?? []
  if (!prev) throw new Error('This tool has no previous version to go back to.')
  const next: CustomInstrument = { id: cur.id, title: prev.title, description: prev.description, html: prev.html, grading: prev.grading, origin: cur.origin, ...(cur.spec ? { spec: cur.spec } : {}) }
  if (prev.configGuide) next.configGuide = prev.configGuide
  if (prev.exampleConfigs) next.exampleConfigs = prev.exampleConfigs
  if (prev.verified) next.verified = prev.verified
  if (rest.length) next.history = rest
  p.customInstruments[i] = next
}

export function deleteCustomFrom(p: Pack, id: string, deleteItems: boolean): void {
  const users = p.items.filter((it) => it.type === 'instrument' && it.instrument === id)
  if (users.length && !deleteItems) throw new Error(`Cannot delete this tool: ${users.length} item${users.length === 1 ? '' : 's'} use it ("${users[0].title}"). Delete or change those items first.`)
  if (users.length) p.items = p.items.filter((it) => !(it.type === 'instrument' && it.instrument === id))
  p.customInstruments = p.customInstruments.filter((c) => c.id !== id)
  p.manifest.instruments = p.manifest.instruments.filter((u) => u.id !== id)
}

// ───────── scripted engine ─────────

type Marker = 'scan-fail' | 'live-fail' | 'always-fail' | ''
export const markerOf = (text: string): Marker => (/\[fake:(scan-fail|live-fail|always-fail)\]/.exec(text)?.[1] as Marker | undefined) ?? ''

function reference(grading: CustomInstrument['grading']): (typeof REFERENCE_TOOLS)[string] {
  return grading === 'judged' ? REFERENCE_TOOLS.sort : grading === 'self' ? REFERENCE_TOOLS.ratio : REFERENCE_TOOLS.fretboard
}

/** What the scripted engine writes for a new tool, optionally broken the way a marker asks. */
export function writeMockTool(id: CustomInstrument['id'], title: string, spec: string, grading: CustomInstrument['grading'], marker: Marker, repaired: boolean): CustomInstrument {
  const ref = reference(grading)
  let html = ref.html
  if (marker === 'always-fail' || (!repaired && marker === 'scan-fail')) html = html.replace('</body>', '<script>fetch("http://example.invalid/x")</script></body>')
  else if (!repaired && marker === 'live-fail') html = html.replace('</body>', '<script>throw new Error("boom: the tool crashes while starting")</script></body>')
  return { id, title: title || ref.title, description: `Preview stand-in. ${ref.description} (The app's AI engine writes the real tool from your description.)`, html, grading, origin: 'generated', spec: spec.slice(0, 2000), configGuide: ref.configGuide, exampleConfigs: clone(ref.exampleConfigs ?? []) }
}

export function amendMockTool(cur: CustomInstrument, note: string, marker: Marker, repaired: boolean): CustomInstrument {
  const bad = marker === 'always-fail' || (!repaired && marker === 'scan-fail') ? '<script>fetch("http://example.invalid/x")</script>' : !repaired && marker === 'live-fail' ? '<script>throw new Error("boom")</script>' : ''
  const html = cur.html.replace('</body>', `<!-- amended: ${note.replace(/\[fake:[a-z-]+\]/g, '').replace(/-->/g, '').slice(0, 80)} -->${bad}</body>`)
  return { ...cur, html, origin: 'generated', history: undefined, verified: undefined }
}

/** The real live check in the browser; unavailable outside one (tests). */
export async function liveCheck(inst: CustomInstrument, extraConfigs: unknown[] = []): Promise<{ available: boolean; ok: boolean; failures: string[]; notes: string[] }> {
  if (typeof document === 'undefined' || typeof document.body === 'undefined') return { available: false, ok: true, failures: [], notes: ['no browser window'] }
  try {
    const r = await verifyToolDocument({ html: inst.html, configs: [...(inst.exampleConfigs ?? []), ...extraConfigs].slice(0, 8), grading: inst.grading })
    return { available: true, ok: r.ok, failures: r.failures, notes: r.notes }
  } catch (e) {
    return { available: false, ok: true, failures: [], notes: [e instanceof Error ? e.message : String(e)] }
  }
}

export const verifiedNow = (notes: string[]): NonNullable<CustomInstrument['verified']> => ({ at: nowIso(), ok: true, notes: notes.slice(0, 8) })
