// Images for the AI engines, the sealed-frame message validation, and the sealed-frame bootstrap document.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FRAME_HEIGHT_MAX, FRAME_HEIGHT_MIN, SEALED_FRAME_CSP, SEALED_FRAME_SANDBOX, CUSTOM_STATE_MAX_BYTES, parseFrameMessage } from '../src/shared/instruments'
import { resultFromStreamJson, streamJsonUserMessage } from '../src/main/engine/agentCli'
import { imageContent } from '../src/main/engine/apiAnthropic'
import { ollamaEngine } from '../src/main/engine/ollama'
import { completeWithImages, supportsImages } from '../src/main/engine/registry'
import { getLlm, setLlmForTests } from '../src/main/study/llm'

const root = join(__dirname, '..')
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  setLlmForTests(null)
})

describe('claude CLI image input (stream-json)', () => {
  it('builds one SDK user message with base64 image blocks before the text', () => {
    const line = streamJsonUserMessage('Describe it', [{ mediaType: 'image/png', base64: 'AAAA' }, { mediaType: 'image/jpeg', base64: 'BBBB' }])
    expect(line.endsWith('\n')).toBe(true)
    const msg = JSON.parse(line)
    expect(msg.type).toBe('user')
    expect(msg.message.role).toBe('user')
    expect(msg.message.content).toEqual([
      { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'AAAA' } },
      { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: 'BBBB' } },
      { type: 'text', text: 'Describe it' }
    ])
  })

  it('reads the final result out of stream-json output', () => {
    const out = ['{"type":"system","subtype":"init"}', 'not json', '{"type":"assistant","message":{}}', '{"type":"result","subtype":"success","is_error":false,"result":" Red \\n"}'].join('\n')
    expect(resultFromStreamJson(out)).toBe('Red')
    expect(() => resultFromStreamJson('{"type":"result","is_error":true,"result":"Credit balance is too low"}')).toThrow(/Credit balance/)
    expect(() => resultFromStreamJson('{"type":"assistant"}')).toThrow(/no result/)
  })
})

describe('Anthropic API images', () => {
  it('puts image blocks first, then the text', () => {
    expect(imageContent('Q', [{ mediaType: 'image/webp', base64: 'CCCC' }])).toEqual([
      { type: 'image', source: { type: 'base64', media_type: 'image/webp', data: 'CCCC' } },
      { type: 'text', text: 'Q' }
    ])
  })
})

describe('Ollama images', () => {
  const stubShow = (body: unknown, ok = true): void => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok, json: async () => body })))
  }
  it('supports images only when the model reports vision (or its name says so)', async () => {
    stubShow({ capabilities: ['completion', 'vision'] })
    expect(await ollamaEngine.supportsImages!()).toBe(true)
    stubShow({ capabilities: ['completion'] })
    expect(await ollamaEngine.supportsImages!()).toBe(false)
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('down') }))
    expect(await ollamaEngine.supportsImages!()).toBe(false) // default model name is not a vision model
  })
  it('refuses images for a text-only model without calling chat', async () => {
    const f = vi.fn(async () => ({ ok: true, json: async () => ({ capabilities: ['completion'] }) }))
    vi.stubGlobal('fetch', f)
    await expect(ollamaEngine.completeWithImages!('s', 'u', [{ mediaType: 'image/png', base64: 'AA' }])).rejects.toThrow(/does not accept images/)
    expect(f).toHaveBeenCalledTimes(1)
  })
})

describe('the Llm seam and the fake engine', () => {
  it('the fake engine supports images and answers', async () => {
    vi.stubEnv('STUDY_FAKE_LLM', '1')
    expect(await supportsImages()).toBe(true)
    expect(await completeWithImages('sys', 'user', [{ mediaType: 'image/png', base64: 'AA' }])).toContain('fake tutor')
    expect(await getLlm().supportsImages?.()).toBe(true)
  })
  it('an injected Llm without image support has no completeWithImages', () => {
    setLlmForTests({ available: async () => true, complete: async () => '' })
    expect(getLlm().completeWithImages).toBeUndefined()
  })
})

describe('the sealed frame protocol: message validation', () => {
  it('accepts exactly the documented messages', () => {
    expect(parseFrameMessage({ t: 'boot' })).toEqual({ t: 'boot' })
    expect(parseFrameMessage({ t: 'ready' })).toEqual({ t: 'ready' })
    expect(parseFrameMessage({ t: 'resize', height: 300.4 })).toEqual({ t: 'resize', height: 300 })
    expect(parseFrameMessage({ t: 'state', state: { a: [1, 2] } })).toEqual({ t: 'state', state: { a: [1, 2] } })
    expect(parseFrameMessage({ t: 'submit', submission: { x: 1 }, score: 0.5, summary: 'ok' })).toEqual({ t: 'submit', submission: { x: 1 }, score: 0.5, summary: 'ok' })
    expect(parseFrameMessage({ t: 'submit', submission: null, summary: '' })).toEqual({ t: 'submit', submission: null, summary: '' })
  })

  it('clamps the height to 120..1200', () => {
    expect(parseFrameMessage({ t: 'resize', height: 5 })).toEqual({ t: 'resize', height: FRAME_HEIGHT_MIN })
    expect(parseFrameMessage({ t: 'resize', height: 99999 })).toEqual({ t: 'resize', height: FRAME_HEIGHT_MAX })
    expect(parseFrameMessage({ t: 'resize', height: 'tall' })).toBeNull()
    expect(parseFrameMessage({ t: 'resize', height: NaN })).toBeNull()
    expect(parseFrameMessage({ t: 'resize', height: Infinity })).toBeNull()
  })

  it('caps state at 50 KB and rejects non-JSON values', () => {
    expect(parseFrameMessage({ t: 'state', state: 'x'.repeat(CUSTOM_STATE_MAX_BYTES - 2) })).not.toBeNull()
    expect(parseFrameMessage({ t: 'state', state: 'x'.repeat(CUSTOM_STATE_MAX_BYTES) })).toBeNull()
    expect(parseFrameMessage({ t: 'state', state: () => 1 })).toBeNull()
    expect(parseFrameMessage({ t: 'state' })).toBeNull()
    const cyc: Record<string, unknown> = {}
    cyc.self = cyc
    expect(parseFrameMessage({ t: 'state', state: cyc })).toBeNull()
  })

  it('rejects malformed submits and anything unknown, extra, or not a plain object', () => {
    expect(parseFrameMessage({ t: 'submit', submission: 1 })).toBeNull() // no summary
    expect(parseFrameMessage({ t: 'submit', submission: 1, summary: 5 })).toBeNull()
    expect(parseFrameMessage({ t: 'submit', submission: 1, summary: '', score: 2 })).toBeNull()
    expect(parseFrameMessage({ t: 'submit', submission: 1, summary: '', score: -0.1 })).toBeNull()
    expect(parseFrameMessage({ t: 'submit', submission: 1, summary: '', score: '1' })).toBeNull()
    expect(parseFrameMessage({ t: 'submit', submission: 1, summary: 'x'.repeat(20_001) })).toBeNull()
    expect(parseFrameMessage({ t: 'ready', extra: 1 })).toBeNull()
    expect(parseFrameMessage({ t: 'submit', submission: 1, summary: '', score: 1, __proto__: { x: 1 }, admin: true })).toBeNull()
    for (const bad of [null, undefined, 5, 'ready', [], [{ t: 'ready' }], { t: 'nope' }, { t: 7 }, {}, { type: 'ready' }]) expect(parseFrameMessage(bad)).toBeNull()
  })
})

describe('sandbox-frame.html', () => {
  const html = readFileSync(join(root, 'src/renderer/public/sandbox-frame.html'), 'utf8')
  it('carries exactly the CSP of the specification, in the meta tag and in the re-written document', () => {
    const metas = [...html.matchAll(/<meta http-equiv="Content-Security-Policy" content="([^"]+)" \/>/g)].map((m) => m[1])
    expect(metas).toEqual([SEALED_FRAME_CSP])
    expect(html).toContain(`var CSP = "${SEALED_FRAME_CSP}"`)
  })
  it('only accepts the document from its parent and never loads anything itself', () => {
    expect(html).toContain('e.source !== window.parent')
    expect(html).not.toMatch(/<script[^>]*\ssrc=|<link\b|fetch\(|XMLHttpRequest/)
  })
  it('uses a sandbox without same-origin, forms, popups or top navigation', () => {
    expect(SEALED_FRAME_SANDBOX).toBe('allow-scripts')
    const frame = readFileSync(join(root, 'src/renderer/src/instruments/custom/SealedFrame.tsx'), 'utf8')
    expect(frame).toContain('sandbox={SEALED_FRAME_SANDBOX}')
    expect(frame).not.toMatch(/allow-same-origin|allow-forms|allow-popups|allow-top-navigation/)
    expect(frame).not.toContain('srcDoc') // a srcdoc would inherit the app CSP and could not run the tool's script
  })
  it('the app CSP does not need loosening for the frame (script-src stays self)', () => {
    const index = readFileSync(join(root, 'src/renderer/index.html'), 'utf8')
    expect(index).toContain("script-src 'self'")
    expect(index).toMatch(/script-src 'self';/)
  })
})

// Optional, needs a signed-in Claude Code CLI: CLAUDE_LIVE_IMAGES=1 npx vitest run test/instruments-engine.test.ts
describe.skipIf(process.env.CLAUDE_LIVE_IMAGES !== '1')('live: Claude Code CLI sees an image', () => {
  it('describes a red square', async () => {
    const { agentCliEngine } = await import('../src/main/engine/agentCli')
    const red = 'iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAIAAAD8GO2jAAAAKElEQVR4nO3NsQ0AAAzCMP5/un0CNkuZ41wybXsHAAAAAAAAAAAAxR4yw/wuPL6QkAAAAABJRU5ErkJggg=='
    const out = await agentCliEngine.completeWithImages!('', 'What single colour fills this image? One word.', [{ mediaType: 'image/png', base64: red }], 90_000)
    expect(out.toLowerCase()).toContain('red')
  }, 100_000)
})
