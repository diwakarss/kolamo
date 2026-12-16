// THE registry of native instruments (main process). Adding an instrument = one import + one register line below.
// Import this module for its side effect before looking instruments up (grading.ts and validate.ts do).
import { registerInstrument } from './registry'
import { sql } from './sql'
import { numeric } from './numeric'
import { code } from './code'
import { canvas } from './canvas'
import { procedure } from './procedure'
import { practiceLog } from './practiceLog'

registerInstrument(sql)
registerInstrument(numeric)
registerInstrument(code)
registerInstrument(canvas)
registerInstrument(procedure)
registerInstrument(practiceLog)

export { catalog, getInstrument, registerInstrument } from './registry'
export type { GradeCore, GradeCtx, MainInstrument } from './registry'
