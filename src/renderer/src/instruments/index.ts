// THE registry of native instruments (renderer). Adding an instrument = one import + one register line below.
// This module is imported for its side effect by ItemRunner, MarkdownView and the pack editor.
import { registerInstrument } from './registry'
import { numeric } from './numeric'
// import { code } from './code'               // SLOT: code instrument builder adds the import here
// import { canvas } from './canvas'           // SLOT: canvas instrument builder
// import { procedure } from './procedure'     // SLOT: procedure instrument builder
// import { practiceLog } from './practiceLog' // SLOT: practice-log instrument builder

registerInstrument(numeric)
// registerInstrument(code)         // SLOT: code
// registerInstrument(canvas)       // SLOT: canvas
// registerInstrument(procedure)    // SLOT: procedure
// registerInstrument(practiceLog)  // SLOT: practice-log

export { getInstrument, listInstruments, registerInstrument } from './registry'
