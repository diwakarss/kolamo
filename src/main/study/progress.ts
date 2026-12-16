// OWNER: CORE. Progress, SM-2 scheduling, due items, stats, study time, summaries. STUBS created by the foundation phase.
import type { PackProgress, PackProgressSummary, StudyStats } from '../../shared/pack'

export function emptySummary(): PackProgressSummary {
  return { lessonsRead: 0, lessonsTotal: 0, itemsSeen: 0, itemsTotal: 0, dueNow: 0, mastery: 0, readiness: 0, modules: [], lastStudiedAt: null }
}
function today(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
export async function getProgress(packId: string): Promise<PackProgress> {
  return { packId, lessonsRead: [], items: {}, lastStudiedAt: null }
}
export async function markLessonRead(_packId: string, _lessonId: string, _read: boolean): Promise<PackProgressSummary> {
  throw new Error('not implemented: markLessonRead')
}
export async function dueItems(_packId: string, _limit: number): Promise<string[]> {
  return []
}
export async function resetProgress(_packId: string): Promise<PackProgressSummary> {
  throw new Error('not implemented: resetProgress')
}
export async function stats(): Promise<StudyStats> {
  return { streakDays: 0, today: { date: today(), minutes: 0, itemsAnswered: 0, lessonsRead: 0 }, last30: [], dailyGoalMinutes: 30 }
}
export async function logStudyTime(_packId: string, _seconds: number): Promise<StudyStats> {
  return stats()
}
