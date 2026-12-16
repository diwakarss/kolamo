import { Camera } from 'lucide-react'
import type { PackItem } from '../../../../shared/pack'
import { formatDuration, scaleLabel, type ProcedureDetail } from '../../../../shared/procedure'
import { GenericResult } from '../../components/items/InstrumentResult'
import { link, paths } from '../../lib/router'

import { useInstrumentPack } from '../PackContext'
import type { ResultProps } from '../registry'
import './procedure.css'

/** The practice-log item that goes with this run: same lesson first, then same module, then the first one in the pack. */
export function relatedLogItem(items: PackItem[], item: PackItem): PackItem | null {
  const logs = items.filter((x) => x.type === 'instrument' && x.instrument === 'practice-log')
  return logs.find((x) => item.lessonId && x.lessonId === item.lessonId) ?? logs.find((x) => x.moduleId === item.moduleId) ?? logs[0] ?? null
}

export function ProcedureResult({ item, outcome }: ResultProps): JSX.Element {
  const d = outcome.detail as ProcedureDetail | undefined
  const pack = useInstrumentPack()
  const related = pack ? relatedLogItem(pack.items, item) : null
  return (
    <GenericResult
      item={item}
      outcome={outcome}
      summary={d ? `${d.completed} of ${d.total} steps${d.rubricScore !== null ? ' · self-check counted' : ''}` : undefined}
      before={
        d ? (
          <div className="pr-res">
            <div className="pr-res-grid">
              <div className="pr-res-cell"><small>Steps done</small><b>{d.completed} / {d.total}</b></div>
              <div className="pr-res-cell"><small>Scale</small><b>{scaleLabel(d.scale)}</b></div>
              <div className="pr-res-cell"><small>Time</small><b>{d.durationSeconds > 0 ? formatDuration(d.durationSeconds) : 'Not recorded'}</b></div>
              {d.rubricScore !== null && <div className="pr-res-cell"><small>Your self-check</small><b>{Math.round(d.rubricScore * 100)}%</b></div>}
            </div>
            {d.skipped.length > 0 && (
              <div>
                <div className="t-eyebrow">Skipped</div>
                <ul className="in-ed-issues">{d.skipped.map((s) => <li key={s.index}>Step {s.index + 1}: {s.text}</li>)}</ul>
              </div>
            )}
            {d.notes.trim() && <div className="pr-res-note">{d.notes.trim()}</div>}
          </div>
        ) : null
      }
      after={
        pack ? (
          <div className="pr-prompt">
            <span className="pr-prompt-icon"><Camera size={20} /></span>
            <div className="pr-prompt-text">
              <b>{related ? 'Photograph what you made' : 'Keep a record of this'}</b>
              <span>{related ? 'A photo of the result is the best evidence of how it went. It stays on this computer.' : 'This run is saved in your practice log. Photos and notes you add there stay on this computer.'}</span>
            </div>
            {related ? (
              <a className="ui-btn ui-btn-primary ui-btn-md" href={link(paths.pack(pack.manifest.id, 'practise', related.id))}>Log a photo</a>
            ) : (
              <a className="ui-btn ui-btn-secondary ui-btn-md" href={link(paths.pack(pack.manifest.id, 'notes') + '?view=log')}>Open practice log</a>
            )}
          </div>
        ) : null
      }
    />
  )
}
