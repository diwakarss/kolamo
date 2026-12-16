// Browser-preview pack: the built-in "python-first-steps" pack, loaded from the same JSON files the app ships
// (resources/packs/python-first-steps), so the preview shows exactly the real lessons and items.
import type { CheatEntry, Pack, PackItem, PackLesson, PackManifest } from '../../../../shared/pack'
import manifest from '../../../../../resources/packs/python-first-steps/pack.json'
import lessons from '../../../../../resources/packs/python-first-steps/lessons.json'
import items from '../../../../../resources/packs/python-first-steps/items.json'
import cheatsheet from '../../../../../resources/packs/python-first-steps/cheatsheet.json'

export const PYTHON_MOCK_PACK: Pack = {
  manifest: manifest as unknown as PackManifest,
  lessons: lessons as unknown as PackLesson[],
  items: items as unknown as PackItem[],
  cheatsheet: cheatsheet as unknown as CheatEntry[],
  customInstruments: []
}
