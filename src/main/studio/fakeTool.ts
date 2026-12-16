// TESTING ONLY (STUDY_FAKE_LLM=1 and the unit tests). Scripted replies for the custom-tool prompts, built from the three
// hand-written reference tools, so the whole flow (generate -> scan fail -> repair -> live check -> items; amend; fallback on
// double failure) runs without an AI engine. Markers in the learner's brief or note steer it:
//   [fake:scan-fail]    the FIRST reply uses fetch(), the repair is good
//   [fake:live-fail]    the FIRST reply throws while starting (only the live check can see it), the repair is good
//   [fake:always-fail]  every reply uses fetch(): the tool cannot be made (fallback)
import { REFERENCE_TOOLS } from '../../shared/referenceTools'
import { HTML_OPEN, META_OPEN, REPLY_END } from './toolPrompts'

export const isToolPrompt = (user: string): boolean => user.includes('Write ONE interactive tool for a study pack') || user.includes('Change an existing interactive tool for a study pack')

function pick(user: string): (typeof REFERENCE_TOOLS)[string] {
  const g = /GRADING MODE(?: \(unchanged\))?: (computed|judged|self)/.exec(user)?.[1]
  return g === 'judged' ? REFERENCE_TOOLS.sort : g === 'self' ? REFERENCE_TOOLS.ratio : REFERENCE_TOOLS.fretboard
}

const BAD_SCAN = '<script>fetch("http://example.invalid/steal")</script>'
const BAD_LIVE = '<script>throw new Error("boom: the tool crashes while starting")</script>'

function withBad(html: string, bad: string): string {
  return html.replace('</body>', `${bad}</body>`)
}

function format(meta: Record<string, unknown>, html: string): string {
  return `${META_OPEN}\n${JSON.stringify(meta)}\n${HTML_OPEN}\n${html}\n${REPLY_END}`
}

export function fakeToolReply(user: string): string {
  const repair = user.includes('REPAIR REQUEST. Your previous tool was rejected.')
  const always = user.includes('[fake:always-fail]')
  const scanFail = user.includes('[fake:scan-fail]')
  const liveFail = user.includes('[fake:live-fail]')
  const amend = user.includes('Change an existing interactive tool')
  const bad = always ? BAD_SCAN : !repair && scanFail ? BAD_SCAN : !repair && liveFail ? BAD_LIVE : ''

  if (amend) {
    const src = /THE CURRENT SOURCE[^\n]*\n===HTML===\n([\s\S]*?)\n===END===/.exec(user)?.[1] ?? ''
    const note = /<<<LEARNER NOTE\n([\s\S]*?)\nLEARNER NOTE END>>>/.exec(user)?.[1]?.replace(/\[fake:[a-z-]+\]/g, '').trim().slice(0, 80) ?? ''
    const guide = /THE CURRENT CONFIG CONTRACT[^:]*: ([^\n]*)\n/.exec(user)?.[1] ?? ''
    let examples: unknown[] = []
    try { examples = JSON.parse(/Current exampleConfigs: ([^\n]*)/.exec(user)?.[1] ?? '[]') as unknown[] } catch { /* keep [] */ }
    const title = /^TOOL: (.+?)\. /m.exec(user)?.[1] ?? 'Tool'
    const amended = src.replace('</body>', `<!-- amended: ${note.replace(/-->/g, '')} -->${bad}</body>`)
    return format({ title, description: 'Amended by the fake engine.', configGuide: guide, exampleConfigs: examples }, amended)
  }
  const ref = pick(user)
  const html = bad ? withBad(ref.html, bad) : ref.html
  return format({ title: ref.title, description: ref.description, configGuide: ref.configGuide ?? '', exampleConfigs: ref.exampleConfigs ?? [] }, html)
}

/** Example configs printed in an item prompt's guide, in order. */
export function exampleConfigsOf(user: string): Record<string, unknown>[] {
  const line = /EXAMPLE CONFIGS[^\n]*?:\s(\{[^\n]*)/.exec(user)?.[1] ?? ''
  const out: Record<string, unknown>[] = []
  let depth = 0
  let start = -1
  let inStr = false
  for (let i = 0; i < line.length; i++) {
    const c = line[i]
    if (inStr) {
      if (c === '\\') i++
      else if (c === '"') inStr = false
      continue
    }
    if (c === '"') inStr = true
    else if (c === '{') { if (depth++ === 0) start = i }
    else if (c === '}' && --depth === 0 && start >= 0) {
      try { out.push(JSON.parse(line.slice(start, i + 1)) as Record<string, unknown>) } catch { /* skip */ }
      start = -1
    }
  }
  return out
}

/** The `config` (and rubric for judged tools) of the n-th fake item of a custom tool. */
export function fakeCustomItem(user: string, n: number): { config: unknown; rubric?: { point: string; weight: number }[]; modelAnswerMd?: string } {
  const ex = exampleConfigsOf(user)
  const config = ex.length ? ex[n % ex.length] : {}
  return user.includes('"rubric":[{') ? { config, rubric: [{ point: 'Follows the task', weight: 2 }, { point: 'Explains the choices', weight: 1 }], modelAnswerMd: 'A sensible arrangement.' } : { config }
}
