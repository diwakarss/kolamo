import type { Pack } from '../../../../shared/pack'
import { useTutorContext } from '../../lib/tutorContext'
import { useStudyTimer } from '../../lib/useStudyTimer'
import { MarkdownView } from '../../ui'
import { usePackCommands } from './learn/usePackCommands'
import './learn.css'

/** One of the pack's own pages (recipes, a timeline, a checklist): a title and a markdown body, read like a lesson. */
export function Page({ pack, pageId }: { pack: Pack; pageId: string }): JSX.Element | null {
  const page = pack.pages?.find((p) => p.id === pageId)
  useStudyTimer(pack.manifest.id)
  usePackCommands(pack.manifest.id, pack.manifest.title)
  useTutorContext({ label: page ? `Page: ${page.title}` : undefined, context: page?.bodyMd.slice(0, 6000) })
  if (!page) return null
  return (
    <div className="lc">
      <article className="lc-article">
        <h1 className="lc-h1">{page.title}</h1>
        <div className="lc-body" style={{ marginTop: 'var(--s-5)' }}><MarkdownView prose source={page.bodyMd} /></div>
      </article>
    </div>
  )
}
