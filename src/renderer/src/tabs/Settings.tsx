import { ListChecks, Palette } from 'lucide-react'
import type { AiStatus, DbStatus, Progress } from '../../../shared/ipc'
import { AiConnect } from '../components/AiConnect'
import { DbConnect } from '../components/DbConnect'
import { setThemeMode, useTheme, type ThemeMode } from '../lib/theme'

export function Settings(props: {
  db: DbStatus | null
  onDb: (s: DbStatus) => void
  ai: AiStatus | null
  onAi: (s: AiStatus) => void
  progress: Progress | null
  onProgress: (p: Progress) => void
}): JSX.Element {
  const { db, onDb, ai, onAi, progress, onProgress } = props
  const { mode } = useTheme()
  return (
    <div className="ref-wrap" style={{ maxWidth: 760 }}>
      <h1>Settings</h1>
      <DbConnect db={db} onDb={onDb} />
      <AiConnect ai={ai} onAi={onAi} />
      <div className="card">
        <h2>
          <Palette size={18} /> Appearance
        </h2>
        <div className="seg" role="group" aria-label="Theme">
          {(['system', 'light', 'dark'] as ThemeMode[]).map((m) => (
            <button key={m} aria-pressed={mode === m} onClick={() => setThemeMode(m)} style={{ textTransform: 'capitalize' }}>
              {m}
            </button>
          ))}
        </div>
      </div>
      <div className="card">
        <h2>
          <ListChecks size={18} /> Progress
        </h2>
        <div className="status-row">
          <span className="label">Lessons read</span>
          <span>{progress ? progress.lessonsRead.length : '…'}</span>
        </div>
        <div className="status-row">
          <span className="label">Exercises and scenarios completed</span>
          <span>{progress ? progress.completedExercises.length : '…'}</span>
        </div>
        <button
          className="btn"
          onClick={() => {
            if (window.confirm('Reset all progress (lessons read and exercises completed)? This cannot be undone.')) {
              void window.ssg.resetProgress().then(onProgress)
            }
          }}
        >
          Reset progress
        </button>
      </div>
    </div>
  )
}
