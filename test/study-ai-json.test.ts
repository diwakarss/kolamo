import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { extractJson } from '../src/main/studio/json'
import { checkUrl, fetchOne, fetchSources, fetchSourceTexts, htmlToText, isPrivateHost } from '../src/main/studio/fetchSources'

const fx = (n: string): string => readFileSync(join(__dirname, 'fixtures/ai', n), 'utf8')

describe('extractJson', () => {
  it('parses plain JSON', () => {
    expect(extractJson('{"a":1}')).toEqual({ a: 1 })
    expect(extractJson('[1,2]')).toEqual([1, 2])
  })
  it('strips code fences and surrounding prose, tolerates trailing commas and braces inside strings', () => {
    const v = extractJson<{ lessons: { title: string; bodyMd: string; keyPoints: string[] }[] }>(fx('messy-fenced.txt'))
    expect(v.lessons).toHaveLength(1)
    expect(v.lessons[0].bodyMd).toBe('Body with a } brace and a "quote"')
    expect(v.lessons[0].keyPoints).toEqual(['a', 'b'])
  })
  it('skips prose brackets that are not JSON and finds the array', () => {
    expect(extractJson(fx('messy-prose-array.txt'))).toEqual([
      { term: 'ls', meaningMd: 'list' },
      { term: 'cd', meaningMd: 'change dir' }
    ])
  })
  it('accepts smart-quoted keys and values outside strings', () => {
    expect(extractJson(fx('smart-quotes.txt'))).toEqual({ title: 'Smart quoted', n: 3, ok: true })
  })
  it('escapes raw newlines inside strings', () => {
    expect(extractJson('{"a":"line1\nline2"}')).toEqual({ a: 'line1\nline2' })
  })
  it('does not touch smart quotes inside straight-quoted strings', () => {
    expect(extractJson('{"a":"say “hi”"}')).toEqual({ a: 'say “hi”' })
  })
  it('throws readable errors', () => {
    expect(() => extractJson('')).toThrow(/empty/)
    expect(() => extractJson('no json here')).toThrow(/no JSON/)
    expect(() => extractJson('{"a": [1, 2')).toThrow(/cut off|parse/)
  })
})

describe('htmlToText', () => {
  it('drops script/style/nav/footer (including nested nav), decodes entities and collapses whitespace', () => {
    const { title, text } = htmlToText(fx('page.html'))
    expect(title).toBe('Indexing & Plans')
    expect(text).toContain('# Clustered indexes')
    expect(text).toContain("A clustered index <sorts> the table rows. It's unique per table.")
    expect(text).toContain('- First point')
    expect(text).toContain('SELECT *\nFROM t;')
    for (const bad of ['secret', 'alert', 'Home', 'inner nav', 'tail nav', 'Copyright', 'a comment', 'color:red']) expect(text).not.toContain(bad)
  })
})

describe('URL guards', () => {
  it.each(['http://localhost/x', 'http://127.0.0.1/', 'http://10.1.2.3/', 'http://192.168.0.5', 'http://172.20.0.1', 'http://169.254.169.254/latest', 'http://[::1]/', 'http://intranet/', 'http://x.local/', 'http://[fd00::1]/', 'http://2130706433/', 'http://[::ffff:127.0.0.1]/'])(
    'rejects %s',
    (u) => expect(() => checkUrl(u)).toThrow()
  )
  it.each(['ftp://example.com/x', 'file:///etc/passwd', 'javascript:alert(1)', 'not a url'])('rejects scheme/format %s', (u) => expect(() => checkUrl(u)).toThrow())
  it('accepts public http(s)', () => {
    expect(checkUrl('https://docs.example.com/a?b=1').hostname).toBe('docs.example.com')
    expect(isPrivateHost('172.32.0.1')).toBe(false)
  })
  it('rejects embedded credentials', () => expect(() => checkUrl('https://u:p@example.com/')).toThrow(/credentials/))
})

describe('fetchOne / fetchSources (mocked fetch)', () => {
  afterEach(() => vi.unstubAllGlobals())
  const html = (body: string, headers: Record<string, string> = { 'content-type': 'text/html; charset=utf-8' }, status = 200): Response =>
    new Response(body, { status, headers })

  it('fetches, converts and reports metadata', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => html(fx('page.html'))))
    const r = await fetchSources(['https://example.com/a'])
    expect(r).toEqual([{ url: 'https://example.com/a', ok: true, title: 'Indexing & Plans', chars: expect.any(Number) }])
    expect(r[0].chars).toBeGreaterThan(50)
    expect('text' in r[0]).toBe(false)
  })
  it('caps text at 20,000 chars', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => html('<p>' + 'word '.repeat(10000) + '</p>')))
    const [r] = await fetchSourceTexts(['https://example.com/big'])
    expect(r.text.length).toBe(20000)
  })
  it('never calls fetch for private hosts', async () => {
    const f = vi.fn()
    vi.stubGlobal('fetch', f)
    const r = await fetchOne('http://127.0.0.1:8080/admin')
    expect(r.ok).toBe(false)
    expect(r.error).toMatch(/Private/)
    expect(f).not.toHaveBeenCalled()
  })
  it('rejects non-text content, HTTP errors, oversize bodies', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => html('%PDF', { 'content-type': 'application/pdf' })))
    expect((await fetchOne('https://example.com/a.pdf')).error).toMatch(/content type/)
    vi.stubGlobal('fetch', vi.fn(async () => html('nope', { 'content-type': 'text/html' }, 404)))
    expect((await fetchOne('https://example.com/x')).error).toBe('HTTP 404')
    vi.stubGlobal('fetch', vi.fn(async () => html('x'.repeat(2 * 1024 * 1024 + 10), { 'content-type': 'text/plain' })))
    expect((await fetchOne('https://example.com/huge')).error).toMatch(/2 MB/)
  })
  it('follows redirects but re-checks every hop', async () => {
    const f = vi.fn(async (u: string) =>
      u === 'https://example.com/a'
        ? new Response(null, { status: 302, headers: { location: 'http://169.254.169.254/meta' } })
        : html('secret')
    )
    vi.stubGlobal('fetch', f)
    const r = await fetchOne('https://example.com/a')
    expect(r.ok).toBe(false)
    expect(f).toHaveBeenCalledTimes(1)
    const g = vi.fn(async (u: string) => (u.endsWith('/a') ? new Response(null, { status: 301, headers: { location: '/b' } }) : html('<p>hello world</p>')))
    vi.stubGlobal('fetch', g)
    expect((await fetchOne('https://example.com/a')).ok).toBe(true)
  })
  it('reports a network failure instead of throwing', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('ECONNRESET') }))
    const r = await fetchOne('https://example.com/a')
    expect(r).toMatchObject({ ok: false, error: 'ECONNRESET' })
  })
})
