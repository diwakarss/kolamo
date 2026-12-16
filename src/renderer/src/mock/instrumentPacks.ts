// Browser-preview packs that show instruments. One line per instrument builder: build a small Pack in
// src/renderer/src/mock/instruments/<id>.ts (manifest.instruments listing your tool, a lesson or two, a few items) and add it here.
// The numeric instrument's sample items live in aiPack.ts (they sit inside the AI pack, which is the showcase for it).
import type { Pack } from '../../../shared/pack'
import { CODE_MOCK_PACK } from './instruments/code'
import { CANVAS_MOCK_PACK } from './instruments/canvas'
import { PROCEDURE_MOCK_PACK } from './instruments/procedure'
import { PRACTICE_LOG_MOCK_PACK } from './instruments/practiceLog'
import { CUSTOM_TOOLS_MOCK_PACK } from './instruments/customTools'
import { PYTHON_MOCK_PACK } from './instruments/pythonPack'
import { BREAD_MOCK_PACK } from './instruments/breadPack'

export const INSTRUMENT_MOCK_PACKS: Pack[] = [
  CODE_MOCK_PACK,
  CANVAS_MOCK_PACK,
  PYTHON_MOCK_PACK,
  BREAD_MOCK_PACK,
  PROCEDURE_MOCK_PACK,
  PRACTICE_LOG_MOCK_PACK,
  CUSTOM_TOOLS_MOCK_PACK
]
