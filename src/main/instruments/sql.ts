// The sql instrument is info-only: SQL exercises stay `type: 'sql'` items and are graded by the legacy sandbox path in
// grading.ts. It is registered so the catalog and the pack overview can describe it.
import { INSTRUMENT_INFO } from '../../shared/instruments'
import type { MainInstrument } from './registry'

export const sql: MainInstrument = {
  id: 'sql',
  info: INSTRUMENT_INFO.sql,
  promptGuide: '',
  validateConfig: (_config, where) => ({ ok: null, issues: [{ severity: 'error', where, message: 'SQL exercises are items of type "sql", not instrument items' }] }),
  grade: async () => {
    throw new Error('SQL exercises are graded as items of type "sql"')
  }
}
