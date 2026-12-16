import { CheckCircle2, CircleHelp, ExternalLink, XCircle } from 'lucide-react'
import type { SourceRef } from '../../../shared/pack'
import { cx } from './cx'

export interface SourceListProps {
  sources: SourceRef[]
  /** Hide the "No sources" warning when the list is empty. */
  quietWhenEmpty?: boolean
  className?: string
}

function host(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

export function SourceList({ sources, quietWhenEmpty, className }: SourceListProps): JSX.Element | null {
  if (sources.length === 0) {
    return quietWhenEmpty ? null : <div className={cx('ui-sources-empty', className)}>Unsourced: nothing in this lesson is backed by a link yet.</div>
  }
  return (
    <ul className={cx('ui-sources', className)}>
      {sources.map((s) => (
        <li key={s.url}>
          <button type="button" className="ui-source" onClick={() => void window.study.openExternal(s.url)} title={s.url}>
            {s.reachable === true ? (
              <CheckCircle2 size={15} className="is-ok" aria-label={`Reachable${s.checkedAt ? ' (checked ' + s.checkedAt.slice(0, 10) + ')' : ''}`} />
            ) : s.reachable === false ? (
              <XCircle size={15} className="is-bad" aria-label="Link failed to load" />
            ) : (
              <CircleHelp size={15} className="is-unknown" aria-label="Not checked yet" />
            )}
            <span className="ui-source-title">{s.title}</span>
            <span className="ui-source-host">{host(s.url)}</span>
            <ExternalLink size={12} className="ui-source-ext" />
          </button>
        </li>
      ))}
    </ul>
  )
}
