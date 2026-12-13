import type { Dialect } from '../../../shared/ipc'

export type TabId = 'learn' | 'playground' | 'exercises' | 'scenarios' | 'reference' | 'settings'

/** Tabs whose main surface is a SQL editor (they get the dialect notice). */
export const EDITOR_TABS: TabId[] = ['learn', 'playground', 'exercises', 'scenarios']

export const TAB_TITLES: Record<TabId, string> = {
  learn: 'Learn',
  playground: 'Playground',
  exercises: 'Exercises',
  scenarios: 'Scenarios',
  reference: 'Reference',
  settings: 'Settings'
}

/** What the AI tutor knows about what the learner is doing right now. */
export interface TutorCtx {
  sql?: string
  error?: string
  lessonId?: string
  exerciseId?: string
}

/** Props shared by every tab that works with SQL. */
export interface WorkProps {
  active: boolean
  dialect: Dialect
  onCtx: (c: TutorCtx) => void
}
