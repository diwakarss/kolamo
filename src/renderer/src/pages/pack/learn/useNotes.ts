import { useCallback, useEffect, useRef, useState } from 'react'
import type { PrivateNotes } from '../../../../../shared/pack'
import { errMsg } from '../../../lib/format'

export type SaveState = 'idle' | 'dirty' | 'saving' | 'saved' | 'error'

/** Loads the private notes of a pack and autosaves edits (debounced). Flushes pending edits when the screen closes. */
export function useNotes(packId: string): {
  doc: PrivateNotes | null
  loading: boolean
  error: string | null
  save: SaveState
  saveError: string | null
  reload: () => void
  update: (patch: Partial<Pick<PrivateNotes, 'notesMd' | 'stories'>>) => void
  flush: () => void
} {
  const [doc, setDoc] = useState<PrivateNotes | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [save, setSave] = useState<SaveState>('idle')
  const [saveError, setSaveError] = useState<string | null>(null)
  const latest = useRef<PrivateNotes | null>(null)
  const timer = useRef<number | null>(null)
  const dirty = useRef(false)
  const inflight = useRef(0)

  const write = useCallback(async (): Promise<void> => {
    if (timer.current) window.clearTimeout(timer.current)
    timer.current = null
    const d = latest.current
    if (!d || !dirty.current) return
    dirty.current = false
    inflight.current++
    setSave('saving')
    try {
      await window.study.saveNotes(d)
      inflight.current--
      if (!dirty.current && inflight.current === 0) {
        setSave('saved')
        setSaveError(null)
      }
    } catch (e) {
      inflight.current--
      dirty.current = true
      setSave('error')
      setSaveError(errMsg(e))
    }
  }, [])

  const load = useCallback(() => {
    let alive = true
    setLoading(true)
    setError(null)
    window.study.getNotes(packId).then(
      (n) => {
        if (!alive) return
        latest.current = n
        dirty.current = false
        setDoc(n)
        setLoading(false)
        setSave('idle')
      },
      (e) => {
        if (!alive) return
        setError(errMsg(e))
        setLoading(false)
      }
    )
    return () => {
      alive = false
    }
  }, [packId])

  useEffect(() => {
    latest.current = null
    setDoc(null)
    const stop = load()
    return () => {
      stop()
      if (dirty.current) void write()
    }
  }, [load, write])

  useEffect(() => {
    const onUnload = (): void => {
      if (dirty.current) void write()
    }
    window.addEventListener('beforeunload', onUnload)
    return () => window.removeEventListener('beforeunload', onUnload)
  }, [write])

  const update = useCallback(
    (patch: Partial<Pick<PrivateNotes, 'notesMd' | 'stories'>>) => {
      const cur = latest.current
      if (!cur) return
      const next = { ...cur, ...patch }
      latest.current = next
      dirty.current = true
      setDoc(next)
      setSave('dirty')
      if (timer.current) window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => void write(), 700)
    },
    [write]
  )

  return { doc, loading, error, save, saveError, reload: load, update, flush: () => void write() }
}
