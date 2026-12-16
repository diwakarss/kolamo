import { Lock } from 'lucide-react'
import { PRIVACY_NOTE } from '../../../../shared/practiceLog'
import { GenericResult } from '../../components/items/InstrumentResult'
import { link, paths } from '../../lib/router'
import { useInstrumentPack } from '../PackContext'
import type { ResultProps } from '../registry'
import { usePhotos } from './usePhotos'
import './practiceLog.css'

interface Detail { photoIds?: string[]; mode?: 'ai' | 'self' }

export function PracticeLogResult({ item, outcome }: ResultProps): JSX.Element {
  const pack = useInstrumentPack()
  const d = (outcome.detail ?? {}) as Detail
  const ids = Array.isArray(d.photoIds) ? d.photoIds : []
  const { urls } = usePhotos(pack?.manifest.id ?? '', ids)
  const shown = urls.filter((u): u is string => !!u)
  return (
    <GenericResult
      item={item}
      outcome={outcome}
      before={
        shown.length > 0 ? (
          <div className="pl-res">
            <div className="pl-res-photos" aria-label="Your photos">{shown.map((u, i) => <img key={i} src={u} alt={`Your photo ${i + 1}`} />)}</div>
          </div>
        ) : null
      }
      after={
        pack ? (
          <div className="pl-res-link">
            <Lock size={14} /> <span>Saved to your practice log. {ids.length > 0 ? PRIVACY_NOTE.split('. ')[0] + '.' : ''}</span>
            <a className="ir-link" href={link(paths.pack(pack.manifest.id, 'notes') + '?view=log')}>Open your practice log</a>
          </div>
        ) : null
      }
    />
  )
}
