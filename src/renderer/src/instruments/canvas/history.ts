import { useCallback, useRef, useState } from 'react'
import type { Stroke } from '../../../../shared/instruments'

/** A stroke on the surface. `g` groups strokes made by one pen movement (the stroke plus its mirrored copies). */
export interface DrawnStroke { id: number; g: number; stroke: Stroke }

export interface History<T> {
  value: T
  set(next: T): void
  /** Replace without recording history (restoring saved work, syncing from outside). */
  reset(next: T): void
  undo(): void
  redo(): void
  canUndo: boolean
  canRedo: boolean
}

/** Undo / redo over immutable values. */
export function useHistory<T>(initial: T, limit = 200): History<T> {
  const [state, setState] = useState<{ past: T[]; value: T; future: T[] }>({ past: [], value: initial, future: [] })
  const ref = useRef(state)
  ref.current = state
  const commit = (s: { past: T[]; value: T; future: T[] }): void => {
    ref.current = s
    setState(s)
  }
  const set = useCallback((next: T) => {
    const s = ref.current
    commit({ past: [...s.past, s.value].slice(-limit), value: next, future: [] })
  }, [limit])
  const reset = useCallback((next: T) => commit({ past: [], value: next, future: [] }), [])
  const undo = useCallback(() => {
    const s = ref.current
    if (!s.past.length) return
    commit({ past: s.past.slice(0, -1), value: s.past[s.past.length - 1], future: [s.value, ...s.future] })
  }, [])
  const redo = useCallback(() => {
    const s = ref.current
    if (!s.future.length) return
    commit({ past: [...s.past, s.value], value: s.future[0], future: s.future.slice(1) })
  }, [])
  return { value: state.value, set, reset, undo, redo, canUndo: state.past.length > 0, canRedo: state.future.length > 0 }
}

let nextId = 1
export const newStrokeId = (): number => nextId++

/** Strokes as drawn items, one group each (g starts at g0). */
export const toDrawn = (strokes: Stroke[], g0 = 1): DrawnStroke[] => strokes.map((stroke, i) => ({ id: newStrokeId(), g: g0 + i, stroke }))

/** Group drawn items back into steps, in order of first appearance of each group. */
export function groupSteps(items: DrawnStroke[]): Stroke[][] {
  const order: number[] = []
  const by = new Map<number, Stroke[]>()
  for (const it of items) {
    if (!by.has(it.g)) {
      by.set(it.g, [])
      order.push(it.g)
    }
    by.get(it.g)!.push(it.stroke)
  }
  return order.map((g) => by.get(g)!)
}

/** Steps as drawn items: each step is one group. */
export function stepsToDrawn(steps: Stroke[][]): DrawnStroke[] {
  return steps.flatMap((strokes, gi) => strokes.map((stroke) => ({ id: newStrokeId(), g: gi + 1, stroke })))
}
