import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react'
import { useEffect, useRef, type ReactNode } from 'react'
import type { RubricPoint } from '../../../../../shared/pack'
import { Button, IconButton, Input, Modal, Textarea } from '../../../ui'
import type { Errors } from './validate'

/** Props every editor section receives from Edit. */
export interface SectionProps {
  packId: string
  /** Report unsaved changes up so Edit can guard tab switches. */
  onDirty: (dirty: boolean) => void
  /** Navigate (guarded when there are unsaved changes). */
  go: (path: string) => void
}

/** Warns before the window closes while there are unsaved changes, and tells Edit about them. */
export function useDirtyGuard(dirty: boolean, onDirty: (d: boolean) => void): void {
  const cb = useRef(onDirty)
  cb.current = onDirty
  useEffect(() => {
    cb.current(dirty)
    if (!dirty) return
    const h = (e: BeforeUnloadEvent): void => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', h)
    return () => window.removeEventListener('beforeunload', h)
  }, [dirty])
  useEffect(() => () => cb.current(false), [])
}

export function ConfirmModal(props: { open: boolean; title: string; body: ReactNode; confirm: string; danger?: boolean; busy?: boolean; cancel?: string; onConfirm: () => void; onClose: () => void }): JSX.Element {
  return (
    <Modal
      open={props.open}
      onClose={props.onClose}
      size="sm"
      title={props.title}
      locked={props.busy}
      footer={<><Button onClick={props.onClose} disabled={props.busy}>{props.cancel ?? 'Cancel'}</Button><Button variant={props.danger ? 'danger' : 'primary'} loading={props.busy} onClick={props.onConfirm}>{props.confirm}</Button></>}
    >
      <div className="t-muted" style={{ lineHeight: 1.55 }}>{props.body}</div>
    </Modal>
  )
}

/** Editable list of strings with reorder and remove. */
export function ListEditor(props: { value: string[]; onChange: (v: string[]) => void; errors?: Errors; errKey?: string; placeholder?: string; addLabel: string; multiline?: boolean; numbered?: boolean; label: string }): JSX.Element {
  const { value, onChange } = props
  const move = (i: number, d: number): void => {
    const n = [...value]
    ;[n[i], n[i + d]] = [n[i + d], n[i]]
    onChange(n)
  }
  return (
    <div className="ed-list">
      {value.map((v, i) => {
        const err = props.errors?.[`${props.errKey ?? 'row'}.${i}`]
        return (
          <div key={i} className="ed-row">
            {props.numbered && <span className="ed-row-n">{i + 1}</span>}
            <div className="ed-row-main">
              {props.multiline ? (
                <Textarea rows={2} aria-label={`${props.label} ${i + 1}`} value={v} invalid={!!err} placeholder={props.placeholder} onChange={(e) => onChange(value.map((x, j) => (j === i ? e.target.value : x)))} />
              ) : (
                <Input aria-label={`${props.label} ${i + 1}`} value={v} invalid={!!err} placeholder={props.placeholder} onChange={(e) => onChange(value.map((x, j) => (j === i ? e.target.value : x)))} />
              )}
              {err && <div className="ui-field-error">{err}</div>}
            </div>
            <div className="ed-row-tools">
              <IconButton icon={<ArrowUp size={14} />} label="Move up" size="sm" disabled={i === 0} onClick={() => move(i, -1)} />
              <IconButton icon={<ArrowDown size={14} />} label="Move down" size="sm" disabled={i === value.length - 1} onClick={() => move(i, 1)} />
              <IconButton icon={<Trash2 size={14} />} label="Remove" size="sm" onClick={() => onChange(value.filter((_, j) => j !== i))} />
            </div>
          </div>
        )
      })}
      <div><Button size="sm" icon={<Plus size={14} />} onClick={() => onChange([...value, ''])}>{props.addLabel}</Button></div>
    </div>
  )
}

/** Rubric rows: a point and a relative weight. */
export function RubricEditor(props: { value: RubricPoint[]; onChange: (v: RubricPoint[]) => void; errors?: Errors; errKey: string; addLabel: string; pointLabel: string; placeholder?: string }): JSX.Element {
  const { value, onChange } = props
  const total = value.reduce((a, r) => a + (r.weight > 0 ? r.weight : 0), 0)
  return (
    <div className="ed-list">
      {props.errors?.[props.errKey] && <div className="ui-field-error">{props.errors[props.errKey]}</div>}
      {value.length > 0 && <div className="ed-rubric-head"><span>{props.pointLabel}</span><span>Weight</span><span>Share</span><span /></div>}
      {value.map((r, i) => {
        const pe = props.errors?.[`${props.errKey}.${i}.point`]
        const we = props.errors?.[`${props.errKey}.${i}.weight`]
        return (
          <div key={i} className="ed-rubric-row">
            <div>
              <Textarea rows={2} aria-label={`${props.pointLabel} ${i + 1}`} value={r.point} invalid={!!pe} placeholder={props.placeholder} onChange={(e) => onChange(value.map((x, j) => (j === i ? { ...x, point: e.target.value } : x)))} />
              {pe && <div className="ui-field-error">{pe}</div>}
            </div>
            <div>
              <Input type="number" aria-label={`Weight ${i + 1}`} min={0} step={0.5} value={r.weight} invalid={!!we} onChange={(e) => onChange(value.map((x, j) => (j === i ? { ...x, weight: Number(e.target.value) } : x)))} />
              {we && <div className="ui-field-error">{we}</div>}
            </div>
            <span className="ed-share">{total > 0 && r.weight > 0 ? `${Math.round((r.weight / total) * 100)}%` : '–'}</span>
            <IconButton icon={<Trash2 size={14} />} label="Remove point" size="sm" onClick={() => onChange(value.filter((_, j) => j !== i))} />
          </div>
        )
      })}
      <div><Button size="sm" icon={<Plus size={14} />} onClick={() => onChange([...value, { point: '', weight: 1 }])}>{props.addLabel}</Button></div>
    </div>
  )
}

export function SectionTitle(props: { title: string; hint?: ReactNode; actions?: ReactNode }): JSX.Element {
  return (
    <div className="ed-sec-title">
      <div><h3>{props.title}</h3>{props.hint && <p>{props.hint}</p>}</div>
      {props.actions}
    </div>
  )
}
