import { describe, it, expect, beforeEach } from 'vitest'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  configureStore, saveMssqlConfig, getMssqlConfig, saveApiKey, getApiKey,
  saveQuery, deleteQuery, savedQueries, markExercise, markLesson, getProgress
} from '../src/main/services/store'

let dir: string
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'ssg-store-'))
  configureStore({
    dir,
    crypto: { encrypt: (s) => `enc:${Buffer.from(s).toString('base64')}`, decrypt: (s) => Buffer.from(s.slice(4), 'base64').toString() }
  })
})

describe('store', () => {
  it('never persists the MSSQL password', () => {
    saveMssqlConfig({ server: 'localhost', database: 'SqlGuide', user: 'sa', password: 'hunter2' })
    expect(getMssqlConfig()).toEqual({ server: 'localhost', database: 'SqlGuide', user: 'sa' })
    expect(readFileSync(join(dir, 'settings.json'), 'utf8')).not.toContain('hunter2')
  })
  it('stores the API key encrypted and round-trips it', () => {
    saveApiKey('anthropic', ' sk-test ')
    expect(getApiKey('anthropic')).toBe('sk-test')
    expect(readFileSync(join(dir, 'settings.json'), 'utf8')).not.toContain('sk-test')
  })
  it('saves, updates and deletes queries', () => {
    const [a] = saveQuery({ name: 'a', sql: 'SELECT 1' })
    const after = saveQuery({ id: a.id, name: 'a2', sql: 'SELECT 2' })
    expect(after).toHaveLength(1)
    expect(after[0].name).toBe('a2')
    expect(deleteQuery(a.id)).toEqual([])
    expect(savedQueries()).toEqual([])
  })
  it('marks progress idempotently', () => {
    markExercise('e1'); markExercise('e1'); markLesson('l1')
    expect(getProgress()).toEqual({ completedExercises: ['e1'], lessonsRead: ['l1'] })
  })
})
