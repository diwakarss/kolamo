// OWNER: AI. HTTP GET (15 s, 2 MB cap), strip HTML, keep title and up to 20,000 chars.
import type { FetchedSource } from '../../shared/pack'

export const FETCH_TIMEOUT_MS = 15_000
export const MAX_BYTES = 2 * 1024 * 1024
export const MAX_TEXT_CHARS = 20_000
const MAX_REDIRECTS = 5

export interface FetchedText extends FetchedSource {
  /** Page text, at most MAX_TEXT_CHARS. Empty when the fetch failed. */
  text: string
}

// ───────────────────────── URL guards ─────────────────────────

export function isPrivateHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '')
  if (!h) return true
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal') || h.endsWith('.lan') || h.endsWith('.home.arpa')) return true
  if (!h.includes('.') && !h.includes(':')) return true // single-label intranet names
  // IPv4 (also catches decimal-looking parts)
  const v4 = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/)
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])]
    return (
      a === 0 || a === 10 || a === 127 || a >= 224 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127)
    )
  }
  if (/^\d+$/.test(h) || /^0x[0-9a-f]+$/.test(h)) return true // numeric host forms
  if (h.includes(':')) {
    const mapped = h.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/)
    if (mapped) return isPrivateHost(mapped[1])
    const hex = h.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/)
    if (hex) {
      const hi = parseInt(hex[1], 16)
      const lo = parseInt(hex[2], 16)
      return isPrivateHost(`${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`)
    }
    if (h === '::' || h === '::1') return true
    if (/^f[cd][0-9a-f]{2}:/.test(h) || /^fe[89ab][0-9a-f]:/.test(h)) return true
    return false
  }
  return false
}

/** Parses and vets a URL for fetching. Throws a readable Error when it must not be fetched. */
export function checkUrl(raw: string): URL {
  let u: URL
  try {
    u = new URL(String(raw).trim())
  } catch {
    throw new Error('Not a valid URL')
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error('Only http and https URLs can be fetched')
  if (u.username || u.password) throw new Error('URLs with credentials are not allowed')
  if (isPrivateHost(u.hostname)) throw new Error('Private, local and loopback addresses are not allowed')
  return u
}

function textualType(ct: string | null): boolean {
  if (!ct) return true
  const t = ct.split(';')[0].trim().toLowerCase()
  return t.startsWith('text/') || t === 'application/xhtml+xml' || t === 'application/xml' || t === 'application/json' || t.endsWith('+xml') || t.endsWith('+json')
}

// ───────────────────────── HTML → text ─────────────────────────

const ENTITIES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '-', mdash: '-', hellip: '...', rsquo: "'", lsquo: "'",
  ldquo: '"', rdquo: '"', copy: '(c)', reg: '(R)', trade: '(TM)', laquo: '<<', raquo: '>>', middot: '.', bull: '*'
}

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === '#') {
      const code = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)
      if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff) return ''
      try {
        return String.fromCodePoint(code)
      } catch {
        return ''
      }
    }
    return ENTITIES[e.toLowerCase()] ?? m
  })
}

/** Removes every <tag ...>...</tag> element including nested same-name elements. */
function stripElement(html: string, tag: string): string {
  const open = new RegExp(`<${tag}(?=[\\s>/])`, 'ig')
  const token = new RegExp(`<(/?)${tag}(?=[\\s>/])[^>]*>`, 'ig')
  let out = ''
  let pos = 0
  let m: RegExpExecArray | null
  open.lastIndex = 0
  while ((m = open.exec(html))) {
    const start = m.index
    token.lastIndex = start
    let depth = 0
    let end = -1
    let t: RegExpExecArray | null
    while ((t = token.exec(html))) {
      if (t[1]) depth--
      else if (!t[0].endsWith('/>')) depth++
      if (depth <= 0) {
        end = token.lastIndex
        break
      }
    }
    out += html.slice(pos, start)
    pos = end === -1 ? html.length : end
    open.lastIndex = pos
    if (end === -1) break
  }
  return out + html.slice(pos)
}

export function htmlToText(html: string): { title: string; text: string } {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)
  const title = titleMatch ? decodeEntities(titleMatch[1]).replace(/\s+/g, ' ').trim() : ''
  let h = html.replace(/<!--[\s\S]*?-->/g, ' ')
  for (const tag of ['script', 'style', 'noscript', 'svg', 'template', 'iframe', 'nav', 'footer']) h = stripElement(h, tag)
  h = h.replace(/<head[\s\S]*?<\/head>/i, ' ')
  h = h
    .replace(/<pre(?:\s[^>]*)?>/gi, '\n\n```\n')
    .replace(/<\/pre>/gi, '\n```\n\n')
    .replace(/<h([1-6])[^>]*>/gi, (_m, n: string) => `\n\n${'#'.repeat(Math.min(Number(n), 4))} `)
    .replace(/<li(?:\s[^>]*)?>/gi, '\n- ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|section|article|header|main|aside|tr|table|ul|ol|h[1-6]|blockquote|dd|dt|dl|figure|form)>/gi, '\n\n')
    .replace(/<(p|div|section|article|main|aside|tr|table|ul|ol|blockquote|dl|figure)(?:\s[^>]*)?>/gi, '\n')
    .replace(/<\/t[dh]>/gi, ' | ')
    .replace(/<[^>]+>/g, '')
  h = decodeEntities(h)
  // collapse whitespace but keep paragraph breaks and code-fence line structure
  const lines = h.split('\n').map((l) => l.replace(/[ \t ]+/g, ' ').trim())
  const text = lines.join('\n').replace(/\n{3,}/g, '\n\n').trim()
  return { title, text }
}

// ───────────────────────── fetching ─────────────────────────

async function guardedFetch(url: URL, init: RequestInit & { method: 'GET' | 'HEAD' }): Promise<Response> {
  let current = url
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const ac = new AbortController()
    const timer = setTimeout(() => ac.abort(), FETCH_TIMEOUT_MS)
    let res: Response
    try {
      res = await fetch(current.toString(), {
        ...init,
        redirect: 'manual',
        signal: ac.signal,
        headers: { 'user-agent': 'Mozilla/5.0 (compatible; StudyPackFetcher/1.0)', accept: 'text/html,text/plain,application/xhtml+xml;q=0.9,*/*;q=0.1' }
      })
    } catch (e) {
      clearTimeout(timer)
      if (ac.signal.aborted) throw new Error(`Timed out after ${FETCH_TIMEOUT_MS / 1000} s`)
      throw new Error(e instanceof Error ? e.message : String(e))
    }
    clearTimeout(timer)
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
      current = checkUrl(new URL(res.headers.get('location') as string, current).toString())
      continue
    }
    return res
  }
  throw new Error('Too many redirects')
}

async function readCapped(res: Response): Promise<string> {
  const len = Number(res.headers.get('content-length') ?? 0)
  if (len > MAX_BYTES) throw new Error('Page is larger than 2 MB')
  if (!res.body) {
    const t = await res.text()
    if (t.length > MAX_BYTES) throw new Error('Page is larger than 2 MB')
    return t
  }
  const reader = res.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.byteLength
    if (total > MAX_BYTES) {
      void reader.cancel().catch(() => undefined)
      throw new Error('Page is larger than 2 MB')
    }
    chunks.push(value)
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(Buffer.concat(chunks))
}

export async function fetchOne(rawUrl: string): Promise<FetchedText> {
  const fail = (error: string): FetchedText => ({ url: rawUrl, ok: false, title: '', chars: 0, error, text: '' })
  let u: URL
  try {
    u = checkUrl(rawUrl)
  } catch (e) {
    return fail(e instanceof Error ? e.message : String(e))
  }
  try {
    const res = await guardedFetch(u, { method: 'GET' })
    if (!res.ok) return fail(`HTTP ${res.status}`)
    const ct = res.headers.get('content-type')
    if (!textualType(ct)) {
      void res.body?.cancel().catch(() => undefined)
      return fail(`Unsupported content type (${(ct ?? '').split(';')[0]})`)
    }
    const body = await readCapped(res)
    const isHtml = !ct || /html/i.test(ct) || /^\s*(<!doctype html|<html)/i.test(body)
    const parsed = isHtml ? htmlToText(body) : { title: '', text: body.replace(/\r\n/g, '\n').trim() }
    const text = parsed.text.slice(0, MAX_TEXT_CHARS)
    if (!text) return fail('The page had no readable text')
    return { url: rawUrl, ok: true, title: parsed.title || u.hostname, chars: text.length, text }
  } catch (e) {
    return fail(e instanceof Error ? e.message : String(e))
  }
}

/** Checks reachability only (HEAD, then GET fallback). Never throws. */
export async function checkReachable(rawUrl: string): Promise<boolean> {
  let u: URL
  try {
    u = checkUrl(rawUrl)
  } catch {
    return false
  }
  try {
    const head = await guardedFetch(u, { method: 'HEAD' })
    if (head.ok) return true
  } catch {
    /* fall through to GET */
  }
  try {
    const res = await guardedFetch(u, { method: 'GET' })
    void res.body?.cancel().catch(() => undefined)
    return res.ok
  } catch {
    return false
  }
}

function distinct(urls: string[]): string[] {
  return [...new Set(urls.map((u) => String(u).trim()).filter(Boolean))].slice(0, 20)
}

/** Fetch every URL (limited concurrency) and return the text for prompts. */
export async function fetchSourceTexts(urls: string[]): Promise<FetchedText[]> {
  const list = distinct(urls)
  const out: FetchedText[] = new Array(list.length)
  let next = 0
  const worker = async (): Promise<void> => {
    while (next < list.length) {
      const i = next++
      out[i] = await fetchOne(list[i])
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, list.length) }, worker))
  return out
}

/** StudyApi.fetchSources: metadata only. */
export async function fetchSources(urls: string[]): Promise<FetchedSource[]> {
  return (await fetchSourceTexts(urls)).map(({ text: _t, ...rest }) => rest)
}
