// THE registry of native instruments (renderer). Adding an instrument = one import + one register line below.
// This module is imported for its side effect by ItemRunner, MarkdownView and the pack editor.
import { registerInstrument } from './registry'
import { numeric } from './numeric'
import { code } from './code'
import { canvas } from './canvas'
import { procedure } from './procedure'
import { practiceLog } from './practice-log'

registerInstrument(numeric)
registerInstrument(code)
registerInstrument(canvas)
registerInstrument(procedure)
registerInstrument(practiceLog)

export { getInstrument, listInstruments, registerInstrument } from './registry'
