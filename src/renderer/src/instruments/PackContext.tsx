import { createContext, useContext, type ReactNode } from 'react'
import type { Pack } from '../../../shared/pack'

const Ctx = createContext<Pack | null>(null)

/** The pack whose content is on screen. MarkdownView reads it so ```instrument blocks can hand the pack to an instrument's Embed. */
export function InstrumentPackProvider({ pack, children }: { pack: Pack; children: ReactNode }): JSX.Element {
  return <Ctx.Provider value={pack}>{children}</Ctx.Provider>
}

export function useInstrumentPack(): Pack | null {
  return useContext(Ctx)
}
