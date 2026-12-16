import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react'
import { useMemo } from 'react'
import type { ProcedureConfig } from '../../../../shared/instruments'
import { bakersPercentages, formatDuration, totalTimedSeconds, validateProcedureConfig } from '../../../../shared/procedure'
import { Button, Checkbox, Field, IconButton, Input, Textarea } from '../../ui'
import type { EditorProps } from '../registry'
import { IngredientTable } from './Ingredients'
import { StepList } from './StepList'
import './procedure.css'

type Ing = NonNullable<ProcedureConfig['ingredients']>[number]
type St = ProcedureConfig['steps'][number]
const UNITS = ['g', 'kg', 'ml', 'l', 'tsp', 'tbsp', 'cup', '']

const move = <T,>(list: T[], i: number, d: -1 | 1): T[] => {
  const j = i + d
  if (j < 0 || j >= list.length) return list
  const out = [...list]
  ;[out[i], out[j]] = [out[j], out[i]]
  return out
}
const num = (v: string): number => (v.trim() === '' ? NaN : Number(v))

/** Splits seconds for the timer inputs: minutes and seconds (hours show as minutes). */
const minsOf = (s?: number): number | '' => (s ? Math.floor(s / 60) : '')
const secsOf = (s?: number): number | '' => (s ? s % 60 : '')

export function ProcedureEditor({ config, onChange, issues }: EditorProps<ProcedureConfig>): JSX.Element {
  const c: ProcedureConfig = config && typeof config === 'object' ? { ...config, steps: Array.isArray(config.steps) ? config.steps : [] } : { title: '', steps: [] }
  const ings: Ing[] = c.ingredients ?? []
  const set = (p: Partial<ProcedureConfig>): void => onChange({ ...c, ...p })
  const setIngs = (list: Ing[]): void => set({ ingredients: list.length ? list : undefined })
  const upIng = (i: number, p: Partial<Ing>): void => setIngs(ings.map((x, k) => (k === i ? { ...x, ...p } : x)))
  const upStep = (i: number, p: Partial<St>): void => set({ steps: c.steps.map((x, k) => (k === i ? { ...x, ...p } : x)) })
  const setTimer = (i: number, mins: string, secs: string): void => {
    const total = (Number.isFinite(num(mins)) ? num(mins) : 0) * 60 + (Number.isFinite(num(secs)) ? num(secs) : 0)
    upStep(i, { timerSeconds: total > 0 ? Math.round(total) : undefined })
  }
  const preview = useMemo(() => validateProcedureConfig(config, 'preview'), [config])
  const table = useMemo(() => bakersPercentages(preview.ok?.ingredients), [preview.ok])
  return (
    <div className="pr-ed pr">
      <div className="pr-ed-top">
        <Field label="Title">{(id) => <Input id={id} value={c.title ?? ''} onChange={(e) => set({ title: e.target.value })} />}</Field>
        <Field label="Makes" optional hint="Amount and what it is, e.g. 2 loaves.">
          {(id) => (
            <div className="u-row">
              <Input id={id} type="number" min={0} step="any" aria-label="Yield amount" value={c.yield && Number.isFinite(c.yield.amount) ? c.yield.amount : ''} onChange={(e) => { const a = num(e.target.value); set({ yield: Number.isNaN(a) ? undefined : { amount: a, unit: c.yield?.unit ?? '' } }) }} />
              <Input aria-label="Yield unit" placeholder="loaves" value={c.yield?.unit ?? ''} onChange={(e) => set({ yield: { amount: c.yield?.amount ?? 1, unit: e.target.value } })} />
            </div>
          )}
        </Field>
        <Field label="Scaling" hint="Lets the learner scale quantities.">
          {() => <Checkbox checked={c.scalable !== false} onChange={(v) => set({ scalable: v })} label="The learner can scale it" />}
        </Field>
      </div>

      <section aria-label="Ingredients">
        <div className="u-row"><h4 className="t-h3" style={{ margin: 0 }}>Ingredients</h4><span className="u-spacer" /><Button size="sm" icon={<Plus size={14} />} onClick={() => setIngs([...ings, { name: '', qty: 1, unit: 'g' }])}>Add ingredient</Button></div>
        {ings.length === 0 ? <p className="t-small t-muted">No ingredients: the learner sees only the steps.</p> : (
          <table className="pr-ed-table">
            <thead><tr><th>Name</th><th style={{ width: 90 }}>Quantity</th><th style={{ width: 80 }}>Unit</th><th style={{ width: 60 }} title="Marks the flour: it is 100% in baker's percentages">Base</th><th>Note</th><th aria-label="Row tools" /></tr></thead>
            <tbody>
              {ings.map((ing, i) => (
                <tr key={i}>
                  <td><Input aria-label={`Ingredient ${i + 1} name`} value={ing.name} onChange={(e) => upIng(i, { name: e.target.value })} /></td>
                  <td><Input aria-label={`Ingredient ${i + 1} quantity`} type="number" min={0} step="any" value={Number.isFinite(ing.qty) ? ing.qty : ''} onChange={(e) => upIng(i, { qty: num(e.target.value) })} /></td>
                  <td><Input aria-label={`Ingredient ${i + 1} unit`} list="pr-units" value={ing.unit} onChange={(e) => upIng(i, { unit: e.target.value })} /></td>
                  <td><Checkbox checked={!!ing.base} onChange={(v) => upIng(i, { base: v || undefined })} label="" aria-label={`Ingredient ${i + 1} is the base`} /></td>
                  <td><Input aria-label={`Ingredient ${i + 1} note`} value={ing.note ?? ''} onChange={(e) => upIng(i, { note: e.target.value || undefined })} /></td>
                  <td>
                    <IconButton size="sm" icon={<ArrowUp size={14} />} label="Move up" disabled={i === 0} onClick={() => setIngs(move(ings, i, -1))} />
                    <IconButton size="sm" icon={<ArrowDown size={14} />} label="Move down" disabled={i === ings.length - 1} onClick={() => setIngs(move(ings, i, 1))} />
                    <IconButton size="sm" icon={<Trash2 size={14} />} label="Delete ingredient" onClick={() => setIngs(ings.filter((_, k) => k !== i))} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <datalist id="pr-units">{UNITS.filter(Boolean).map((u) => <option key={u} value={u} />)}</datalist>
        {ings.some((i) => i.base) && <p className="t-small t-muted">Baker's percentages are worked out from the base ingredient{table?.hydration != null ? ` (hydration ${Math.round(table.hydration * 10) / 10}%)` : ''}.</p>}
      </section>

      <section aria-label="Steps">
        <div className="u-row"><h4 className="t-h3" style={{ margin: 0 }}>Steps</h4><span className="u-spacer" /><Button size="sm" icon={<Plus size={14} />} onClick={() => set({ steps: [...c.steps, { text: '' }] })}>Add step</Button></div>
        <div className="pr-ed-steps">
          {c.steps.map((st, i) => (
            <div key={i} className="pr-ed-step">
              <span className="pr-ed-step-n">{i + 1}</span>
              <div className="pr-ed-step-fields">
                <Field label="What to do">{(id) => <Textarea id={id} rows={2} value={st.text} onChange={(e) => upStep(i, { text: e.target.value })} />}</Field>
                <Field label="Timer" optional hint={st.timerSeconds ? formatDuration(st.timerSeconds) : 'minutes and seconds'}>
                  {() => (
                    <div className="u-row">
                      <Input aria-label={`Step ${i + 1} minutes`} type="number" min={0} step={1} suffix="min" value={minsOf(st.timerSeconds)} onChange={(e) => setTimer(i, e.target.value, String(secsOf(st.timerSeconds)))} />
                      <Input aria-label={`Step ${i + 1} seconds`} type="number" min={0} max={59} step={1} suffix="s" value={secsOf(st.timerSeconds)} onChange={(e) => setTimer(i, String(minsOf(st.timerSeconds)), e.target.value)} />
                    </div>
                  )}
                </Field>
                <div className="pr-wide"><Field label="Checkpoint" optional hint="What done looks, feels or sounds like.">{(id) => <Input id={id} value={st.checkpoint ?? ''} onChange={(e) => upStep(i, { checkpoint: e.target.value || undefined })} />}</Field></div>
                <div className="pr-wide"><Checkbox checked={!!st.passive} onChange={(v) => upStep(i, { passive: v || undefined })} label="Waiting step (rising, baking): not counted as hands-on time" /></div>
              </div>
              <div className="pr-ed-step-tools">
                <IconButton size="sm" icon={<ArrowUp size={14} />} label="Move step up" disabled={i === 0} onClick={() => set({ steps: move(c.steps, i, -1) })} />
                <IconButton size="sm" icon={<ArrowDown size={14} />} label="Move step down" disabled={i === c.steps.length - 1} onClick={() => set({ steps: move(c.steps, i, 1) })} />
                <IconButton size="sm" icon={<Trash2 size={14} />} label="Delete step" onClick={() => set({ steps: c.steps.filter((_, k) => k !== i) })} />
              </div>
            </div>
          ))}
        </div>
      </section>

      {issues.length > 0 && (
        <ul className="in-ed-issues" aria-label="Problems with this configuration">
          {issues.map((i, k) => <li key={k} className={`is-${i.severity}`}>{i.message}</li>)}
        </ul>
      )}

      {preview.ok && (
        <section className="pr-ed-preview" aria-label="Preview">
          <div className="t-eyebrow">Preview{totalTimedSeconds(preview.ok.steps) > 0 ? ` · ${formatDuration(totalTimedSeconds(preview.ok.steps))} on timers` : ''}</div>
          <div className="pr-embed-cols">
            {(preview.ok.ingredients?.length ?? 0) > 0 && <IngredientTable cfg={preview.ok} scale={1} compact />}
            <StepList cfg={preview.ok} completed={new Set()} />
          </div>
        </section>
      )}
    </div>
  )
}
