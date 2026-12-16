import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { StudioJob, StudioStep } from '../src/shared/pack'
import { onJobEmitted } from '../src/main/study/events'
import { cancelJob, enqueue, listJobs, resetJobsForTests, waitForJob } from '../src/main/studio/jobs'

const steps = (...keys: string[]): StudioStep[] => keys.map((k) => ({ key: k, label: k, state: 'pending' }))
const gate = (): { promise: Promise<void>; open: () => void } => {
  let open!: () => void
  const promise = new Promise<void>((r) => (open = r))
  return { promise, open }
}
const tick = (ms = 5): Promise<void> => new Promise((r) => setTimeout(r, ms))

let events: StudioJob[]
let off: () => void
beforeEach(() => {
  resetJobsForTests()
  events = []
  off = onJobEmitted((j) => events.push(j))
})
afterEach(() => off())

describe('job queue', () => {
  it('returns a queued snapshot, runs FIFO one at a time, emits on every change', async () => {
    const order: string[] = []
    let concurrent = 0
    let maxConcurrent = 0
    const body = (name: string) => async (): Promise<void> => {
      concurrent++
      maxConcurrent = Math.max(maxConcurrent, concurrent)
      order.push(`start ${name}`)
      await tick()
      order.push(`end ${name}`)
      concurrent--
    }
    const a = enqueue('outline', 'A', null, steps('s'), body('A'))
    const b = enqueue('generate', 'B', 'p', steps('s'), body('B'))
    const c = enqueue('extend', 'C', 'p', [], body('C'))
    expect([a.state, b.state, c.state]).toEqual(['queued', 'queued', 'queued'])
    await Promise.all([a, b, c].map((j) => waitForJob(j.id)))
    expect(order).toEqual(['start A', 'end A', 'start B', 'end B', 'start C', 'end C'])
    expect(maxConcurrent).toBe(1)
    const states = events.filter((e) => e.id === a.id).map((e) => e.state)
    expect(states[0]).toBe('queued')
    expect(states).toContain('running')
    expect(states.at(-1)).toBe('done')
    // listJobs newest first
    expect((await listJobs()).map((j) => j.title)).toEqual(['C', 'B', 'A'])
    // snapshots are copies
    const [first] = await listJobs()
    first.title = 'mutated'
    expect((await listJobs())[0].title).toBe('C')
  })

  it('derives progress from steps, honours explicit progress, and finishes at 1', async () => {
    const g = gate()
    const seen: number[] = []
    const j = enqueue('generate', 'P', null, steps('a', 'b', 'c', 'd'), async (ctx) => {
      ctx.step('a', 'done')
      ctx.step('b', 'failed', 'oops')
      seen.push(ctx.job.progress)
      ctx.progress(0.9)
      seen.push(ctx.job.progress)
      ctx.step('c', 'done')
      seen.push(ctx.job.progress)
      await g.promise
    })
    await tick(20)
    expect(seen).toEqual([0.5, 0.9, 0.9])
    const running = (await listJobs())[0]
    expect(running.state).toBe('running')
    expect(running.steps.find((s) => s.key === 'b')).toMatchObject({ state: 'failed', detail: 'oops' })
    g.open()
    const done = await waitForJob(j.id)
    expect(done).toMatchObject({ state: 'done', progress: 1 })
    expect(done.endedAt).toBeTruthy()
  })

  it('creates unknown steps on the fly, sets pack id and outline', async () => {
    const j = enqueue('outline', 'X', null, [], async (ctx) => {
      ctx.step('dyn', 'running', 'hi')
      ctx.setPackId('pk')
      ctx.setOutline({ title: 't', subtitle: '', description: '', icon: '', accent: '', modules: [] })
    })
    const done = await waitForJob(j.id)
    expect(done.steps).toEqual([{ key: 'dyn', label: 'dyn', state: 'running', detail: 'hi' }])
    expect(done.packId).toBe('pk')
    expect(done.outline?.title).toBe('t')
  })

  it('a failing job is captured and does not stop the next one', async () => {
    const bad = enqueue('generate', 'bad', null, steps('s'), async () => {
      throw new Error('kaboom')
    })
    const good = enqueue('generate', 'good', null, steps('s'), async (ctx) => ctx.step('s', 'done'))
    expect(await waitForJob(bad.id)).toMatchObject({ state: 'failed', error: 'kaboom' })
    expect(await waitForJob(good.id)).toMatchObject({ state: 'done' })
  })

  it('cancelling a queued job is immediate and it never runs', async () => {
    const g = gate()
    let ran = false
    const first = enqueue('generate', '1', null, steps('s'), async () => g.promise)
    const second = enqueue('generate', '2', null, steps('s'), async () => {
      ran = true
    })
    await tick()
    const list = await cancelJob(second.id)
    expect(list.find((j) => j.id === second.id)).toMatchObject({ state: 'cancelled' })
    expect(list.find((j) => j.id === second.id)?.endedAt).toBeTruthy()
    g.open()
    await waitForJob(first.id)
    await tick(20)
    expect(ran).toBe(false)
  })

  it('cancelling a running job sets the flag; the job ends cancelled when the body returns or throws', async () => {
    const g = gate()
    const flags: boolean[] = []
    const j = enqueue('generate', 'r', null, steps('s'), async (ctx) => {
      flags.push(ctx.cancelled())
      await g.promise
      flags.push(ctx.cancelled())
    })
    await tick()
    await cancelJob(j.id)
    expect((await listJobs())[0].state).toBe('running')
    g.open()
    expect((await waitForJob(j.id)).state).toBe('cancelled')
    expect(flags).toEqual([false, true])

    const g2 = gate()
    const k = enqueue('generate', 'r2', null, steps('s'), async () => {
      await g2.promise
      throw new Error('stopped')
    })
    await tick()
    await cancelJob(k.id)
    g2.open()
    expect(await waitForJob(k.id)).toMatchObject({ state: 'cancelled' })
  })

  it('cancelling an unknown or finished job is harmless', async () => {
    const j = enqueue('generate', 'f', null, [], async () => undefined)
    await waitForJob(j.id)
    const list = await cancelJob(j.id)
    expect(list[0].state).toBe('done')
    expect(await cancelJob('nope')).toHaveLength(1)
  })
})
