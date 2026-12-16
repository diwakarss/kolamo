// OWNER: AI. Lenient JSON extraction for model output.

const OPEN_SMART = new Set(['“', '„', '‟'])
const CLOSE_SMART = new Set(['”'])

/** Re-emits one JSON value starting at `start`, repairing trailing commas, smart-quoted strings and raw newlines in strings. Returns null when unbalanced. */
function sanitizeFrom(text: string, start: number): { out: string; end: number } | null {
  let out = ''
  let depth = 0
  let i = start
  while (i < text.length) {
    const ch = text[i]
    if (ch === '"' || OPEN_SMART.has(ch) || ch === '‘' && /[:,[{]\s*$/.test(out)) {
      // string literal; smart-quote strings end at a smart or straight closing quote
      const smart = ch !== '"'
      out += '"'
      i++
      while (i < text.length) {
        const c = text[i]
        if (c === '\\') {
          out += c + (text[i + 1] ?? '')
          i += 2
          continue
        }
        if (c === '"' || (smart && (CLOSE_SMART.has(c) || OPEN_SMART.has(c)))) break
        if (c === '\n') out += '\\n'
        else if (c === '\r') out += ''
        else if (c === '\t') out += '\\t'
        else out += c
        i++
      }
      if (i >= text.length) return null
      out += '"'
      i++
      continue
    }
    if (ch === '{' || ch === '[') depth++
    if (ch === '}' || ch === ']') {
      // drop a trailing comma before the closer
      out = out.replace(/,\s*$/, '')
      depth--
      out += ch
      i++
      if (depth === 0) return { out, end: i }
      continue
    }
    out += ch
    i++
  }
  return null
}

function fenceBodies(text: string): string[] {
  const bodies: string[] = []
  const re = /```[a-zA-Z0-9_-]*[ \t]*\r?\n([\s\S]*?)```/g
  let m: RegExpExecArray | null
  while ((m = re.exec(text))) bodies.push(m[1])
  // an unterminated opening fence (truncated output)
  const open = text.match(/```[a-zA-Z0-9_-]*[ \t]*\r?\n([\s\S]*)$/)
  if (open && !bodies.length) bodies.push(open[1])
  return bodies
}

function tryParse(text: string, errors: string[]): unknown | undefined {
  // The largest parsable value wins, so a stray "[1]" in the prose does not hide the real payload.
  let best: { value: unknown; len: number } | undefined
  for (let s = 0; s < text.length; s++) {
    const ch = text[s]
    if (ch !== '{' && ch !== '[') continue
    const res = sanitizeFrom(text, s)
    if (res === null) {
      errors.push(`unbalanced JSON starting at offset ${s}`)
      if (errors.length > 3) break
      continue
    }
    try {
      const value = JSON.parse(res.out)
      if (!best || res.out.length > best.len) best = { value, len: res.out.length }
      s = res.end - 1
    } catch (e) {
      errors.push(e instanceof Error ? e.message : String(e))
    }
  }
  return best?.value
}

/** Finds and parses the outermost JSON object or array in model output (code fences and prose are ignored). Throws a readable error. */
export function extractJson<T = unknown>(text: string): T {
  const src = String(text ?? '')
  if (!src.trim()) throw new Error('The model returned an empty response.')
  const errors: string[] = []
  const candidates = [...fenceBodies(src), src]
  for (const c of candidates) {
    const v = tryParse(c, errors)
    if (v !== undefined) return v as T
  }
  const hasBrace = /[{[]/.test(src)
  throw new Error(
    hasBrace
      ? `Could not parse JSON from the model output (${errors[0] ?? 'malformed'}). The reply may have been cut off.`
      : 'The model reply contained no JSON.'
  )
}
