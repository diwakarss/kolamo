import { useCallback, useRef, useState } from 'react'
import type { QueryResult } from '../../../shared/ipc'
import { errMsg } from './format'

export interface Runner {
  results: QueryResult[] | null
  busy: boolean
  /** IPC-level failure (not a SQL error). */
  failure: string | null
  /** First SQL error or IPC failure from the latest run. */
  lastError: string | undefined
  run: (sql: string) => Promise<{ error?: string }>
  clear: () => void
}

export function useRunner(): Runner {
  const [results, setResults] = useState<QueryResult[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const seq = useRef(0)

  const run = useCallback(async (sql: string): Promise<{ error?: string }> => {
    if (!sql.trim()) return {}
    const id = ++seq.current
    setBusy(true)
    setFailure(null)
    try {
      const r = await window.ssg.runQuery(sql)
      if (id === seq.current) setResults(r)
      return { error: r.find((x) => x.error)?.error }
    } catch (e) {
      const m = errMsg(e)
      if (id === seq.current) {
        setResults(null)
        setFailure(m)
      }
      return { error: m }
    } finally {
      if (id === seq.current) setBusy(false)
    }
  }, [])

  const clear = useCallback(() => {
    seq.current++
    setResults(null)
    setFailure(null)
    setBusy(false)
  }, [])

  const lastError = results?.find((r) => r.error)?.error ?? failure ?? undefined
  return { results, busy, failure, lastError, run, clear }
}
