import { NotebookPen, Table2 } from 'lucide-react'
import { allTabs, hasTab } from '../../../../../shared/tabs'
import type { Command } from '../../../lib/commands'
import { useCommands } from '../../../lib/commands'
import { navigate, paths } from '../../../lib/router'
import { usePack } from '../../../lib/study'

/** Palette commands for the open pack that the app shell does not already provide. `extra` adds screen-specific ones. */
export function usePackCommands(packId: string, title: string, extra: () => Command[] = () => [], deps: unknown[] = []): void {
  const pack = usePack(packId).data
  const label = (id: 'reference' | 'notes'): string => (pack ? allTabs(pack).find((t) => t.id === id)?.label : undefined) ?? (id === 'notes' ? 'Notes' : 'Reference')
  const ref = !!pack && hasTab(pack, 'reference')
  const notes = !!pack && hasTab(pack, 'notes')
  const stories = !!pack && hasTab(pack, 'interview')
  useCommands(
    () => [
      ...(ref ? [{ id: 'pack:reference', title: `Open ${label('reference').toLowerCase()}`, subtitle: title, group: 'Navigate', icon: <Table2 size={15} />, keywords: 'cheat sheet glossary terms reference', run: () => navigate(paths.pack(packId, 'reference')) }] : []),
      ...(notes ? [{ id: 'pack:notes', title: stories ? 'Open my notes and stories' : `Open ${label('notes').toLowerCase()}`, subtitle: title, group: 'Navigate', icon: <NotebookPen size={15} />, keywords: 'private stories star notes', run: () => navigate(paths.pack(packId, 'notes')) }] : []),
      ...extra()
    ],
    [packId, title, ref, notes, stories, pack?.manifest.tabs, ...deps]
  )
}
