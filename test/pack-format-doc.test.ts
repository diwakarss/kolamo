// The minimal example in docs/PACK-FORMAT.md must really import.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { configureStudyPaths } from '../src/main/study/paths'
import { importPackText } from '../src/main/study/packStore'

let dir: string
beforeAll(() => { dir = mkdtempSync(join(tmpdir(), 'packdoc-')); configureStudyPaths({ dataDir: dir }) })
afterAll(() => rmSync(dir, { recursive: true, force: true }))

describe('docs/PACK-FORMAT.md', () => {
  it('the minimal pack imports without errors', () => {
    const md = readFileSync(join(__dirname, '../docs/PACK-FORMAT.md'), 'utf8')
    const blocks = [...md.matchAll(/```json\n([\s\S]*?)```/g)].map((m) => m[1])
    const r = importPackText(blocks[blocks.length - 1])
    expect(r.issues.filter((i) => i.severity === 'error')).toEqual([])
    expect(r.summary.counts).toMatchObject({ lessons: 1, items: 1 })
    expect(r.summary.manifest.origin).toBe('imported')
  })
})
