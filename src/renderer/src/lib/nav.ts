import type { Dialect } from '../../../shared/ipc'

/** What the SQL sandbox reports to the tutor (legacy shape, adapted to the new tutor context by Sandbox.tsx). */
export interface TutorCtx {
  sql?: string
  error?: string
  lessonId?: string
  exerciseId?: string
}

/** Props shared by the legacy SQL work surfaces. */
export interface WorkProps {
  active: boolean
  dialect: Dialect
  onCtx: (c: TutorCtx) => void
}
