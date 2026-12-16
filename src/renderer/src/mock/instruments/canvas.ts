// Browser-preview pack for the canvas instrument: the built-in "Kolam: first patterns" pack, loaded from the same JSON
// files the app ships (resources/packs/kolam-first-patterns), so the preview shows exactly the real lessons and items.
import type { CheatEntry, Pack, PackItem, PackLesson, PackManifest } from '../../../../shared/pack'
import manifest from '../../../../../resources/packs/kolam-first-patterns/pack.json'
import lessons from '../../../../../resources/packs/kolam-first-patterns/lessons.json'
import items from '../../../../../resources/packs/kolam-first-patterns/items.json'
import cheatsheet from '../../../../../resources/packs/kolam-first-patterns/cheatsheet.json'

export const CANVAS_MOCK_PACK: Pack = {
  manifest: manifest as unknown as PackManifest,
  lessons: lessons as unknown as PackLesson[],
  items: items as unknown as PackItem[],
  cheatsheet: cheatsheet as unknown as CheatEntry[],
  customInstruments: []
}
