import type { Progress } from '../../../shared/ipc'
import { ExerciseBoard } from '../components/ExerciseBoard'
import type { WorkProps } from '../lib/nav'

// Real-world support tickets: same mechanics as Exercises, presented as tickets.
export function Scenarios(props: WorkProps & { progress: Progress | null; onProgress: (p: Progress) => void }): JSX.Element {
  return <ExerciseBoard kind="scenario" {...props} />
}
