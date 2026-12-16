import { Code2, FormInput } from 'lucide-react'
import { Suspense, useMemo, useState } from 'react'
import type { InstrumentId, InstrumentItem, Pack, ValidationIssue } from '../../../../../shared/pack'
import { INSTRUMENT_INFO, isCustomInstrumentId, isNativeInstrumentId, packInstruments } from '../../../../../shared/instruments'
import '../../../instruments/index'
import { instrumentTitle } from '../../../instruments/meta'
import { getInstrument } from '../../../instruments/registry'
import '../../../instruments/instruments.css'
import { Field, SegmentedControl, Select, Skeleton, Textarea } from '../../../ui'
import { RubricEditor, SectionTitle } from './common'
import { CustomConfigHelp } from './CustomConfigHelp'
import { MdField } from './ItemFields'
import type { Errors } from './validate'

/** How an instrument's items are judged: decides whether a rubric is required. */
export function gradingOf(pack: Pick<Pack, 'customInstruments'>, id: InstrumentId): 'computed' | 'compared' | 'judged' | 'self' {
  if (isCustomInstrumentId(id)) return pack.customInstruments.find((c) => c.id === id)?.grading ?? 'self'
  return isNativeInstrumentId(id) ? INSTRUMENT_INFO[id].grading : 'self'
}

export function defaultConfigFor(id: InstrumentId): unknown {
  return getInstrument(id)?.defaultConfig() ?? {}
}

/** The form for an `instrument` item: choose the tool, the prompt, the tool's own config form (or a JSON editor), rubric and model answer. */
export function InstrumentFields({ pack, item, set, errors }: { pack: Pack; item: InstrumentItem; set: (p: Partial<InstrumentItem>) => void; errors: Errors }): JSX.Element {
  const ids = useMemo(() => {
    const list: InstrumentId[] = packInstruments(pack).filter((i) => i !== 'sql')
    return list.includes(item.instrument) ? list : [item.instrument, ...list]
  }, [pack, item.instrument])
  const ri = isCustomInstrumentId(item.instrument) ? undefined : getInstrument(item.instrument)
  const Editor = ri?.Editor
  const [mode, setMode] = useState<'form' | 'json'>(Editor ? 'form' : 'json')
  const grading = gradingOf(pack, item.instrument)
  const issues: ValidationIssue[] = useMemo(() => (ri?.checkConfig ? ri.checkConfig(item.config) : []), [ri, item.config])
  return (
    <>
      <Field label="Tool" hint="Which tool the learner works with. Add more tools to the pack in Details.">
        {(id) => (
          <Select id={id} value={item.instrument} onChange={(e) => { const v = e.target.value as InstrumentId; set({ instrument: v, config: isCustomInstrumentId(v) ? (pack.customInstruments.find((c) => c.id === v)?.exampleConfigs?.[0] ?? {}) : defaultConfigFor(v) }) }}>
            {ids.map((i) => <option key={i} value={i}>{instrumentTitle(i, pack)}</option>)}
          </Select>
        )}
      </Field>
      <MdField label="Task" value={item.promptMd} onChange={(v) => set({ promptMd: v })} error={errors.promptMd} rows={3} hint="What the learner must do. Give every number or fact they need." />
      <div>
        <SectionTitle
          title="Configuration"
          hint={ri ? `How the ${ri.title.toLowerCase()} is set up and checked.` : 'Read by the tool when it starts. Plain JSON.'}
          actions={Editor ? <SegmentedControl size="sm" ariaLabel="Configuration view" value={mode} onChange={setMode} options={[{ value: 'form', label: 'Form', icon: <FormInput size={13} /> }, { value: 'json', label: 'JSON', icon: <Code2 size={13} /> }]} /> : undefined}
        />
        {errors.config && <div className="ui-field-error">{errors.config}</div>}
        {mode === 'form' && Editor ? (
          <Suspense fallback={<Skeleton height={120} radius={10} />}>
            <Editor pack={pack} config={item.config} onChange={(c: unknown) => set({ config: c })} issues={issues} />
          </Suspense>
        ) : (
          <JsonConfig key={item.instrument} value={item.config} onChange={(c) => set({ config: c })} issues={issues} />
        )}
        {isCustomInstrumentId(item.instrument) && <CustomConfigHelp pack={pack} item={item} set={set} />}
      </div>
      <div>
        <SectionTitle
          title="Rubric"
          hint={grading === 'judged' ? 'This tool is judged against the rubric (by the AI engine, or by the learner when none is connected), so it is required.' : grading === 'self' ? 'The learner ticks these off against their own result.' : 'Optional. Shown with the result when it helps explain the score.'}
        />
        <RubricEditor value={item.rubric ?? []} onChange={(v) => set({ rubric: v })} errors={errors} errKey="rubric" addLabel="Add rubric point" pointLabel="What a strong result shows" placeholder="e.g. The crust is evenly browned and the score line has opened" />
      </div>
      <MdField label="Model answer" value={item.modelAnswerMd ?? ''} onChange={(v) => set({ modelAnswerMd: v })} rows={4} hint="Shown after the learner finishes. Optional for tools that check the result themselves." />
      <MdField label="Explanation" value={item.explainMd ?? ''} onChange={(v) => set({ explainMd: v })} rows={3} hint="Why the result is what it is. Optional." />
    </>
  )
}

/** Raw JSON editing with live parse errors. A config that does not parse is never written to the item. */
function JsonConfig({ value, onChange, issues }: { value: unknown; onChange: (c: unknown) => void; issues: ValidationIssue[] }): JSX.Element {
  const [text, setText] = useState(() => JSON.stringify(value ?? {}, null, 2))
  const [err, setErr] = useState<string | null>(null)
  return (
    <div className="u-stack">
      <Textarea
        mono
        rows={Math.min(18, Math.max(6, text.split('\n').length + 1))}
        aria-label="Configuration as JSON"
        value={text}
        invalid={!!err}
        spellCheck={false}
        onChange={(e) => {
          setText(e.target.value)
          try {
            const parsed: unknown = JSON.parse(e.target.value)
            setErr(null)
            onChange(parsed)
          } catch (x) {
            setErr(x instanceof Error ? x.message : 'Not valid JSON')
          }
        }}
      />
      {err && <div className="ui-field-error">Not valid JSON yet: {err}. The last valid version is kept.</div>}
      {issues.length > 0 && (
        <ul className="in-ed-issues" aria-label="Problems with this configuration">
          {issues.map((i, k) => <li key={k} className={`is-${i.severity}`}>{i.message}</li>)}
        </ul>
      )}
    </div>
  )
}
