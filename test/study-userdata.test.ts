// The learner's real progress lives in the pre-pack-system userData folder. These tests protect that data.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EXERCISES } from '../src/main/corpus/exercises'
import { LESSONS } from '../src/main/corpus/lessons'
import { configureStore } from '../src/main/services/store'
import { configureStudyPaths } from '../src/main/study/paths'
import { handlers as api } from '../src/main/study/ipc'
import { pinnedUserDataPath, USER_DATA_FOLDER } from '../src/main/userData'

const pkg = JSON.parse(readFileSync(join(__dirname, '../package.json'), 'utf8')) as { name: string; productName?: string }

describe('userData location', () => {
  it('is pinned to the legacy folder name', () => {
    expect(USER_DATA_FOLDER).toBe('sql-server-guide')
    expect(pinnedUserDataPath('/home/u/.config').replace(/\\/g, '/')).toBe('/home/u/.config/sql-server-guide')
    expect(pinnedUserDataPath('C:/Users/u/AppData/Roaming').replace(/\\/g, '/')).toBe('C:/Users/u/AppData/Roaming/sql-server-guide')
  })
  it('package.json name still matches, and there is no productName that could move it', () => {
    expect(pkg.name).toBe('sql-server-guide')
    expect(pkg.productName).toBeUndefined()
  })
})

describe('legacy userData folder keeps working', () => {
  let dir: string
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'legacy-userdata-'))
    // Exactly what the old SQL-only app left behind.
    writeFileSync(join(dir, 'progress.json'), JSON.stringify({ completedExercises: [EXERCISES[0].id, EXERCISES[1].id, 'removed-exercise'], lessonsRead: [LESSONS[0].id, LESSONS[1].id, 'removed-lesson'] }))
    writeFileSync(join(dir, 'settings.json'), JSON.stringify({ activeAi: 'claude-code', claudeBin: null, localModel: null, mssql: null, apiKeys: {} }))
    mkdirSync(join(dir, 'pgdata'))
    writeFileSync(join(dir, 'pgdata', 'PG_VERSION'), '16')
    configureStudyPaths({ dataDir: dir })
    configureStore({ dir })
  })
  afterAll(() => rmSync(dir, { recursive: true, force: true }))

  it('imports completed exercises and read lessons into the sql-server pack and leaves the old files alone', async () => {
    const list = await api.listPacks()
    const sql = list.find((p) => p.manifest.id === 'sql-server')!
    expect(sql.progress.itemsSeen).toBe(2)
    expect(sql.progress.lessonsRead).toBe(2)
    const prog = await api.getProgress('sql-server')
    expect(Object.keys(prog.items).sort()).toEqual([EXERCISES[0].id, EXERCISES[1].id].sort())
    expect(prog.items[EXERCISES[0].id]).toMatchObject({ attempts: 1, bestScore: 1 })
    expect(prog.lessonsRead).toEqual([LESSONS[0].id, LESSONS[1].id])
    // legacy files untouched; AI settings (engine choice) survive; new data sits beside them
    expect(JSON.parse(readFileSync(join(dir, 'progress.json'), 'utf8')).completedExercises).toHaveLength(3)
    expect(existsSync(join(dir, 'pgdata', 'PG_VERSION'))).toBe(true)
    const settings = JSON.parse(readFileSync(join(dir, 'settings.json'), 'utf8'))
    expect(settings.activeAi).toBe('claude-code')
    // saving new-style settings keeps the old keys
    await api.saveSettings({ onboarded: true })
    const after = JSON.parse(readFileSync(join(dir, 'settings.json'), 'utf8'))
    expect(after.activeAi).toBe('claude-code')
    expect(after.study.onboarded).toBe(true)
  })
})
