import type { Lesson } from '../../../../shared/ipc'
import SchemaDiagram from './SchemaDiagram'
import JoinDiagram from './JoinDiagram'
import QueryOrderDiagram from './QueryOrderDiagram'
import WindowDiagram from './WindowDiagram'

export { SchemaDiagram, JoinDiagram, QueryOrderDiagram, WindowDiagram }
export type { JoinKind } from './JoinDiagram'

export function LessonDiagram({ kind }: { kind?: Lesson['diagram'] }) {
  switch (kind) {
    case 'schema':
      return <SchemaDiagram />
    case 'join-inner':
    case 'join-left':
    case 'join-full':
    case 'join-anti':
      return <JoinDiagram kind={kind} />
    case 'query-order':
      return <QueryOrderDiagram />
    case 'window':
      return <WindowDiagram />
    default:
      return null
  }
}

export default LessonDiagram
