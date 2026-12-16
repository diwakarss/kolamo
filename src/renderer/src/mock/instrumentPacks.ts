// Browser-preview packs that show instruments. One line per instrument builder: build a small Pack in
// src/renderer/src/mock/instruments/<id>.ts (manifest.instruments listing your tool, a lesson or two, a few items) and add it here.
// The numeric instrument's sample items live in aiPack.ts (they sit inside the AI pack, which is the showcase for it).
import type { Pack } from '../../../shared/pack'
// import { CODE_MOCK_PACK } from './instruments/code'               // SLOT: code
// import { CANVAS_MOCK_PACK } from './instruments/canvas'           // SLOT: canvas
// import { PROCEDURE_MOCK_PACK } from './instruments/procedure'     // SLOT: procedure
// import { PRACTICE_LOG_MOCK_PACK } from './instruments/practiceLog' // SLOT: practice-log

export const INSTRUMENT_MOCK_PACKS: Pack[] = [
  // CODE_MOCK_PACK,         // SLOT: code
  // CANVAS_MOCK_PACK,       // SLOT: canvas
  // PROCEDURE_MOCK_PACK,    // SLOT: procedure
  // PRACTICE_LOG_MOCK_PACK  // SLOT: practice-log
]
