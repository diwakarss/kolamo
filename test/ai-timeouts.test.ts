import { afterEach, describe, expect, it, vi } from 'vitest'
import { configureStore } from '../src/main/services/store'
import { agentCliEngine } from '../src/main/engine/agentCli'
import { complete } from '../src/main/engine/registry'
import { GENERATE_TIMEOUT_MS, GRADE_TIMEOUT_MS, getLlm } from '../src/main/study/llm'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

afterEach(() => vi.restoreAllMocks())

describe('AI call timeouts reach the engine', () => {
  it('registry.complete passes timeoutMs to the chosen engine', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'to-'))
    configureStore({ dir })
    vi.spyOn(agentCliEngine, 'health').mockResolvedValue({ available: true })
    const spy = vi.spyOn(agentCliEngine, 'complete').mockResolvedValue('ok')
    await complete('s', 'u', 600_000)
    expect(spy).toHaveBeenCalledWith('s', 'u', 600_000)
    rmSync(dir, { recursive: true, force: true })
  })
  it('the default Llm uses the 180 s grading budget unless told otherwise', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'to-'))
    configureStore({ dir })
    vi.spyOn(agentCliEngine, 'health').mockResolvedValue({ available: true })
    const spy = vi.spyOn(agentCliEngine, 'complete').mockResolvedValue('ok')
    await getLlm().complete('s', 'u')
    await getLlm().complete('s', 'u', GENERATE_TIMEOUT_MS)
    expect(spy.mock.calls.map((c) => c[2])).toEqual([GRADE_TIMEOUT_MS, GENERATE_TIMEOUT_MS])
    expect([GRADE_TIMEOUT_MS, GENERATE_TIMEOUT_MS]).toEqual([180_000, 600_000])
    rmSync(dir, { recursive: true, force: true })
  })
})
