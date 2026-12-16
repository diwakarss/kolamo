import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'

/** What the tutor should know about the learner's current screen. Pages set it with useTutorContext(). */
export interface TutorCtxValue {
  lessonId?: string
  itemId?: string
  /** Short human label shown in the panel, e.g. "Lesson: Reverse proxies". */
  label?: string
  /** Learner's draft answer / pasted text / error to discuss. Sent as StudyTutorRequest.context. */
  context?: string
  /** Suggested one-click questions for this screen. */
  suggestions?: string[]
}

interface Store {
  value: TutorCtxValue
  set: (v: TutorCtxValue) => void
}
const Ctx = createContext<Store>({ value: {}, set: () => undefined })

export function TutorContextProvider({ children }: { children: ReactNode }): JSX.Element {
  const [value, set] = useState<TutorCtxValue>({})
  const store = useMemo(() => ({ value, set }), [value])
  return <Ctx.Provider value={store}>{children}</Ctx.Provider>
}

/** Read the current context (used by TutorPanel). */
export function useTutorValue(): TutorCtxValue {
  return useContext(Ctx).value
}

/**
 * Declare what this page is showing. Cleared on unmount.
 * useTutorContext({ lessonId: lesson.id, label: `Lesson: ${lesson.title}` })
 * Pass changing `context` (e.g. the draft answer) freely; the effect re-runs on any field change.
 */
export function useTutorContext(v: TutorCtxValue): void {
  const { set } = useContext(Ctx)
  const sig = JSON.stringify(v)
  useEffect(() => {
    set(v)
    return () => set({})
  }, [sig]) // eslint-disable-line react-hooks/exhaustive-deps
}
