import { useMemo } from 'react'
import type { NumericConfig } from '../../../../shared/instruments'
import { Field, Input, Select, Textarea } from '../../ui'
import type { EditorProps } from '../registry'

type Mode = 'abs' | 'rel' | 'both' | 'exact'

const modeOf = (t: NumericConfig['tolerance'] | undefined): Mode => (t?.abs !== undefined && t?.rel !== undefined ? 'both' : t?.abs !== undefined ? 'abs' : t?.rel !== undefined ? 'rel' : 'exact')

/** Form for a numeric item's config. Number fields are type=number inputs, so the browser keeps partial input such as "1." and "-". */
export function NumericEditor({ config, onChange, issues }: EditorProps<NumericConfig>): JSX.Element {
  const c: NumericConfig = config && typeof config === 'object' ? config : { answer: 0, tolerance: {} }
  const mode = modeOf(c.tolerance)
  const set = (p: Partial<NumericConfig>): void => onChange({ ...c, ...p })
  const num = (v: string): number => (v.trim() === '' || !Number.isFinite(Number(v)) ? NaN : Number(v))
  const setTol = (k: 'abs' | 'rel', v: string): void => {
    const n = num(v)
    const t = { ...c.tolerance }
    if (Number.isNaN(n)) delete t[k]
    else t[k] = n
    set({ tolerance: t })
  }
  const relPct = useMemo(() => (c.tolerance?.rel !== undefined ? String(Math.round(c.tolerance.rel * 10000) / 100) : ''), [c.tolerance?.rel])
  const setMode = (m: Mode): void => {
    const t = { ...c.tolerance }
    if (m === 'exact') set({ tolerance: {} })
    else {
      if ((m === 'abs' || m === 'both') && t.abs === undefined) t.abs = 0
      if ((m === 'rel' || m === 'both') && t.rel === undefined) t.rel = 0.01
      if (m === 'abs') delete t.rel
      if (m === 'rel') delete t.abs
      set({ tolerance: t })
    }
  }
  return (
    <div className="u-stack">
      <div className="in-ed-grid">
        <Field label="Correct answer" hint="The exact value.">
          {(id) => <Input id={id} type="number" step="any" value={Number.isFinite(c.answer) ? c.answer : ''} onChange={(e) => set({ answer: num(e.target.value) })} />}
        </Field>
        <Field label="Unit" optional hint="Shown beside the box, e.g. g, %, ms.">
          {(id) => <Input id={id} value={c.unit ?? ''} onChange={(e) => set({ unit: e.target.value || undefined })} />}
        </Field>
        <Field label="Tolerance" hint="How far off still counts as right.">
          {(id) => (
            <Select id={id} value={mode} onChange={(e) => setMode(e.target.value as Mode)}>
              <option value="rel">A percentage of the answer</option>
              <option value="abs">A fixed amount</option>
              <option value="both">Either (the larger one)</option>
              <option value="exact">None: must match exactly</option>
            </Select>
          )}
        </Field>
        {(mode === 'rel' || mode === 'both') && (
          <Field label="Percentage" hint="For example 2 allows 2% either way.">
            {(id) => <Input id={id} type="number" min={0} step="any" suffix="%" value={relPct} onChange={(e) => { const n = num(e.target.value); setTol('rel', Number.isNaN(n) ? '' : String(n / 100)) }} />}
          </Field>
        )}
        {(mode === 'abs' || mode === 'both') && (
          <Field label={`Fixed amount${c.unit ? ` (${c.unit})` : ''}`} hint="For example 5 allows 5 either way.">
            {(id) => <Input id={id} type="number" min={0} step="any" value={c.tolerance?.abs ?? ''} onChange={(e) => setTol('abs', e.target.value)} />}
          </Field>
        )}
      </div>
      <Field label="Worked solution" hint="Shown after the answer, right or wrong. Markdown is supported; show the steps with the numbers.">
        {(id) => <Textarea id={id} rows={5} value={c.workedSolutionMd ?? ''} onChange={(e) => set({ workedSolutionMd: e.target.value || undefined })} />}
      </Field>
      {issues.length > 0 && (
        <ul className="in-ed-issues" aria-label="Problems with this configuration">
          {issues.map((i, k) => <li key={k} className={`is-${i.severity}`}>{i.message}</li>)}
        </ul>
      )}
    </div>
  )
}
