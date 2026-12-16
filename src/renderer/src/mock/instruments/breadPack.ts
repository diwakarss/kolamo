// Browser-preview pack: the built-in "bread-basics" pack, loaded from the same JSON files the app ships
// (resources/packs/bread-basics), so the preview shows exactly the real lessons and items.
import type { CheatEntry, Pack, PackItem, PackLesson, PackManifest } from '../../../../shared/pack'
import manifest from '../../../../../resources/packs/bread-basics/pack.json'
import lessons from '../../../../../resources/packs/bread-basics/lessons.json'
import items from '../../../../../resources/packs/bread-basics/items.json'
import cheatsheet from '../../../../../resources/packs/bread-basics/cheatsheet.json'

export const BREAD_MOCK_PACK: Pack = {
  manifest: manifest as unknown as PackManifest,
  lessons: lessons as unknown as PackLesson[],
  items: items as unknown as PackItem[],
  cheatsheet: cheatsheet as unknown as CheatEntry[],
  customInstruments: []
}
