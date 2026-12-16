// THE registry of native instruments (main process). Adding an instrument = one import + one register line below.
// Import this module for its side effect before looking instruments up (grading.ts and validate.ts do).
import { registerInstrument } from './registry'
import { sql } from './sql'
import { numeric } from './numeric'
// import { code } from './code'               // SLOT: code instrument builder adds the import here
// import { canvas } from './canvas'           // SLOT: canvas instrument builder
// import { procedure } from './procedure'     // SLOT: procedure instrument builder
// import { practiceLog } from './practiceLog' // SLOT: practice-log instrument builder

registerInstrument(sql)
registerInstrument(numeric)
// registerInstrument(code)         // SLOT: code
// registerInstrument(canvas)       // SLOT: canvas
// registerInstrument(procedure)    // SLOT: procedure
// registerInstrument(practiceLog)  // SLOT: practice-log

export { catalog, getInstrument, registerInstrument } from './registry'
export type { GradeCore, GradeCtx, MainInstrument } from './registry'
