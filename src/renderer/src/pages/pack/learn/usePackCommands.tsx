import { NotebookPen, Table2 } from 'lucide-react'
import type { Command } from '../../../lib/commands'
import { useCommands } from '../../../lib/commands'
import { navigate, paths } from '../../../lib/router'

/** Palette commands for the open pack that the app shell does not already provide. `extra` adds screen-specific ones. */
export function usePackCommands(packId: string, title: string, extra: () => Command[] = () => [], deps: unknown[] = []): void {
  useCommands(
    () => [
      { id: 'pack:reference', title: `Open reference sheet`, subtitle: title, group: 'Navigate', icon: <Table2 size={15} />, keywords: 'cheat sheet glossary terms', run: () => navigate(paths.pack(packId, 'reference')) },
      { id: 'pack:notes', title: `Open my notes and stories`, subtitle: title, group: 'Navigate', icon: <NotebookPen size={15} />, keywords: 'private stories star', run: () => navigate(paths.pack(packId, 'notes')) },
      ...extra()
    ],
    [packId, title, ...deps]
  )
}
