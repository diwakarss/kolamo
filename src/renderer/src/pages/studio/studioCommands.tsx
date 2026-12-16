import { CheckCheck, PenLine, Sparkles } from 'lucide-react'
import { registerCommands } from '../../lib/commands'
import { navigate, parseRoute, paths } from '../../lib/router'

/** Flag read by the editor on mount: validate straight away and show the issues. */
export const VALIDATE_FLAG = 'edit:validate-on-open'

const currentPackId = (): string | null => {
  const r = parseRoute(window.location.hash)
  return r.name === 'pack' || r.name === 'studio' ? r.packId ?? null : null
}

let off: (() => void) | null = null
let shown: string | null | undefined

/** Pack-specific commands only exist while a pack is open. Re-registered on every route change. */
function sync(): void {
  const id = currentPackId()
  if (id === shown) return
  shown = id
  off?.()
  off = null
  if (!id) return
  off = registerCommands([
    { id: 'studio:extend', title: 'Extend current pack', subtitle: 'Add a module, more practice, rewrite a lesson', group: 'Actions', icon: <Sparkles size={15} />, keywords: 'studio add module generate more practice rewrite sources', run: () => navigate(paths.studio(id)) },
    { id: 'studio:edit', title: 'Edit current pack', subtitle: 'Manual editor', group: 'Actions', icon: <PenLine size={15} />, keywords: 'author lessons items reference', run: () => navigate(paths.pack(id, 'edit')) },
    {
      id: 'studio:validate',
      title: 'Validate current pack',
      subtitle: 'Find structural problems',
      group: 'Actions',
      icon: <CheckCheck size={15} />,
      keywords: 'check issues errors',
      run: () => {
        try {
          sessionStorage.setItem(VALIDATE_FLAG, id)
        } catch {
          /* ignore */
        }
        navigate(paths.pack(id, 'edit', 'details'))
        window.dispatchEvent(new Event('studio:validate'))
      }
    }
  ])
}

if (typeof window !== 'undefined') {
  window.addEventListener('hashchange', sync)
  sync()
}
