import type { Progress } from '../../../shared/ipc'
import { ExerciseBoard } from '../components/ExerciseBoard'
import type { WorkProps } from '../lib/nav'

export function Exercises(props: WorkProps & { progress: Progress | null; onProgress: (p: Progress) => void }): JSX.Element {
  return <ExerciseBoard kind="exercise" {...props} />
}
