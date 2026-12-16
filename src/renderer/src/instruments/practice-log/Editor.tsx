import { useMemo } from 'react'
import type { PracticeLogConfig } from '../../../../shared/instruments'

import { Field, Select, Textarea } from '../../ui'
import type { EditorProps } from '../registry'
import './practiceLog.css'

export function PracticeLogEditor({ config, onChange, issues }: EditorProps<PracticeLogConfig>): JSX.Element {
  const c = useMemo<PracticeLogConfig>(() => (config && typeof config === 'object' ? config : { photo: 'optional' }), [config])
  const set = (p: Partial<PracticeLogConfig>): void => onChange({ ...c, ...p })
  return (
    <div className="pl-ed">
      <Field label="Photo" hint="A required photo is what the AI (or the learner) judges. Choose 'No photo' for practice you cannot photograph.">
        {(id) => (
          <Select id={id} value={c.photo ?? 'optional'} onChange={(e) => set({ photo: e.target.value as PracticeLogConfig['photo'] })}>
            <option value="required">Required: a photo of the result</option>
            <option value="optional">Optional: a photo or just a note</option>
            <option value="none">No photo: a note only</option>
          </Select>
        )}
      </Field>
      <Field label="What to photograph" optional hint="Shown above the photo box. Say where to stand, what to include and what to write in the note. Markdown is supported.">
        {(id) => <Textarea id={id} rows={4} value={c.guidanceMd ?? ''} onChange={(e) => set({ guidanceMd: e.target.value || undefined })} />}
      </Field>
      <p className="t-small t-muted">The rubric, below, is what the result is judged against. Write each point so it can be judged from a photo or the note. Photos stay on the learner's computer and are never part of the pack.</p>
      {issues.length > 0 && (
        <ul className="in-ed-issues" aria-label="Problems with this configuration">
          {issues.map((i, k) => <li key={k} className={`is-${i.severity}`}>{i.message}</li>)}
        </ul>
      )}
    </div>
  )
}
