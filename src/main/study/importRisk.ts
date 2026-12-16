// What to tell the learner before they import a pack that carries executable parts. Pure (no Electron), so it is tested
// and shared by the import dialog and the docs. See docs/SECURITY.md.
import type { Pack } from '../../shared/pack'

export interface ImportRisk {
  customTools: number
  codeItems: number
  /** One short message for the dialog title line. */
  message: string
  /** The plain-language detail shown under it. */
  detail: string
}

/** Null when the pack has neither custom tools nor code exercises (nothing in it runs code). */
export function importRisk(pack: Pick<Pack, 'items' | 'customInstruments'>): ImportRisk | null {
  const customTools = pack.customInstruments?.length ?? 0
  const codeItems = pack.items.filter((i) => i.type === 'instrument' && i.instrument === 'code').length
  if (!customTools && !codeItems) return null
  const parts: string[] = []
  if (customTools) parts.push(`${customTools} custom tool${customTools === 1 ? '' : 's'} (small programs written by the pack's author or an AI)`)
  if (codeItems) parts.push(`${codeItems} code exercise${codeItems === 1 ? '' : 's'}`)
  return {
    customTools,
    codeItems,
    message: `This pack contains ${parts.join(' and ')}.`,
    detail:
      'Both run on your computer inside a sandbox: custom tools in a sealed frame with no network, files or access to the app, and code exercises in a background worker that cannot reach the network or your files. ' +
      'A pack\'s code exercises run test code written by the pack\'s author, and a custom tool is a program you cannot read at a glance.\n\n' +
      'Import it only if you trust where it came from. You can read every tool\'s source in the app (open a tool, "View source") and remove any tool you do not want.'
  }
}
